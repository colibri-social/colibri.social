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

export type HostKind = "polyfill" | "migrating" | "native";

export type HostStatus = {
	mode: HostKind;
	pdsSupportsSpaces: boolean;
	migration?: MigrationProgress;
};

export type HostRoute = "pds" | "appview";

const log = createLogger("polyfill/host");

const NATIVE_FALLBACK: HostStatus = { mode: "native", pdsSupportsSpaces: true };

const KNOWN_MODES = new Set<string>(["polyfill", "migrating", "native"]);

export const isHostedByAppView = (mode: HostKind | undefined) => {
	return mode === "polyfill" || mode === "migrating";
};

const unknownCodeOf = (error: ColibriError) => {
	const code = error.context.unknownCode;

	return typeof code === "string" ? code : undefined;
};

export const isHostMismatch = (error: unknown) => {
	if (!(error instanceof ColibriError)) return false;
	if (error.code === "SpacesUnsupported") return true;
	if (error.status === 501) return true;

	const unknownCode = unknownCodeOf(error);

	return (
		unknownCode === "RepoNotHosted" || unknownCode === "MethodNotImplemented"
	);
};

export const isRepoNotHosted = (error: unknown) => {
	return (
		error instanceof ColibriError && unknownCodeOf(error) === "RepoNotHosted"
	);
};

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

export class HostMode {
	private transport: Transport;
	private current: HostStatus | undefined;
	private listeners = new Set<(status: HostStatus) => void>();
	private movedSpaces = new Set<string>();
	private inFlight: Promise<HostStatus> | undefined;

	constructor(transport: Transport) {
		this.transport = transport;
	}

	status = (): HostStatus | undefined => {
		return this.current;
	};

	mode = (): HostKind | undefined => {
		return this.current?.mode;
	};

	refresh = (): Promise<HostStatus> => {
		this.inFlight ??= this.fetchStatus().finally(() => {
			this.inFlight = undefined;
		});

		return this.inFlight;
	};

	resolved = async (): Promise<HostStatus> => {
		return this.current ?? (await this.refresh());
	};

	route = async (space?: string): Promise<HostRoute> => {
		const current = await this.resolved();

		if (space && current.mode === "migrating" && this.movedSpaces.has(space)) {
			return "pds";
		}

		return isHostedByAppView(current.mode) ? "appview" : "pds";
	};

	markMoved = (space: string) => {
		if (this.current?.mode === "migrating") this.movedSpaces.add(space);
	};

	apply = (next: HostStatus) => {
		if (next.mode !== "migrating") this.movedSpaces.clear();

		this.current = next;

		for (const listener of [...this.listeners]) listener(next);
	};

	subscribe = (listener: (status: HostStatus) => void): (() => void) => {
		this.listeners.add(listener);

		return () => {
			this.listeners.delete(listener);
		};
	};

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
