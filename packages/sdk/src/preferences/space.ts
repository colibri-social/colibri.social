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

export const isMissingSpace = (error: unknown) => {
	return error instanceof ColibriError && MISSING_SPACE.has(error.code);
};

export class PreferencesSpace {
	private transport: Transport;
	private host: HostMode | null;
	private ready: Promise<void> | undefined;

	readonly space: SpaceRef;

	constructor(transport: Transport, host?: HostMode | null) {
		this.transport = transport;
		this.host = host ?? null;
		this.space = asSpaceRef(preferencesSpace(transport.did));
	}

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

	ensure = async (): Promise<void> => {
		if (this.host && isHostedByAppView((await this.host.resolved()).mode)) {
			return;
		}

		await this.create();
	};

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
