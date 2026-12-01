import rss from "@astrojs/rss";
import type { APIRoute } from "astro";
import { renderFeedItem } from "@/lib/blog/feed";
import { listPosts } from "@/lib/blog/posts";

export const GET: APIRoute = async () => {
	const posts = await listPosts();
	const items = await Promise.all(posts.map(renderFeedItem));

	const response = await rss({
		title: "Colibri Blog",
		description:
			"News and updates about Colibri, the open source chat platform for communities big and small.",
		site: "https://colibri.social",
		items,
		customData: "<language>en</language>",
	});

	response.headers.set("Cache-Control", "public, max-age=300");

	return response;
};
