import { classifyThrown, colibri, createLogger } from "@colibri-social/lib";
import type { HostMode, HostStatus } from "../records/host-mode.js";
import type { Transport } from "../transport.js";
import { isMissingSpace, type PreferencesSpace } from "./space.js";

/**
 * Remembers when the last grant expires, so a restart doesn't grant again
 * before it needs to.
 */
export type GrantMemory = {
	read: () => string | undefined;
	write: (expiresAt: string) => void;
};

/**
 * Options for `PreferencesGrant`.
 */
export type PreferencesGrantOptions = {
	transport: Transport;
	space: PreferencesSpace;
	/**
	 * Pauses the grant loop while the AppView hosts the account's spaces.
	 */
	host?: HostMode | null;
	/**
	 * A Space the account joined. The grant then goes to the AppView that
	 * manages that Space. Without it, the grant goes to the home AppView.
	 */
	community?: string;
	memory?: GrantMemory;
};

const log = createLogger("preferences-grant");

const APPVIEW_RENEW_WINDOW_MS = 120_000;
const REGRANT_MARGIN_MS = 180_000;
const REGRANT_MIN_DELAY_MS = 30_000;
const REGRANT_RETRY_BASE_MS = 5_000;
const REGRANT_RETRY_MAX_MS = 120_000;

/**
 * How long to wait before granting again, for a grant that lasts
 * `lifetimeMs`. Leaves a margin of three minutes, and waits at least 30
 * seconds.
 */
export const regrantDelay = (lifetimeMs: number): number => {
	return Math.max(
		lifetimeMs - Math.max(REGRANT_MARGIN_MS, APPVIEW_RENEW_WINDOW_MS),
		REGRANT_MIN_DELAY_MS,
	);
};

/**
 * How long to wait after `failures` failed grants in a row. Doubles from 5
 * seconds up to 2 minutes, with 20% jitter either way.
 */
export const regrantRetryDelay = (failures: number): number => {
	const capped = Math.min(
		REGRANT_RETRY_BASE_MS * 2 ** (failures - 1),
		REGRANT_RETRY_MAX_MS,
	);

	return capped * (0.8 + Math.random() * 0.4);
};

const rememberedDelay = (memory: GrantMemory | undefined): number => {
	const expiresAt = Date.parse(memory?.read() ?? "");

	if (!Number.isFinite(expiresAt)) return 0;

	const lifetime = expiresAt - Date.now();

	return lifetime > REGRANT_MARGIN_MS ? regrantDelay(lifetime) : 0;
};

/**
 * Gives the AppView read access to the preferences space and renews it
 * before it expires. The AppView needs the access to apply mutes, blocks
 * and notification settings.
 */
export class PreferencesGrant {
	private transport: Transport;
	private space: PreferencesSpace;
	private host: HostMode | null;
	private community: string | undefined;
	private memory: GrantMemory | undefined;

	constructor(options: PreferencesGrantOptions) {
		this.transport = options.transport;
		this.space = options.space;
		this.host = options.host ?? null;
		this.community = options.community;
		this.memory = options.memory;
	}

	/**
	 * Grants access once. Creates the space first when it's missing. Returns
	 * when the grant expires, or `undefined` when it failed. Never throws.
	 */
	grant = async (): Promise<string | undefined> => {
		try {
			const delegation = await this.delegate().catch(async (error: unknown) => {
				if (!isMissingSpace(error)) throw error;

				await this.space.ensure();

				return this.delegate();
			});

			const result = await this.transport.procedure(
				colibri.actor.grantSpaceAccess.main,
				{
					body: {
						space: this.space.space,
						delegationToken: delegation.token,
						...(this.community ? { community: this.community } : {}),
					},
				},
			);

			this.memory?.write(result.expiresAt);

			return result.expiresAt;
		} catch (error) {
			log.warn("could not grant access to the preferences space", {
				code: classifyThrown(error, {
					method: colibri.actor.grantSpaceAccess.main.nsid,
				}).code,
			});

			return undefined;
		}
	};

	/**
	 * Grants now and keeps renewing until you call the returned function.
	 * With a `GrantMemory` holding an unexpired grant, the first grant waits
	 * until a renewal is due.
	 */
	start = (): (() => void) => {
		const host = this.host;

		if (!host) return this.loop();

		let stopped = false;
		let stopLoop: (() => void) | undefined;

		const follow = (status: HostStatus) => {
			if (stopped) return;

			if (status.mode === "native") {
				stopLoop ??= this.loop();

				return;
			}

			stopLoop?.();
			stopLoop = undefined;
		};

		const unsubscribe = host.subscribe(follow);

		void host.resolved().then(follow);

		return () => {
			stopped = true;
			unsubscribe();
			stopLoop?.();
		};
	};

	private delegate = () => {
		return this.transport.pdsQuery<{ token: string }>(
			"com.atproto.space.getDelegationToken",
			{ params: { space: this.space.space } },
		);
	};

	private loop = (): (() => void) => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		let stopped = false;
		let failures = 0;

		const run = () => {
			void this.grant().then((expiresAt) => {
				if (stopped) return;

				if (expiresAt) {
					failures = 0;

					timer = setTimeout(
						run,
						regrantDelay(new Date(expiresAt).getTime() - Date.now()),
					);

					return;
				}

				failures += 1;
				timer = setTimeout(run, regrantRetryDelay(failures));
			});
		};

		const remembered = rememberedDelay(this.memory);

		if (remembered > 0) timer = setTimeout(run, remembered);
		else run();

		return () => {
			stopped = true;

			if (timer !== undefined) clearTimeout(timer);
		};
	};
}
