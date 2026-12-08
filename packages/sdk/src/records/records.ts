import { colibri } from "@colibri-social/lib";
import type { Transport } from "../transport.js";
import {
	type BlobRef,
	rawOf,
	tooLargeOf,
	type UploadOptions,
} from "./blobs.js";
import { HostMode } from "./host-mode.js";
import { RepoRecords } from "./repo.js";
import { SpaceRouter } from "./router.js";
import { SpaceRecords } from "./space.js";

/**
 * Options for `new Records()`.
 */
export type RecordsOptions = {
	transport: Transport;
	/**
	 * Tracks where the account's Space data lives. Created by default.
	 * Pass `false` to always write to the PDS.
	 */
	host?: HostMode | false;
	/**
	 * Runs after each write to a Space on the PDS, such as to tell the live
	 * socket which Space changed.
	 */
	onSpaceWrite?: (space: string) => void;
};

/**
 * Reads and writes records in Spaces and in the account's repository.
 *
 * An account whose PDS can't hold Spaces keeps its Space data with the
 * AppView. `Records` sends every Space call to wherever the data lives.
 */
export class Records {
	private transport: Transport;
	private router: SpaceRouter;

	/**
	 * Where the account's Space data lives, or `null` when routing is off.
	 */
	readonly host: HostMode | null;
	/**
	 * Records inside Spaces.
	 */
	readonly space: SpaceRecords;
	/**
	 * Records in the account's own public repository.
	 */
	readonly repo: RepoRecords;

	constructor(options: RecordsOptions) {
		this.transport = options.transport;

		this.host =
			options.host === false
				? null
				: (options.host ?? new HostMode(options.transport));

		this.router = new SpaceRouter(
			options.transport,
			this.host,
			options.onSpaceWrite,
		);

		this.space = new SpaceRecords(options.transport, this.router);
		this.repo = new RepoRecords(options.transport);
	}

	/**
	 * Stores a file as a blob for a Space, on the PDS or with the AppView.
	 *
	 * @returns The blob reference to put into a record.
	 * @throws `ColibriError` with code `ServerFileTooLarge` when the server
	 * refuses the size.
	 */
	upload = (file: Blob, options: UploadOptions = {}): Promise<BlobRef> => {
		return this.router.routed(
			{ space: options.space },
			() => this.repo.upload(file, options),
			() => this.hostedUpload(file, options),
		);
	};

	private hostedUpload = async (
		file: Blob,
		options: UploadOptions,
	): Promise<BlobRef> => {
		try {
			const result = await this.transport.appViewProcedure<{ blob: BlobRef }>(
				colibri.polyfill.uploadBlob.main.nsid,
				{
					...(options.space ? { params: { space: options.space } } : {}),
					raw: rawOf(file),
					signal: options.signal,
					onProgress: options.onProgress,
				},
			);

			return result.blob;
		} catch (error) {
			throw tooLargeOf(error, "polyfill.uploadBlob", file.size);
		}
	};
}
