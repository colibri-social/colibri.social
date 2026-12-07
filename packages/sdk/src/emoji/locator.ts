import { colibri } from "@colibri-social/lib";
import type { BlobLocator } from "./model.js";

export const emojiBlobLocator = (origin: string | undefined): BlobLocator => {
	return (blob) => {
		const query = new URLSearchParams({ did: blob.did, cid: blob.cid });

		return `${origin ?? ""}/xrpc/${colibri.blob.get.main.nsid}?${query}`;
	};
};
