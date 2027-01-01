import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { expect, it } from "vitest";
import { esc, parseTemplate, renderOg } from "./render";
import { inviteTemplate } from "./templates";

const noiseImage = async (width: number, height: number) => {
	const png = await sharp(randomBytes(width * height * 3), {
		raw: { width, height, channels: 3 },
	})
		.png()
		.toBuffer();

	return `data:image/png;base64,${png.toString("base64")}`;
};

it("puts every image back in its own element", () => {
	const first = "data:image/png;base64,AAAA";
	const second = "data:image/png;base64,BBBB";

	const tree = JSON.stringify(
		parseTemplate(
			`<div><img src="${first}" /><p>${esc("a & b")}</p><img src="${second}" /></div>`,
		),
	);

	expect(tree.indexOf(first)).toBeGreaterThan(-1);
	expect(tree.indexOf(second)).toBeGreaterThan(tree.indexOf(first));
	expect(tree).toContain("a & b");
	expect(tree).not.toContain("og-image:");
});

it("renders an invite with full-size images in under five seconds", async () => {
	const [picture, banner] = await Promise.all([
		noiseImage(320, 320),
		noiseImage(1200, 250),
	]);

	const started = performance.now();

	const png = await renderOg(
		inviteTemplate({ name: "Test", picture, banner, memberCount: 2 }),
	);

	expect(performance.now() - started).toBeLessThan(5000);

	const { width, height } = await sharp(png).metadata();

	expect({ width, height }).toEqual({ width: 1200, height: 630 });
});
