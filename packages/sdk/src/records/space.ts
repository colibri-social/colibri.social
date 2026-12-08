import type { social } from "@colibri-social/lexicons";
import { colibri } from "@colibri-social/lib";
import type { Transport } from "../transport.js";
import { isRecordMissing } from "./host-mode.js";
import type { SpaceRouter } from "./router.js";

type ApplyWritesInput = social.colibri.beta.polyfill.applyWrites.$InputBody;

type PolyfillWrite = ApplyWritesInput["writes"][number];

type RecordView = social.colibri.beta.polyfill.defs.RecordView;

/**
 * A record as `getRecord` returns it.
 */
export type StoredRecord = { uri: string; cid?: string; value: unknown };

/**
 * A record found by listing a Space collection.
 */
export type SpaceListedRecord = {
	collection: string;
	rkey: string;
	cid?: string;
	value?: unknown;
};

/**
 * The address of one record in a Space.
 */
export type SpaceRecordTarget = {
	space: string;
	collection: string;
	rkey: string;
	/**
	 * The DID of the repo inside the Space. Defaults to the signed-in account.
	 */
	repo?: string;
};

/**
 * A collection of the account's records in a Space.
 */
export type SpaceCollectionTarget = {
	space: string;
	collection: string;
	repo?: string;
};

/**
 * The URI and CID of a record that was written.
 */
export type WrittenRef = { uri: string; cid: string };

type ListedPage = { cursor?: string; records: SpaceListedRecord[] };

type RecordValue = Record<string, unknown>;

const RECORD_PAGE = 100;

/**
 * The most pages `find` and `list` read before they stop.
 */
export const RECORD_SCAN_LIMIT = 10;

const rkeyOf = (uri: string) => {
	return uri.slice(uri.lastIndexOf("/") + 1);
};

const listedOf = (collection: string, view: RecordView): SpaceListedRecord => {
	return {
		collection,
		rkey: rkeyOf(view.uri),
		cid: view.cid,
		value: view.value,
	};
};

const ignoreMissing = async (run: () => Promise<unknown>) => {
	try {
		await run();
	} catch (error) {
		if (isRecordMissing(error)) return;

		throw error;
	}
};

/**
 * Records inside Spaces, routed to the PDS or the AppView. Get it from
 * `records.space`.
 */
export class SpaceRecords {
	private transport: Transport;
	private router: SpaceRouter;

	constructor(transport: Transport, router: SpaceRouter) {
		this.transport = transport;
		this.router = router;
	}

	/**
	 * Creates a record.
	 *
	 * @throws `ColibriError` when a record with this key already exists.
	 */
	create = (target: SpaceRecordTarget, record: RecordValue) => {
		return this.router.routed(
			target,
			() => this.pdsWrite("com.atproto.space.createRecord", target, record),
			() => this.hostedWrite("create", target, record),
		);
	};

	/**
	 * Creates or replaces a record.
	 */
	put = (target: SpaceRecordTarget, record: RecordValue) => {
		return this.router.routed(
			target,
			() => this.pdsWrite("com.atproto.space.putRecord", target, record),
			() => this.hostedPut(target, record),
		);
	};

	/**
	 * Deletes a record. Deleting a record that doesn't exist succeeds.
	 */
	delete = (target: SpaceRecordTarget): Promise<void> => {
		return this.router.routed(
			target,
			() =>
				ignoreMissing(() =>
					this.router.hinted(target.space, () =>
						this.transport.pdsProcedure("com.atproto.space.deleteRecord", {
							body: {
								space: target.space,
								repo: this.router.repoOf(target),
								collection: target.collection,
								rkey: target.rkey,
							},
						}),
					),
				),
			() =>
				ignoreMissing(() =>
					this.applyHosted(target.space, {
						$type: "social.colibri.beta.polyfill.applyWrites#delete",
						collection: target.collection,
						rkey: target.rkey,
					} as PolyfillWrite),
				),
		);
	};

	/**
	 * Reads a record.
	 *
	 * @throws `ColibriError` when the record doesn't exist.
	 */
	get = (target: SpaceRecordTarget): Promise<StoredRecord> => {
		return this.router.routed(
			target,
			() =>
				this.transport.pdsQuery<StoredRecord>("com.atproto.space.getRecord", {
					params: {
						space: target.space,
						repo: this.router.repoOf(target),
						collection: target.collection,
						rkey: target.rkey,
					},
				}),
			() =>
				this.transport.query(colibri.polyfill.getRecord.main, {
					params: {
						space: target.space,
						collection: target.collection,
						rkey: target.rkey,
					},
				}),
		);
	};

