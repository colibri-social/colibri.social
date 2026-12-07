import { ColibriError } from "@colibri-social/lib";
import type { Transport } from "../transport.js";
import {
	type BlobRef,
	rawOf,
	tooLargeOf,
	type UploadOptions,
} from "./blobs.js";
import {
	RECORD_SCAN_LIMIT,
	type StoredRecord,
	type WrittenRef,
} from "./space.js";

const RECORD_PAGE = 100;

type RepoPage = { cursor?: string; records: StoredRecord[] };

export class RepoRecords {
	private transport: Transport;

	constructor(transport: Transport) {
		this.transport = transport;
	}

	get = async (
		collection: string,
		rkey: string,
	): Promise<StoredRecord | undefined> => {
		try {
			return await this.transport.pdsQuery<StoredRecord>(
				"com.atproto.repo.getRecord",
				{ params: { repo: this.transport.did, collection, rkey } },
			);
		} catch (error) {
			if (
				error instanceof ColibriError &&
				(error.status === 400 || error.status === 404)
			) {
				return undefined;
			}

			throw error;
		}
	};

	put = (
		collection: string,
		rkey: string,
		record: Record<string, unknown>,
	): Promise<WrittenRef> => {
		return this.transport.pdsProcedure<WrittenRef>(
			"com.atproto.repo.putRecord",
			{
				body: {
					repo: this.transport.did,
					collection,
					rkey,
					record: { $type: collection, ...record },
				},
			},
		);
	};

	delete = async (collection: string, rkey: string): Promise<void> => {
		await this.transport.pdsProcedure("com.atproto.repo.deleteRecord", {
			body: { repo: this.transport.did, collection, rkey },
		});
	};

	list = async (collection: string): Promise<StoredRecord[]> => {
		const found: StoredRecord[] = [];
		let cursor: string | undefined;

		for (let page = 0; page < RECORD_SCAN_LIMIT; page++) {
			const result = await this.transport.pdsQuery<RepoPage>(
				"com.atproto.repo.listRecords",
				{
					params: {
						repo: this.transport.did,
						collection,
						limit: RECORD_PAGE,
						cursor,
					},
				},
			);

			found.push(...result.records);

			if (!result.cursor || result.records.length === 0) break;

			cursor = result.cursor;
		}

		return found;
	};

	upload = async (
		file: Blob,
		options: UploadOptions = {},
	): Promise<BlobRef> => {
		try {
			const result = await this.transport.pdsProcedure<{ blob: BlobRef }>(
				"com.atproto.repo.uploadBlob",
				{
					raw: rawOf(file),
					signal: options.signal,
					onProgress: options.onProgress,
				},
			);

			return result.blob;
		} catch (error) {
			throw tooLargeOf(error, "repo.uploadBlob", file.size);
		}
	};
}
