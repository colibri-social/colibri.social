import { GITHUB_TOKEN } from "astro:env/server";

export type GithubRelease = {
	draft: boolean;
	tag_name: string;
	html_url: string;
	assets: Array<{ name: string; browser_download_url: string }>;
};

export type UpdateChannel = "stable" | "spaces";

const REPO = "colibri-social/colibri.social";
export const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;
export const CACHE_TTL_MS = 15 * 60 * 1000;

const SPACES_TAG = /-spaces\./;

const INSTALLERS = {
	"android-apk": "_universal.apk",
	"macos-dmg": "_universal.dmg",
	"windows-exe": "_x64-setup.exe",
	"linux-appimage-x64": "_amd64.AppImage",
	"linux-appimage-arm64": "_aarch64.AppImage",
	"linux-deb-x64": "_amd64.deb",
	"linux-deb-arm64": "_arm64.deb",
	"linux-rpm-x64": ".x86_64.rpm",
	"linux-rpm-arm64": ".aarch64.rpm",
} as const;

export type InstallerId = keyof typeof INSTALLERS;

let releasesCache: { releases: GithubRelease[]; fetchedAt: number } | null =
	null;

const releaseChannel = (release: GithubRelease): UpdateChannel => {
	return SPACES_TAG.test(release.tag_name) ? "spaces" : "stable";
};

export const githubHeaders = (): HeadersInit => {
	const headers: Record<string, string> = {
		accept: "application/vnd.github+json",
	};

	if (GITHUB_TOKEN) headers.authorization = `Bearer ${GITHUB_TOKEN}`;

	return headers;
};

const fetchReleases = async (): Promise<GithubRelease[] | null> => {
	if (releasesCache && Date.now() - releasesCache.fetchedAt < CACHE_TTL_MS) {
		return releasesCache.releases;
	}

	const res = await fetch(
		`https://api.github.com/repos/${REPO}/releases?per_page=30`,
		{ headers: githubHeaders() },
	);

	if (!res.ok) return null;

	const releases = (await res.json()) as GithubRelease[];

	releasesCache = { releases, fetchedAt: Date.now() };

	return releases;
};

export const findLatestRelease = async (
	channel: UpdateChannel,
): Promise<GithubRelease | undefined> => {
	const releases = await fetchReleases();

	return releases?.find((r) => !r.draft && releaseChannel(r) === channel);
};

export const isInstallerId = (id: string): id is InstallerId => {
	return Object.hasOwn(INSTALLERS, id);
};

export const installerUrl = async (
	id: InstallerId,
): Promise<string | undefined> => {
	const suffix = INSTALLERS[id];
	const release = await findLatestRelease("stable");
	const asset = release?.assets.find((a) => a.name.endsWith(suffix));

	return asset?.browser_download_url;
};
