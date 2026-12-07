import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("astro:env/server", () => ({ GITHUB_TOKEN: undefined }));

const RELEASES_PAGE =
	"https://github.com/colibri-social/colibri.social/releases/latest";

const ASSET_NAMES = [
	"Colibri.Social-1.0.0-1.aarch64.rpm",
	"Colibri.Social-1.0.0-1.aarch64.rpm.sig",
	"Colibri.Social-1.0.0-1.x86_64.rpm",
	"Colibri.Social_1.0.0_aarch64.AppImage",
	"Colibri.Social_1.0.0_amd64.AppImage",
	"Colibri.Social_1.0.0_amd64.AppImage.sig",
	"Colibri.Social_1.0.0_amd64.deb",
	"Colibri.Social_1.0.0_arm64.deb",
	"Colibri.Social_1.0.0_universal.apk",
	"Colibri.Social_1.0.0_universal.dmg",
	"Colibri.Social_1.0.0_x64-setup.exe",
	"Colibri.Social_1.0.0_x64-setup.exe.sig",
];

const asset = (name: string) => {
	return {
		name,
		browser_download_url: `https://example.test/v1.0.0/${name}`,
	};
};

const stubGithub = (response: () => Response) => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => response()),
	);
};

const releasesResponse = () => {
	return Response.json([
		{
			draft: false,
			tag_name: "v1.1.0-spaces.1",
			assets: ASSET_NAMES.map((name) => asset(name.replace("1.0.0", "1.1.0"))),
		},
		{
			draft: false,
			tag_name: "v1.0.0",
			assets: ASSET_NAMES.map(asset),
		},
	]);
};

const call = async (installer: string) => {
	const module = await import("../pages/download/[installer].ts");

	const redirect = (location: string, status: number) => {
		return new Response(null, { status, headers: { location } });
	};

	return module.GET({
		params: { installer },
		redirect,
	} as unknown as APIContext);
};

describe("installer download route", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each([
		["android-apk", "Colibri.Social_1.0.0_universal.apk"],
		["macos-dmg", "Colibri.Social_1.0.0_universal.dmg"],
		["windows-exe", "Colibri.Social_1.0.0_x64-setup.exe"],
		["linux-appimage-x64", "Colibri.Social_1.0.0_amd64.AppImage"],
		["linux-appimage-arm64", "Colibri.Social_1.0.0_aarch64.AppImage"],
		["linux-deb-x64", "Colibri.Social_1.0.0_amd64.deb"],
		["linux-deb-arm64", "Colibri.Social_1.0.0_arm64.deb"],
		["linux-rpm-x64", "Colibri.Social-1.0.0-1.x86_64.rpm"],
		["linux-rpm-arm64", "Colibri.Social-1.0.0-1.aarch64.rpm"],
	])("redirects %s to the stable %s", async (installer, name) => {
		stubGithub(releasesResponse);

		const res = await call(installer);

		expect(res.status).toBe(302);

		expect(res.headers.get("location")).toBe(
			`https://example.test/v1.0.0/${name}`,
		);
	});

	it("returns 404 for an unknown installer", async () => {
		stubGithub(releasesResponse);

		const res = await call("linux-snap-x64");

		expect(res.status).toBe(404);
	});

	it("falls back to the releases page when GitHub fails", async () => {
		stubGithub(() => new Response(null, { status: 500 }));

		const res = await call("macos-dmg");

		expect(res.status).toBe(302);
		expect(res.headers.get("location")).toBe(RELEASES_PAGE);
	});

	it("falls back to the releases page when the asset is missing", async () => {
		stubGithub(() => {
			return Response.json([{ draft: false, tag_name: "v1.0.0", assets: [] }]);
		});

		const res = await call("windows-exe");

		expect(res.headers.get("location")).toBe(RELEASES_PAGE);
	});
});
