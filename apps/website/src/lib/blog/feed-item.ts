import type { RSSFeedItem } from "@astrojs/rss";
import { blobUrl } from "./blob";
import { postUrl } from "./config";
import type { BlogPost } from "./posts";

const escapeHtml = (value: string) => {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll('"', "&quot;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");
};

const coverHtml = (post: BlogPost) => {
	const cover = blobUrl(post.doc.coverImage);

	if (!cover) return "";

	return `<p><img src="${escapeHtml(cover)}" alt="" /></p>`;
};

const descriptionHtml = (post: BlogPost) => {
	const { description } = post.doc;

	if (!description) return "";

	return `<p>${escapeHtml(description)}</p>`;
};

export const feedItem = (post: BlogPost, html?: string): RSSFeedItem => {
	const { doc } = post;

	return {
		title: doc.title,
		description: doc.description,
		pubDate: new Date(doc.publishedAt),
		link: postUrl(post.rkey),
		categories: doc.tags,
		content: `${coverHtml(post)}${html ?? descriptionHtml(post)}`,
	};
};
