import { MAINTENANCE } from "astro:env/server";
import { defineMiddleware } from "astro:middleware";
import { isMaintenanceExempt } from "./lib/maintenance/exempt-paths";
import { NOINDEX } from "./site";

const maintenanceResponse = (pathname: string) => {
	if (isMaintenanceExempt(pathname)) return undefined;

	return new Response(null, { status: 302, headers: { location: "/" } });
};

const missingAssetResponse = (pathname: string) => {
	if (!pathname.startsWith("/assets/")) return undefined;

	return new Response("Not found", {
		status: 404,
		headers: {
			"content-type": "text/plain; charset=utf-8",
			"cache-control": "no-store",
		},
	});
};

export const onRequest = defineMiddleware(async (context, next) => {
	const response =
		missingAssetResponse(context.url.pathname) ||
		(MAINTENANCE && maintenanceResponse(context.url.pathname)) ||
		(await next());

	if (NOINDEX) response.headers.set("x-robots-tag", "noindex, nofollow");

	return response;
});
