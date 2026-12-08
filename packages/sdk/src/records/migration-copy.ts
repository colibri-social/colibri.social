import type { social } from "@colibri-social/lexicons";
import { ColibriError, colibri } from "@colibri-social/lib";
import type { Transport } from "../transport.js";

export type MigrationRecord = social.colibri.beta.polyfill.defs.MigrationRecord;

const BATCH_SIZE = 50;
const HOSTED_PAGE = 200;
const NATIVE_PAGE = 1000;

const APPLY_WRITES = "com.atproto.space.applyWrites";
const LIST_NATIVE = "com.atproto.space.listRecords";
const UPLOAD_BLOB = "com.atproto.repo.uploadBlob";
const MISSING_REPO = new Set(["SpaceNotFound", "RepoNotFound", "NotFound"]);

type NativeWrite =
	| {
			$type:
				| "com.atproto.space.applyWrites#create"
				| "com.atproto.space.applyWrites#update";
			collection: string;
			rkey: string;
			value: unknown;
	  }
	| {
			$type: "com.atproto.space.applyWrites#delete";
			collection: string;
			rkey: string;
	  };

type NativeListing = {
	cursor?: string;
	records: Array<{ collection: string; rkey: string; cid: string }>;
};

const keyOf = (record: { collection: string; rkey: string }) => {
	return `${record.collection}/${record.rkey}`;
};

const collectBlobs = (value: unknown, found: Map<string, string>) => {
	if (Array.isArray(value)) {
		for (const item of value) collectBlobs(item, found);

		return;
	}

	if (!value || typeof value !== "object") return;

	const node = value as Record<string, unknown>;
	const link = (node.ref as { $link?: unknown } | undefined)?.$link;

	if (node.$type === "blob" && typeof link === "string") {
		found.set(link, typeof node.mimeType === "string" ? node.mimeType : "");

		return;
	}

	for (const child of Object.values(node)) collectBlobs(child, found);
};

export const unknownCodeOf = (error: unknown) => {
	if (!(error instanceof ColibriError)) return undefined;

	const code = error.context.unknownCode;

	return typeof code === "string" ? code : undefined;
};

const isMissingRepo = (error: unknown) => {
	if (!(error instanceof ColibriError)) return false;

	return (
		MISSING_REPO.has(error.code) || MISSING_REPO.has(unknownCodeOf(error) ?? "")
	);
};

const writesFor = (
	hosted: readonly MigrationRecord[],
	native: ReadonlyMap<string, string>,
) => {
	const kept = new Set<string>();
	const pending: MigrationRecord[] = [];
	const writes: NativeWrite[] = [];

	for (const record of hosted) {
		const key = keyOf(record);
		const existing = native.get(key);

		kept.add(key);

		if (existing === record.cid) continue;

		pending.push(record);

		writes.push({
			$type: existing
				? "com.atproto.space.applyWrites#update"
				: "com.atproto.space.applyWrites#create",
			collection: record.collection,
			rkey: record.rkey,
			value: record.value,
		});
	}

	for (const key of native.keys()) {
		if (kept.has(key)) continue;

		const split = key.indexOf("/");

		writes.push({
			$type: "com.atproto.space.applyWrites#delete",
			collection: key.slice(0, split),
			rkey: key.slice(split + 1),
		});
	}

	return { pending, writes };
};

/**
 * Copies one Space's records and blobs from the AppView to the PDS.
 */
export class SpaceCopier {
	private transport: Transport;
	private stopped: () => boolean;
	private uploaded = new Set<string>();

	constructor(transport: Transport, stopped: () => boolean) {
		this.transport = transport;
		this.stopped = stopped;
	}

	/**
	 * Makes the Space on the PDS match the AppView's copy. Creates missing
	 * records, updates changed ones, and deletes records the AppView doesn't
	 * have.
	 */
	replay = async (space: string): Promise<void> => {
		const [hosted, native] = await Promise.all([
			this.listHosted(space),
			this.listNative(space),
		]);

		const { pending, writes } = writesFor(hosted, native);

		await this.copyBlobs(space, pending);

		for (
			let from = 0;
			from < writes.length && !this.stopped();
			from += BATCH_SIZE
		) {
			await this.transport.pdsProcedure(APPLY_WRITES, {
				body: {
					space,
					repo: this.transport.did,
					writes: writes.slice(from, from + BATCH_SIZE),
				},
			});
		}
	};

	private listHosted = async (space: string) => {
		const records: MigrationRecord[] = [];
		let cursor: string | undefined;

		do {
			const page = await this.transport.query(
				colibri.polyfill.listForMigration.main,
				{ params: { space, limit: HOSTED_PAGE, cursor } },
			);

			records.push(...page.records);
			cursor = page.records.length > 0 ? page.cursor : undefined;
		} while (cursor && !this.stopped());

		return records;
	};

	private listNative = async (space: string) => {
		const found = new Map<string, string>();
		let cursor: string | undefined;

		try {
			do {
				const page = await this.transport.pdsQuery<NativeListing>(LIST_NATIVE, {
					params: {
						space,
						repo: this.transport.did,
						limit: NATIVE_PAGE,
						excludeValues: true,
						cursor,
					},
				});

				for (const record of page.records) found.set(keyOf(record), record.cid);

				cursor = page.records.length > 0 ? page.cursor : undefined;
			} while (cursor && !this.stopped());
		} catch (error) {
			if (isMissingRepo(error)) return found;

			throw error;
		}

		return found;
	};

	private copyBlobs = async (space: string, records: MigrationRecord[]) => {
		const blobs = new Map<string, string>();

		for (const record of records) collectBlobs(record.value, blobs);

		for (const [cid, mimeType] of blobs) {
			if (this.stopped()) return;
			if (this.uploaded.has(cid)) continue;

			const data = await this.transport.appViewBlob(
				colibri.polyfill.getBlob.main.nsid,
				{ cid, space },
			);

			await this.transport.pdsProcedure(UPLOAD_BLOB, {
				raw: {
					data,
					encoding: mimeType || data.type || "application/octet-stream",
				},
			});

			this.uploaded.add(cid);
		}
	};
}
