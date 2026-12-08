import { COLLECTIONS, SELF } from "@colibri-social/lexicons";
import { classifyThrown, colibri, createLogger } from "@colibri-social/lib";
import { PreferencesGrant } from "../preferences/grant.js";
import { isMissingSpace, type PreferencesSpace } from "../preferences/space.js";
import type { HostMode } from "../records/host-mode.js";
import type { Records } from "../records/records.js";
import { type KeyValueStore, MemoryStore } from "../store.js";
import type { Transport } from "../transport.js";
import type { CommunityView } from "../types.js";

/**
 * The record that lists the AppViews an account uses.
 */
export const APPVIEW_COLLECTION = COLLECTIONS.appview;
/**
 * The record that remembers which AppView manages a joined Space.
 */
export const REMOTE_SPACE_COLLECTION = COLLECTIONS.remoteSpace;
/**
 * How many AppViews the declaration keeps, oldest drop off first.
 */
export const MAX_DECLARED_APPVIEWS = 8;
/**
 * Once a day.
 */
export const DECLARE_CHECK_MS = 24 * 60 * 60_000;
/**
 * The prefix of every key `Federation` writes to its store.
 */
export const FEDERATION_STORAGE_PREFIX = "colibri.federation.";

/**
 * Options for `Federation`.
 */
export type FederationOptions = {
	transport: Transport;
	records: Records;
	space: PreferencesSpace;
	host?: HostMode | null;
	/**
	 * Keeps grant expiry and the last declaration check across restarts.
	 * Defaults to memory.
	 */
	store?: KeyValueStore;
};

type DeclaredRecord = { value?: { appviews?: unknown } };

type Remote = { did: string; managingApp?: string };

type RunningGrant = { community: string; stop: () => void };

const log = createLogger("federation");

/**
 * Adds an AppView to a declared list, moves it to the end if it's already
 * there, and trims the list to `MAX_DECLARED_APPVIEWS`.
 */
export const declaredWith = (current: unknown, appView: string): string[] => {
	const listed = Array.isArray(current)
		? current.filter(
				(entry): entry is string =>
					typeof entry === "string" && entry !== appView,
			)
		: [];

	return [...listed, appView].slice(-MAX_DECLARED_APPVIEWS);
};

const preferencesAccessOf = (view: CommunityView): number | undefined => {
	const until = Date.parse(view.viewer?.preferencesAccessUntil ?? "");

	return Number.isFinite(until) ? until : undefined;
};

const isMemberOrPending = (view: CommunityView): boolean => {
	return Boolean(view.viewer?.isMember || view.viewer?.applicationPending);
};

/**
 * Keeps an account working with Spaces that other AppViews manage. It
 * declares the home AppView on the account, remembers which AppView manages
 * each joined Space, and grants every one of those AppViews access to the
 * preferences space.
 */
export class Federation {
	private transport: Transport;
	private records: Records;
	private space: PreferencesSpace;
	private host: HostMode | null;
	private store: KeyValueStore;
	private self: string;
	private declaredKey: string;
	private remote = new Map<string, string>();
	private recorded = new Map<string, string>();
	private listing: Promise<boolean> | undefined;
	private grants = new Map<string, RunningGrant>();
	private grantedNow = new Set<string>();
	private rechecked = new Set<string>();
	private joinedAt = new Map<string, number>();
	private forgottenAt = new Map<string, number>();
	private joins = 0;
	private forgets = 0;
	private started = false;

	constructor(options: FederationOptions) {
		this.transport = options.transport;
		this.records = options.records;
		this.space = options.space;
		this.host = options.host ?? null;
		this.store = options.store ?? new MemoryStore();
		this.self = options.transport.appViewDid;
		this.declaredKey = `${FEDERATION_STORAGE_PREFIX}declared.v1:${options.transport.did}:${this.self}`;
	}

