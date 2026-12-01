import { getLinearBlocks } from "@colibri-social/standard-renderer";
import LeafletDocument from "@colibri-social/standard-renderer/astro/LeafletDocument.astro";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { blobUrl } from "./blob";
import { feedItem } from "./feed-item";
import type { BlogPost } from "./posts";

let containerPromise: Promise<AstroContainer> | undefined;

const renderPostHtml = async (post: BlogPost) => {
	containerPromise ??= AstroContainer.create();

	const container = await containerPromise;

	return container.renderToString(LeafletDocument, {
		props: {
			blocks: getLinearBlocks(post.doc),
			resolveBlob: blobUrl,
		},
	});
};

export const renderFeedItem = async (post: BlogPost) => {
	try {
		return feedItem(post, await renderPostHtml(post));
	} catch {
		return feedItem(post);
	}
};
