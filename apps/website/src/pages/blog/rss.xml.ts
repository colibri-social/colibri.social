import type { APIRoute } from "astro";
import { BLOG_FEED_URL } from "@/lib/blog/config";

export const GET: APIRoute = ({ redirect }) => {
	return redirect(BLOG_FEED_URL, 302);
};
