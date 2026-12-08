import {
	ColibriError,
	classifyThrown,
	colibri,
	createLogger,
} from "@colibri-social/lib";
import type { Transport } from "../transport.js";
import {
	type HostMode,
	type HostStatus,
	isHostedByAppView,
} from "./host-mode.js";
import { SpaceCopier, unknownCodeOf } from "./migration-copy.js";

const log = createLogger("polyfill/migrator");

const MAX_ATTEMPTS = 6;
const RETRY_BASE_MS = 5_000;
const RETRY_MAX_MS = 300_000;

type MigrationSpace = { space: string; create: () => Promise<void> };

/**
 * Options for `new Migrator()`.
 */
export type MigratorOptions = {
	transport: Transport;
	host: HostMode;
	/**
	 * The account's preferences Space, which moves first.
	 */
	preferencesSpace: MigrationSpace;
	/**
	 * Grants the AppView access to the preferences Space again once it has moved.
	 */
	grantPreferences: () => Promise<boolean>;
	/**
	 * Waits between retries. Replace in tests.
	 */
	wait?: (ms: number) => Promise<void>;
};

const shouldMigrate = (status: HostStatus) => {
	return isHostedByAppView(status.mode) && status.pdsSupportsSpaces;
};

const migrationRetryDelay = (attempt: number) => {
	return Math.min(RETRY_BASE_MS * 2 ** (attempt - 1), RETRY_MAX_MS);
};

const spaceKind = (space: string) => {
	return space.split("/")[2] ?? "unknown";
};

const defaultWait = (ms: number) => {
	return new Promise<void>((resolve) => setTimeout(resolve, ms));
};

const mismatch = (method: string, message: string) => {
	return new ColibriError({ code: "Unexpected", method, message });
};

/**
 * Moves the account's Space data from the AppView to its PDS once the PDS
 * can hold Spaces. A failed pass is retried with backoff.
 */
export class Migrator {
	private transport: Transport;
	private host: HostMode;
	private preferencesSpace: MigrationSpace;
	private grantPreferences: () => Promise<boolean>;
	private wait: (ms: number) => Promise<void>;
	private copier: SpaceCopier;
	private started = false;
	private stopped = false;

	constructor(options: MigratorOptions) {
		this.transport = options.transport;
		this.host = options.host;
		this.preferencesSpace = options.preferencesSpace;
		this.grantPreferences = options.grantPreferences;
		this.wait = options.wait ?? defaultWait;
		this.copier = new SpaceCopier(options.transport, () => this.stopped);
	}

	/**
	 * Starts the move as soon as the host status allows it.
	 *
	 * @returns A function that stops the move after the current step.
	 */
	start = (): (() => void) => {
		const unsubscribe = this.host.subscribe(this.consider);
		const current = this.host.status();

		if (current) this.consider(current);

		return () => {
			this.stopped = true;
			unsubscribe();
		};
	};

	private consider = (status: HostStatus) => {
		if (this.stopped || this.started || !shouldMigrate(status)) return;

		this.started = true;
		void this.run();
	};

	private run = async () => {
		for (let attempt = 1; attempt <= MAX_ATTEMPTS && !this.stopped; attempt++) {
			try {
				await this.pass();

				return;
			} catch (error) {
				const failure = classifyThrown(error, {
					method: colibri.polyfill.beginMigration.main.nsid,
				});

				log.warn("moving the account's data to its provider failed", {
					code: failure.code,
					attempt,
				});

				if (failure.code === "SpacesUnsupported") {
					await this.host.refresh();

					return;
				}

				await this.wait(migrationRetryDelay(attempt));
			}
		}
	};

	private pass = async () => {
		const { spaces } = await this.begin();

		const total = Math.max(
			this.host.status()?.migration?.spacesTotal ?? 0,
			spaces.length,
		);

		let done = total - spaces.length;

		this.report(total, done);

		for (const space of spaces) {
			if (this.stopped) return;

			await this.migrateSpace(space);

			done += 1;
			this.report(total, done);
		}

		if (this.stopped) return;

		const status = await this.host.refresh();

		if (status.mode !== "native") {
			throw mismatch(
				colibri.polyfill.getStatus.main.nsid,
				"The account's data has not finished moving",
			);
		}
	};

	private begin = () => {
		return this.transport.procedure(colibri.polyfill.beginMigration.main, {
			body: {},
		});
	};

	private report = (spacesTotal: number, spacesDone: number) => {
		if (this.stopped) return;

		this.host.apply({
			mode: "migrating",
			pdsSupportsSpaces: true,
			migration: { spacesTotal, spacesDone },
		});
	};

	private migrateSpace = async (space: string) => {
		if (space === this.preferencesSpace.space) {
			await this.preferencesSpace.create();
		}

		await this.copier.replay(space);

		if (this.stopped || (await this.settle(space))) return;

		log.warn("a copied space did not match, copying the difference again");

		await this.begin();
		await this.copier.replay(space);

		if (this.stopped || (await this.settle(space))) return;

		throw mismatch(
			colibri.polyfill.completeMigration.main.nsid,
			"The copied space did not match after a second try",
		);
	};

	private settle = async (space: string) => {
		await this.grantIfPreferences(space);

		const matched = await this.complete(space);

		if (matched) this.host.markMoved(space);

		return matched;
	};

	private grantIfPreferences = async (space: string) => {
		if (space !== this.preferencesSpace.space) return;
		if (await this.grantPreferences()) return;

		throw mismatch(
			colibri.polyfill.completeMigration.main.nsid,
			"Colibri could not get access to the copied preferences",
		);
	};

	private complete = async (space: string) => {
		try {
			const output = await this.transport.procedure(
				colibri.polyfill.completeMigration.main,
				{ body: { space } },
			);

			const matched = output.mode !== "polyfill" && !output.missing?.length;

			if (!matched) {
				log.warn("the provider's copy of a space differs", {
					space: spaceKind(space),
					missing: output.missing?.length ?? 0,
				});
			}

			return matched;
		} catch (error) {
			if (unknownCodeOf(error) !== "VerificationFailed") throw error;

			log.warn("the provider's copy of a space could not be checked", {
				space: spaceKind(space),
				reason: (error as ColibriError).serverMessage,
			});

			return false;
		}
	};
}
