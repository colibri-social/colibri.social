import { preferencesSpace, SELF, SPACE_TYPES } from "@colibri-social/lexicons";
import {
	asSpaceRef,
	ColibriError,
	classifyThrown,
	createLogger,
} from "@colibri-social/lib";
import { type HostMode, isHostedByAppView } from "../records/host-mode.js";
import type { Transport } from "../transport.js";
import type { SpaceRef } from "../types.js";

const log = createLogger("preferences");

const MISSING_SPACE = new Set(["SpaceNotFound", "RepoNotFound", "NotFound"]);

/**
 * Tells whether an error means the account's preferences space doesn't
 * exist yet.
 */
export const isMissingSpace = (error: unknown) => {
	return error instanceof ColibriError && MISSING_SPACE.has(error.code);
};

/**
 * The account's private preferences space on its PDS. Only the account
 * and the AppViews it grants access to can read it. Mutes, blocks, emoji
 * follows and settings live here.
 */
export class PreferencesSpace {
	private transport: Transport;
	private host: HostMode | null;
	private ready: Promise<void> | undefined;

	/**
	 * The space's reference, for building record targets.
	 */
	readonly space: SpaceRef;

	constructor(transport: Transport, host?: HostMode | null) {
		this.transport = transport;
		this.host = host ?? null;
		this.space = asSpaceRef(preferencesSpace(transport.did));
	}

	/**
	 * Creates the space on the PDS. Runs once per instance. A failure is
	 * logged and lets the next call try again.
	 */
	create = (): Promise<void> => {
		this.ready ??= this.transport
			.pdsProcedure("com.atproto.space.createSpace", {
				body: {
					spaceType: SPACE_TYPES.actorPreferences,
					skey: SELF,
					policy: { $type: "com.atproto.memberspace.policy" },
				},
			})
			.then(
				() => undefined,
				(error: unknown) => {
					this.ready = undefined;

					log.warn("could not create the preferences space", {
						code: classifyThrown(error, {
							method: "com.atproto.space.createSpace",
						}).code,
					});
				},
			);

		return this.ready;
	};

	/**
	 * Creates the space unless the AppView hosts the account's spaces.
	 */
	ensure = async (): Promise<void> => {
		if (this.host && isHostedByAppView((await this.host.resolved()).mode)) {
			return;
		}

		await this.create();
	};

	/**
	 * Runs a write. When it fails with `SpaceNotFound`, creates the space and
	 * runs the write once more.
	 */
	write = async <T>(run: () => Promise<T>): Promise<T> => {
		try {
			return await run();
		} catch (error) {
			if (!(error instanceof ColibriError) || error.code !== "SpaceNotFound") {
				throw error;
			}

			await this.ensure();

			return run();
		}
	};
}
