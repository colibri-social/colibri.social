import type { APIRoute } from "astro";

const IOS_APP_ID = "8V8SWK3942.social.colibri.app";

const APP_LINK_PATHS = ["/app/*", "/invite/*", "/emoji/*"];

export const GET: APIRoute = () => {
	const association = {
		applinks: {
			details: [
				{
					appIDs: [IOS_APP_ID],
					components: APP_LINK_PATHS.map((path) => ({ "/": path })),
				},
			],
		},
	};

	return new Response(JSON.stringify(association), {
		status: 200,
		headers: new Headers({
			"content-type": "application/json",
			"cache-control": "public, max-age=3600",
		}),
	});
};
