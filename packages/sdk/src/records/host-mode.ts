import type { social } from "@colibri-social/lexicons";
import {
	ColibriError,
	classifyThrown,
	colibri,
	createLogger,
} from "@colibri-social/lib";
import type { Transport } from "../transport.js";

type GetStatusOutput = social.colibri.beta.polyfill.getStatus.$OutputBody;

type MigrationProgress = social.colibri.beta.polyfill.defs.MigrationProgress;

/**
 * Where the account's Space data lives: with the AppView (`polyfill`), on
 * the way to the PDS (`migrating`), or on the PDS (`native`).
 */
export type HostKind = "polyfill" | "migrating" | "native";

/**
 * The AppView's view of where the account's Space data lives.
 */
export type HostStatus = {
	mode: HostKind;
	/**
	 * Whether the account's PDS can hold Spaces.
	 */
	pdsSupportsSpaces: boolean;
	/**
	 * Progress of a running move to the PDS.
	 */
	migration?: MigrationProgress;
};

/**
 * Where a single call is sent.
 */
export type HostRoute = "pds" | "appview";

const log = createLogger("polyfill/host");

const NATIVE_FALLBACK: HostStatus = { mode: "native", pdsSupportsSpaces: true };

const KNOWN_MODES = new Set<string>(["polyfill", "migrating", "native"]);

/**
 * Whether calls for this mode go to the AppView.
 */
export const isHostedByAppView = (mode: HostKind | undefined) => {
	return mode === "polyfill" || mode === "migrating";
};

const unknownCodeOf = (error: ColibriError) => {
	const code = error.context.unknownCode;

	return typeof code === "string" ? code : undefined;
};

/**
 * Whether an error means the call went to a server that doesn't hold the data.
 */
export const isHostMismatch = (error: unknown) => {
	if (!(error instanceof ColibriError)) return false;
	if (error.code === "SpacesUnsupported") return true;
	if (error.status === 501) return true;

	const unknownCode = unknownCodeOf(error);

	return (
		unknownCode === "RepoNotHosted" || unknownCode === "MethodNotImplemented"
	);
};

/**
 * Whether the AppView answered that it no longer holds the repo.
 */
export const isRepoNotHosted = (error: unknown) => {
	return (
		error instanceof ColibriError && unknownCodeOf(error) === "RepoNotHosted"
	);
};

/**
 * Whether an error means the record doesn't exist.
 */
export const isRecordMissing = (error: unknown) => {
	if (!(error instanceof ColibriError)) return false;
	if (error.code === "NotFound") return true;

	return unknownCodeOf(error) === "RecordNotFound";
};

const normalize = (output: GetStatusOutput): HostStatus => {
	const mode = KNOWN_MODES.has(output.mode)
		? (output.mode as HostKind)
		: "native";

	return {
		mode,
		pdsSupportsSpaces: output.pdsSupportsSpaces === true,
		...(output.migration ? { migration: output.migration } : {}),
	};
};

/**
 * Tracks where the account's Space data lives. Asks the AppView on first use.
 */
export class HostMode {
	private transport: Transport;
	private current: HostStatus | undefined;
	private listeners = new Set<(status: HostStatus) => void>();
	private movedSpaces = new Set<string>();
	private inFlight: Promise<HostStatus> | undefined;

	constructor(transport: Transport) {
		this.transport = transport;
	}

	/**
	 * The last known status, or `undefined` before the first answer.
	 */
	status = (): HostStatus | undefined => {
		return this.current;
	};

	/**
	 * The last known mode, or `undefined` before the first answer.
	 */
	mode = (): HostKind | undefined => {
		return this.current?.mode;
	};

	/**
	 * Asks the AppView again. Concurrent calls share one request.
	 */
	refresh = (): Promise<HostStatus> => {
		this.inFlight ??= this.fetchStatus().finally(() => {
			this.inFlight = undefined;
		});

		return this.inFlight;
	};

	/**
	 * Returns the known status. Asks the AppView when there is none yet.
	 */
	resolved = async (): Promise<HostStatus> => {
		return this.current ?? (await this.refresh());
	};

	/**
	 * Decides where a call for this Space goes. During a move, Spaces already
	 * moved go to the PDS.
	 */
	route = async (space?: string): Promise<HostRoute> => {
		const current = await this.resolved();

		if (space && current.mode === "migrating" && this.movedSpaces.has(space)) {
			return "pds";
		}

		return isHostedByAppView(current.mode) ? "appview" : "pds";
	};

	/**
	 * Records that a Space has moved to the PDS during a running move.
	 */
	markMoved = (space: string) => {
		if (this.current?.mode === "migrating") this.movedSpaces.add(space);
	};

	/**
	 * Sets the status, such as one a live event delivered, and tells the
	 * listeners.
	 */
	apply = (next: HostStatus) => {
		if (next.mode !== "migrating") this.movedSpaces.clear();

		this.current = next;

		for (const listener of [...this.listeners]) listener(next);
	};

	/**
	 * Receives every status change.
	 *
	 * @returns A function that removes the listener.
	 */
	subscribe = (listener: (status: HostStatus) => void): (() => void) => {
		this.listeners.add(listener);

		return () => {
			this.listeners.delete(listener);
		};
	};

	/**
	 * Removes every listener.
	 */
	dispose = () => {
		this.listeners.clear();
	};

	private fetchStatus = async (): Promise<HostStatus> => {
		try {
			const output = await this.transport.query(
				colibri.polyfill.getStatus.main,
				{ attempts: 1 },
			);

			const next = normalize(output);

			this.apply(next);

			return next;
		} catch (error) {
			log.warn("could not read where the account's data lives", {
				code: classifyThrown(error, {
					method: colibri.polyfill.getStatus.main.nsid,
				}).code,
			});

			return this.current ?? NATIVE_FALLBACK;
		}
	};
}
