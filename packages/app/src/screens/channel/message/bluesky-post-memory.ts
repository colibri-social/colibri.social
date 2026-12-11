import type { BlueskyPostView } from "@colibri-social/sdk";

const REMEMBERED_POSTS = 200;

const settled = new Map<string, BlueskyPostView>();

export const rememberBlueskyPost = (url: string, view: BlueskyPostView) => {
	settled.delete(url);
	settled.set(url, view);

	if (settled.size <= REMEMBERED_POSTS) return;

	const oldest = settled.keys().next().value;

	if (oldest !== undefined) settled.delete(oldest);
};

export const recallBlueskyPost = (url: string | undefined) => {
	return url === undefined ? undefined : settled.get(url);
};
