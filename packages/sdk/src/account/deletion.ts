import { COLLECTIONS, SELF } from "@colibri-social/lexicons";
import {
	ColibriError,
	classifyThrown,
	colibri,
	createLogger,
} from "@colibri-social/lib";
import {
	APPVIEW_COLLECTION,
	REMOTE_SPACE_COLLECTION,
} from "../federation/federation.js";
import type { PreferencesSpace } from "../preferences/space.js";
import type { Records } from "../records/records.js";
import type { Transport } from "../transport.js";
import type { CommunityView } from "../types.js";
import type {
	DeletionHost,
	DeletionProgress,
	DeletionResult,
	DeletionStatus,
} from "./types.js";

/**
 * Options for `AccountDeletion`.
 */
export type AccountDeletionOptions = {
	transport: Transport;
	records: Records;
	space: PreferencesSpace;
};

type ServerDescription = {
	did?: string;
	contact?: { email?: string };
};

type PersonalRecord = { collection: string; rkey: string };

const log = createLogger("deletion");

/**
 * The collections in the preferences space that `deleteColibriData`
 * empties.
 */
export const PERSONAL_COLLECTIONS = [
	COLLECTIONS.settings,
	COLLECTIONS.clientPreferences,
	COLLECTIONS.composerState,
	COLLECTIONS.mute,
	COLLECTIONS.block,
	COLLECTIONS.spaceNotification,
	COLLECTIONS.channelRead,
	COLLECTIONS.threadFollow,
	REMOTE_SPACE_COLLECTION,
] as const;

const PUBLIC_COLLECTIONS = [COLLECTIONS.profile, APPVIEW_COLLECTION] as const;

const MISSING = new Set(["SpaceNotFound", "RepoNotFound", "NotFound"]);

const hostOf = (description: ServerDescription): DeletionHost => {
	return {
		name: description.did?.startsWith("did:web:")
			? description.did.slice("did:web:".length)
			: undefined,
		contactEmail: description.contact?.email || undefined,
	};
};

/**
 * Deletes an account's Colibri data. The atproto account and its PDS stay.
 */
export class AccountDeletion {
	private transport: Transport;
	private records: Records;
	private space: PreferencesSpace;

	constructor(options: AccountDeletionOptions) {
		this.transport = options.transport;
		this.records = options.records;
		this.space = options.space;
	}

	/**
	 * Lists the Spaces the account owns alone plus the PDS that hosts it.
	 */
	status = async (): Promise<DeletionStatus> => {
		const [status, host] = await Promise.all([
			this.transport.query(colibri.actor.getDeletionStatus.main),
			this.describeHost(),
		]);

		return {
			soleOwned: status.soleOwnedCommunities as CommunityView[],
			host,
		};
	};

	/**
	 * Deletes the account's preferences records, its Colibri profile and
	 * AppView declaration, then asks the AppView to delete its copy. If
	 * records fail to delete, `incomplete` is set.
	 *
	 * @throws {ColibriError} When the AppView refuses the deletion.
	 */
	deleteColibriData = async (
		onProgress?: (progress: DeletionProgress) => void,
	): Promise<DeletionResult> => {
		let incomplete = false;

		const personal = await this.listPersonal().catch((error: unknown) => {
			incomplete = true;

			log.warn("could not list personal records", {
				code: classifyThrown(error).code,
			});

			return [];
		});

		const total = personal.length + 1;
		let done = 0;

		onProgress?.({ step: "records", done, total });

		for (const entry of personal) {
			try {
				await this.records.space.delete({
					space: this.space.space,
					...entry,
				});
			} catch (error) {
				incomplete = true;

				log.warn("could not delete a personal record", {
					collection: entry.collection,
					code: classifyThrown(error).code,
				});
			}

			done += 1;
			onProgress?.({ step: "records", done, total });
		}

		if (!(await this.deletePublic())) incomplete = true;

		onProgress?.({ step: "records", done: total, total });
		onProgress?.({ step: "server" });

		await this.transport.procedure(colibri.actor.deleteAccount.main, {
			body: {},
		});

		return { incomplete };
	};

	private describeHost = async (): Promise<DeletionHost> => {
		try {
			return hostOf(
				await this.transport.pdsQuery<ServerDescription>(
					"com.atproto.server.describeServer",
				),
			);
		} catch (error) {
			log.warn("could not describe the account host", {
				code: classifyThrown(error).code,
			});

			return {};
		}
	};

	private listPersonal = async (): Promise<PersonalRecord[]> => {
		const found: PersonalRecord[] = [];

		for (const collection of PERSONAL_COLLECTIONS) {
			try {
				const listed = await this.records.space.list({
					space: this.space.space,
					collection,
				});

				for (const record of listed) {
					found.push({ collection, rkey: record.rkey });
				}
			} catch (error) {
				if (error instanceof ColibriError && MISSING.has(error.code)) continue;

				throw error;
			}
		}

		return found;
	};

	private deletePublic = async (): Promise<boolean> => {
		let complete = true;

		for (const collection of PUBLIC_COLLECTIONS) {
			try {
				await this.transport.pdsProcedure("com.atproto.repo.deleteRecord", {
					body: { repo: this.transport.did, collection, rkey: SELF },
				});
			} catch (error) {
				const { code } = classifyThrown(error);

				if (!MISSING.has(code)) {
					complete = false;
					log.warn("could not delete a public record", { collection, code });
				}
			}
		}

		return complete;
	};
}
