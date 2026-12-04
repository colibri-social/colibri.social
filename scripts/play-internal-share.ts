import { readFile, writeFile } from "node:fs/promises";
import { accessToken, fail, PACKAGE_NAME, serviceAccount } from "./lib/play.ts";

type InternalAppSharingArtifact = {
	downloadUrl?: string;
	sha256?: string;
};

const UPLOAD_URL = `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/internalappsharing/${PACKAGE_NAME}/artifacts/bundle?uploadType=media`;

const flags = new Map<string, string>();

for (const arg of process.argv.slice(2)) {
	const match = /^--([^=]+)=(.*)$/.exec(arg);

	if (match) flags.set(match[1], match[2]);
}

const bundlePath = flags.get("aab") ?? fail("--aab=<path> is required");
const outPath = flags.get("out");

const upload = async () => {
	const token = await accessToken(serviceAccount());
	const bundle = await readFile(bundlePath);

	const response = await fetch(UPLOAD_URL, {
		method: "POST",
		headers: {
			authorization: `Bearer ${token}`,
			"content-type": "application/octet-stream",
		},
		body: bundle,
	});

	const text = await response.text();

	if (!response.ok) {
		return fail(`internal app sharing upload failed: ${response.status} ${text}`);
	}

	const artifact = JSON.parse(text) as InternalAppSharingArtifact;

	return (
		artifact.downloadUrl ?? fail("internal app sharing returned no download URL")
	);
};

const url = await upload();

console.log(url);

if (outPath) await writeFile(outPath, `${url}\n`);
