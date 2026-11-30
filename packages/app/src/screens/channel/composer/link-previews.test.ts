import { describe, expect, it } from "vitest";
import type { Facet } from "../../../data/types";
import { isDirectMediaUrl, suppressedLinksFor } from "./link-previews";

const link = (uri: string, start: number): Facet => {
	return {
		index: { byteStart: start, byteEnd: start + 4 },
		features: [{ $type: "social.colibri.beta.richtext.facet#link", uri }],
	} as unknown as Facet;
};

const facets = [
	link("https://example.com/post", 0),
	link("https://media.example.com/cat.gif", 10),
	link("https://example.com/photo.JPG?size=large", 20),
	link("https://example.com/post", 30),
	link(
		"https://tenor.com/view/touhou-fumo-plushie-plush-hello-gif-21004226",
		40,
	),
];

describe("composer link previews", () => {
	it("keeps previews when the viewer shows them by default", () => {
		expect(suppressedLinksFor(facets, true)).toEqual([]);
	});

	it("hides previews for every link except direct images, GIFs and GIF sites", () => {
		expect(suppressedLinksFor(facets, false)).toEqual([
			"https://example.com/post",
		]);
	});

	it("has nothing to hide in a message without links", () => {
		expect(suppressedLinksFor(undefined, false)).toEqual([]);
	});

	it("recognizes direct media links by their file type", () => {
		expect(isDirectMediaUrl("https://example.com/a.webp#x")).toBe(true);
		expect(isDirectMediaUrl("https://example.com/a.png")).toBe(true);
		expect(isDirectMediaUrl("https://example.com/png")).toBe(false);
		expect(isDirectMediaUrl("not a url")).toBe(false);
	});

	it("adds links written with angle brackets while previews stay on", () => {
		expect(
			suppressedLinksFor(facets, true, ["https://example.com/post"]),
		).toEqual(["https://example.com/post"]);
	});

	it("merges angle bracket links with the toggle without duplicates", () => {
		expect(
			suppressedLinksFor(facets, false, [
				"https://example.com/post",
				"https://media.example.com/cat.gif",
			]),
		).toEqual([
			"https://example.com/post",
			"https://media.example.com/cat.gif",
		]);
	});
});
