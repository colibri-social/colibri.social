import { colibri } from "@colibri-social/lib";
import type { BlobLocator } from "./model.js";

/**
 * Builds image URLs that point at the AppView's blob endpoint. Without an
 * origin, the URLs are relative.
 */
export const emojiBlobLocator = (origin: string | undefined): BlobLocator => {
	return (blob) => {
		const query = new URLSearchParams({ did: blob.did, cid: blob.cid });

		return `${origin ?? ""}/xrpc/${colibri.blob.get.main.nsid}?${query}`;
	};
};
