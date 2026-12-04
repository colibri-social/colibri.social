import { spawnSync } from "node:child_process";
import {
	access,
	copyFile,
	mkdir,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FONTS = [
	{
		family: "Colibri Emoji",
		file: "ColibriEmoji",
		format: ["glyf_colr_0"],
	},
	{
		family: "Colibri Emoji Bitmap",
		file: "ColibriEmojiBitmap",
		format: ["sbix", "--bitmap_resolution", "160"],
	},
];

const UPEM = 2048;
const ADVANCE = 2560;
const ASCENDER = 1997;
const DESCENDER = -563;
const VARIATION_SELECTOR = 0xfe0f;
const KEYCAP = 0x20e3;
const EXCLUDED_FROM_RANGE = new Set([0x20, 0xa9, 0xae, 0x2122]);

const root = dirname(
	fileURLToPath(new URL("../package.json", import.meta.url)),
);

const assetsPackage = JSON.parse(
	await readFile(join(root, "..", "assets", "package.json"), "utf8"),
);

const version = (assetsPackage.devDependencies["@twemoji/api"] ?? "").replace(
	/^[^0-9]*/,
	"",
);

if (!version) {
	console.error(
		"Could not resolve the @twemoji/api version from packages/assets.",
	);

	process.exit(1);
}

const work = join(tmpdir(), `colibri-emoji-font-${version}`);
const venv = join(tmpdir(), "colibri-nanoemoji-venv");
const python = join(venv, "bin", "python");
const svgDir = join(work, "svg");
const stageDir = join(work, "stage");
const buildDir = join(work, "build");
const fontsDir = join(root, "src", "fonts");
const cssOut = join(root, "src", "styles", "emoji-font.css");
const unsupportedOut = join(root, "src", "utils", "emoji-unsupported.json");

const datasetPath = join(
	root,
	"node_modules",
	"unicode-emoji-json",
	"data-by-emoji.json",
);

const run = (command, args, options = {}) => {
	const result = spawnSync(command, args, { stdio: "inherit", ...options });

	if (result.status !== 0) {
		console.error(`${command} ${args.slice(0, 3).join(" ")} failed`);
		process.exit(result.status ?? 1);
	}
};

const exists = async (path) => {
	try {
		await access(path);

		return true;
	} catch {
		return false;
	}
};

if (/\s/.test(tmpdir())) {
	console.error("nanoemoji's ninja build breaks on paths with spaces.");
	process.exit(1);
}

if (!(await exists(python))) {
	run("python3", ["-m", "venv", venv]);
	run(python, ["-m", "pip", "install", "--quiet", "nanoemoji", "brotli"]);
}

if (!(await exists(svgDir))) {
	await mkdir(svgDir, { recursive: true });

	const archive = join(work, "twemoji.tar.gz");

	const response = await fetch(
		`https://codeload.github.com/jdecked/twemoji/tar.gz/refs/tags/v${version}`,
	);

	if (!response.ok) {
		console.error(`Download failed: ${response.status}`);
		process.exit(1);
	}

	await writeFile(archive, Buffer.from(await response.arrayBuffer()));

	run("tar", [
		"-xzf",
		archive,
		"-C",
		svgDir,
		"--strip-components=3",
		`twemoji-${version}/assets/svg`,
	]);
}

const toPoints = (name) => {
	return name
		.replace(/\.svg$/, "")
		.split("-")
		.map((part) => Number.parseInt(part, 16));
};

const keyOf = (points) => {
	return points.map((point) => point.toString(16)).join("_");
};

const variantsOf = (points) => {
	const variants = [points];
	const stripped = points.filter((point) => point !== VARIATION_SELECTOR);

	if (stripped.length !== points.length && stripped.length > 0) {
		variants.push(stripped);
	}

	if (points.length === 2 && points[1] === KEYCAP) {
		variants.push([points[0], VARIATION_SELECTOR, KEYCAP]);
	}

	return variants;
};

await rm(stageDir, { recursive: true, force: true });
await mkdir(stageDir, { recursive: true });

const files = (await readdir(svgDir)).filter((name) => name.endsWith(".svg"));
const sources = new Map();

for (const name of files) sources.set(keyOf(toPoints(name)), name);

const staged = new Map();

for (const name of files) {
	for (const variant of variantsOf(toPoints(name))) {
		const key = keyOf(variant);

		if (staged.has(key)) continue;
		if (key !== keyOf(toPoints(name)) && sources.has(key)) continue;

		staged.set(key, name);
	}
}

const dataset = JSON.parse(await readFile(datasetPath, "utf8"));
const unsupported = [];

for (const emoji of Object.keys(dataset)) {
	const points = [...emoji].map((character) => character.codePointAt(0));
	const key = keyOf(points);

	if (staged.has(key)) continue;

	const stripped = keyOf(
		points.filter((point) => point !== VARIATION_SELECTOR),
	);

	const source = staged.get(stripped);

	if (source) staged.set(key, source);
	else unsupported.push(emoji);
}

unsupported.sort();

await writeFile(unsupportedOut, `${JSON.stringify(unsupported, null, "\t")}\n`);

if (unsupported.length > 0) {
	console.warn(
		`Hiding ${unsupported.length} emoji without Twemoji: ${unsupported.join(" ")}`,
	);
}

const stagedNames = [];

for (const [key, name] of staged) {
	const target = `emoji_u${key}.svg`;

	await copyFile(join(svgDir, name), join(stageDir, target));
	stagedNames.push(target);
}

const finish = `
import json, sys
from fontTools.ttLib import TTFont
font = TTFont(sys.argv[1])
font.flavor = "woff2"
font.save(sys.argv[2])
print(json.dumps(sorted(font.getBestCmap().keys())))
`;

const buildFont = async (font) => {
	const fontBuildDir = join(buildDir, font.file);
	const output = join(fontsDir, `${font.file}.woff2`);

	await rm(fontBuildDir, { recursive: true, force: true });

	run(
		join(venv, "bin", "nanoemoji"),
		[
			"--color_format",
			...font.format,
			"--family",
			font.family,
			"--upem",
			String(UPEM),
			"--width",
			String(ADVANCE),
			"--ascender",
			String(ASCENDER),
			"--descender",
			String(DESCENDER),
			"--output_file",
			`${font.file}.ttf`,
			"--build_dir",
			fontBuildDir,
			...stagedNames,
		],
		{
			cwd: stageDir,
			env: { ...process.env, PATH: `${join(venv, "bin")}:${process.env.PATH}` },
		},
	);

	const result = spawnSync(
		python,
		["-c", finish, join(fontBuildDir, `${font.file}.ttf`), output],
		{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
	);

	if (result.status !== 0) {
		console.error(result.stderr);
		process.exit(1);
	}

	const { size } = await stat(output);

	console.log(
		`Built ${font.family} from Twemoji ${version}: ${stagedNames.length} sequences, ${(size / 1024).toFixed(0)} KB`,
	);

	return JSON.parse(result.stdout);
};

const cmaps = [];

for (const font of FONTS) cmaps.push(await buildFont(font));

const [cmap] = cmaps;

if (cmaps.some((other) => other.join() !== cmap.join())) {
	console.error("The emoji font builds cover different codepoints.");
	process.exit(1);
}

const codepoints = cmap.filter((point) => !EXCLUDED_FROM_RANGE.has(point));
const ranges = [];

for (const point of codepoints) {
	const last = ranges.at(-1);

	if (last && point === last[1] + 1) last[1] = point;
	else ranges.push([point, point]);
}

const hex = (point) => {
	return point.toString(16).toUpperCase();
};

const unicodeRange = ranges
	.map(([start, end]) =>
		start === end ? `U+${hex(start)}` : `U+${hex(start)}-${hex(end)}`,
	)
	.join(", ");

const fontFace = (font) => {
	return `@font-face {
	font-family: "${font.family}";
	src: url("../fonts/${font.file}.woff2") format("woff2");
	font-display: swap;
	font-weight: 100 900;
	font-style: normal;
	unicode-range: ${unicodeRange};
}
`;
};

await writeFile(cssOut, FONTS.map(fontFace).join("\n"));
