import type { APIRoute } from "astro";
import { installerUrl, isInstallerId, RELEASES_PAGE } from "../../lib/releases";

export const GET: APIRoute = async ({ params, redirect }) => {
	const id = params.installer;

	if (!id || !isInstallerId(id)) return new Response(null, { status: 404 });

	const url = await installerUrl(id).catch(() => undefined);

	return redirect(url ?? RELEASES_PAGE, 302);
};