	/**
	 * Declares the home AppView and starts the grants. Call the returned
	 * function to stop them.
	 */
	start = (): (() => void) => {
		this.started = true;
		void this.declare();
		this.syncGrants();

		return () => {
			this.started = false;

			for (const running of this.grants.values()) running.stop();

			this.grants.clear();
		};
	};

	/**
	 * Adds the home AppView to the account's declaration record. Skips the
	 * check when the last one was less than a day ago.
	 */
	declare = async (): Promise<void> => {
		if (this.declaredRecently()) return;

		try {
			const current = (await this.records.repo.get(APPVIEW_COLLECTION, SELF)) as
				| DeclaredRecord
				| undefined;

			const listed = current?.value?.appviews;

			if (!Array.isArray(listed) || !listed.includes(this.self)) {
				await this.records.repo.put(APPVIEW_COLLECTION, SELF, {
					$type: APPVIEW_COLLECTION,
					appviews: declaredWith(listed, this.self),
					updatedAt: new Date().toISOString(),
				});
			}

			this.store.set(this.declaredKey, String(Date.now()));
		} catch (error) {
			log.warn("could not declare this AppView", {
				code: classifyThrown(error).code,
			});
		}
	};

	/**
	 * Call after joining a Space. Remembers its managing AppView and starts a
	 * grant when another AppView manages it. Never throws.
	 */
	joined = async (community: string): Promise<void> => {
		const since = this.forgets;

		try {
			const view = (
				await this.transport.query(colibri.community.getCommunity.main, {
					params: { community },
				})
			).community as CommunityView;

			if ((this.forgottenAt.get(community) ?? 0) > since) return;

			await this.remember(community, view.managingApp ?? this.self);

			if (!this.isRemote(view)) return;

			this.joins += 1;
			this.joinedAt.set(community, this.joins);
			this.remote.set(community, view.managingApp);
			this.syncGrants();
		} catch (error) {
			log.warn("could not remember a joined Space", {
				code: classifyThrown(error).code,
			});
		}
	};

	/**
	 * Call after leaving a Space. Stops its grant when no other joined Space
	 * needs it, and deletes the record.
	 */
	forget = async (community: string): Promise<void> => {
		const wasRemote = this.remote.delete(community);

		this.forgets += 1;
		this.forgottenAt.set(community, this.forgets);
		this.joinedAt.delete(community);

		if (wasRemote) this.syncGrants();

		this.recorded.delete(community);

		try {
			await this.records.space.delete(this.target(community));
		} catch (error) {
			log.warn("could not delete a joined Space record", {
				code: classifyThrown(error).code,
			});
		}
	};

	/**
	 * Returns a marker for `reconcile`. Take it before you fetch the Space
	 * list.
	 */
	mark = (): number => {
		return this.joins;
	};

	/**
	 * Brings the remote Spaces in line with a fresh Space list. Returns the
	 * list without remote Spaces the account isn't a member of, and forgets
	 * the ones it left. Joins after the `since` marker survive, even when the
	 * list doesn't have them yet. `unavailable` keeps grants for Spaces whose
	 * AppView didn't answer.
	 */
	reconcile = (
		views: CommunityView[],
		unavailable: readonly Required<Remote>[] = [],
		since = this.joins,
	): CommunityView[] => {
		const fresh = [...this.remote].filter(
			([community]) => (this.joinedAt.get(community) ?? 0) > since,
		);

		this.remote.clear();

		for (const [community, managingApp] of fresh) {
			this.remote.set(community, managingApp);
		}

		const kept = views.filter((view) => {
			if (!this.isRemote(view)) return true;

			if (isMemberOrPending(view)) {
				this.remote.set(view.did, view.managingApp);
				this.noteAccess(view);

				return view.viewer?.isMember === true;
			}

			this.remote.set(view.did, view.managingApp);
			void this.forget(view.did);

			return false;
		});

		for (const entry of unavailable) {
			this.remote.set(entry.did, entry.managingApp);
		}

		this.syncGrants();
		void this.backfill(kept);

		return kept;
	};

