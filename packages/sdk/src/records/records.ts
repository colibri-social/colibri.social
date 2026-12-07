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

export type RecordsOptions = {
	transport: Transport;
	host?: HostMode | false;
	onSpaceWrite?: (space: string) => void;
};

export class Records {
	private transport: Transport;
	private router: SpaceRouter;

	readonly host: HostMode | null;
	readonly space: SpaceRecords;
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