	/**
	 * Returns the first record whose value matches, reading at most 10 pages of
	 * 100.
	 */
	find = async (
		target: SpaceCollectionTarget,
		match: (value: RecordValue) => boolean,
	): Promise<SpaceListedRecord | undefined> => {
		let cursor: string | undefined;

		for (let index = 0; index < RECORD_SCAN_LIMIT; index++) {
			const result = await this.page(target, cursor);

			const hit = result.records.find((record) =>
				match((record.value ?? {}) as RecordValue),
			);

			if (hit) return hit;
			if (!result.cursor || result.records.length === 0) return undefined;

			cursor = result.cursor;
		}

		return undefined;
	};

	/**
	 * Lists a collection, reading at most 10 pages of 100 records.
	 */
	list = async (
		target: SpaceCollectionTarget,
	): Promise<SpaceListedRecord[]> => {
		const found: SpaceListedRecord[] = [];
		let cursor: string | undefined;

		for (let index = 0; index < RECORD_SCAN_LIMIT; index++) {
			const result = await this.page(target, cursor);

			found.push(...result.records);

			if (!result.cursor || result.records.length === 0) break;

			cursor = result.cursor;
		}

		return found;
	};

	private pdsWrite = (
		nsid: "com.atproto.space.createRecord" | "com.atproto.space.putRecord",
		target: SpaceRecordTarget,
		record: RecordValue,
	) => {
		return this.router.hinted(target.space, () =>
			this.transport.pdsProcedure<WrittenRef>(nsid, {
				body: {
					space: target.space,
					repo: this.router.repoOf(target),
					collection: target.collection,
					rkey: target.rkey,
					record: { $type: target.collection, ...record },
				},
			}),
		);
	};

	private applyHosted = async (space: string, write: PolyfillWrite) => {
		const output = await this.transport.procedure(
			colibri.polyfill.applyWrites.main,
			{ body: { space, writes: [write] } as ApplyWritesInput },
		);

		return output.results[0];
	};

	private hostedWrite = async (
		kind: "create" | "update",
		target: SpaceRecordTarget,
		record: RecordValue,
	): Promise<WrittenRef> => {
		const result = await this.applyHosted(target.space, {
			$type: `social.colibri.beta.polyfill.applyWrites#${kind}`,
			collection: target.collection,
			rkey: target.rkey,
			value: { $type: target.collection, ...record },
		} as PolyfillWrite);

		return result && "uri" in result
			? { uri: result.uri, cid: result.cid }
			: { uri: "", cid: "" };
	};

	private hostedPut = async (
		target: SpaceRecordTarget,
		record: RecordValue,
	): Promise<WrittenRef> => {
		try {
			return await this.hostedWrite("update", target, record);
		} catch (error) {
			if (!isRecordMissing(error)) throw error;

			return this.hostedWrite("create", target, record);
		}
	};

	private pdsPage = (
		target: SpaceCollectionTarget,
		cursor: string | undefined,
	) => {
		return this.transport.pdsQuery<ListedPage>(
			"com.atproto.space.listRecords",
			{
				params: {
					space: target.space,
					repo: this.router.repoOf(target),
					collection: target.collection,
					limit: RECORD_PAGE,
					cursor,
				},
			},
		);
	};

	private hostedPage = async (
		target: SpaceCollectionTarget,
		cursor: string | undefined,
	): Promise<ListedPage> => {
		const output = await this.transport.query(
			colibri.polyfill.listRecords.main,
			{
				params: {
					space: target.space,
					collection: target.collection,
					limit: RECORD_PAGE,
					cursor,
				},
			},
		);

		return {
			cursor: output.cursor,
			records: output.records.map((view) => listedOf(target.collection, view)),
		};
	};

	private page = (
		target: SpaceCollectionTarget,
		cursor: string | undefined,
	): Promise<ListedPage> => {
		return this.router.routed(
			target,
			() => this.pdsPage(target, cursor),
			() => this.hostedPage(target, cursor),
		);
	};
}