	private isRemote = (view: Remote): view is Required<Remote> => {
		return Boolean(view.managingApp && view.managingApp !== this.self);
	};

	private target = (community: string) => {
		return {
			space: this.space.space,
			collection: REMOTE_SPACE_COLLECTION,
			rkey: community,
		};
	};

	private grantKey = (managingApp: string) => {
		return `${FEDERATION_STORAGE_PREFIX}grant.v1:${this.transport.did}:${managingApp}`;
	};

	private startGrant = (managingApp: string, community: string) => {
		const key = this.grantKey(managingApp);

		const grant = new PreferencesGrant({
			transport: this.transport,
			space: this.space,
			host: this.host,
			community,
			memory: {
				read: () => this.store.get(key),
				write: (expiresAt) => {
					this.grantedNow.add(managingApp);
					this.store.set(key, expiresAt);
				},
			},
		});

		this.grants.set(managingApp, { community, stop: grant.start() });
	};

	private syncGrants = () => {
		const wanted = new Map<string, string>();

		for (const [community, managingApp] of this.remote) {
			if (!wanted.has(managingApp)) wanted.set(managingApp, community);
		}

		for (const [managingApp, running] of this.grants) {
			if (wanted.has(managingApp)) continue;

			running.stop();
			this.grants.delete(managingApp);
		}

		if (!this.started) return;

		for (const [managingApp, community] of wanted) {
			if (!this.grants.has(managingApp)) {
				this.startGrant(managingApp, community);
			}
		}
	};

	private declaredRecently = () => {
		const checkedAt = Number(this.store.get(this.declaredKey));

		return Date.now() - checkedAt < DECLARE_CHECK_MS;
	};

	private loadRecorded = () => {
		this.listing ??= this.records.space
			.list({ space: this.space.space, collection: REMOTE_SPACE_COLLECTION })
			.then((found) => {
				for (const record of found) {
					const app = (record.value as { managingApp?: unknown }).managingApp;

					if (typeof app === "string") this.recorded.set(record.rkey, app);
				}

				return true;
			})
			.catch((error: unknown) => {
				if (isMissingSpace(error)) return true;

				this.listing = undefined;

				log.warn("could not list the joined Space records", {
					code: classifyThrown(error).code,
				});

				return false;
			});

		return this.listing;
	};

	private remember = async (community: string, managingApp: string) => {
		if (this.recorded.get(community) === managingApp) return;

		await this.space.write(() =>
			this.records.space.put(this.target(community), {
				$type: REMOTE_SPACE_COLLECTION,
				managingApp,
				joinedAt: new Date().toISOString(),
			}),
		);

		this.recorded.set(community, managingApp);
	};

	private backfill = async (views: readonly CommunityView[]) => {
		const since = this.forgets;

		if (!(await this.loadRecorded())) return;

		for (const view of views) {
			if (view.viewer?.isMember !== true) continue;

			const app = view.managingApp ?? this.self;

			if (this.recorded.get(view.did) === app) continue;
			if ((this.forgottenAt.get(view.did) ?? 0) > since) continue;

			try {
				await this.remember(view.did, app);
			} catch (error) {
				log.warn("could not record a joined Space", {
					code: classifyThrown(error).code,
				});

				return;
			}
		}
	};

	private noteAccess = (view: Required<Remote> & CommunityView) => {
		const app = view.managingApp;
		const until = preferencesAccessOf(view);
		const remembered = Date.parse(this.store.get(this.grantKey(app)) ?? "");

		if (until !== undefined) {
			if (!(until <= remembered)) {
				this.store.set(this.grantKey(app), new Date(until).toISOString());
			}

			return;
		}

		if (this.grantedNow.has(app) || this.rechecked.has(app)) return;

		this.rechecked.add(app);
		this.store.set(this.grantKey(app), "");

		const running = this.grants.get(app);

		if (!running) return;

		running.stop();
		this.grants.delete(app);
	};
}
