import { describe, expect, it } from "vitest";
import { findInlineChips } from "./inline-chips";

const PLC = "did:plc:m6236qev4xq3sjzvvrqc5mhz";

const dids = (text: string, openEnded = false) => {
	return findInlineChips(text, { openEnded }).flatMap((match) =>
		match.kind === "did" ? [text.slice(match.start, match.end)] : [],
	);
};

describe("DID mentions", () => {
	it("finds a bare did:plc once all 24 characters are typed", () => {
		expect(dids(`hi @${PLC}`)).toEqual([`@${PLC}`]);
		expect(dids(`hi @${PLC.slice(0, -1)}`)).toEqual([]);
	});

	it("waits for whitespace after a bare did:web", () => {
		expect(dids("ping @did:web:example.com")).toEqual([]);

		expect(dids("ping @did:web:example.com now")).toEqual([
			"@did:web:example.com",
		]);
	});

	it("takes a bare did:web at the end when open ended", () => {
		expect(dids("ping @did:web:example.com", true)).toEqual([
			"@did:web:example.com",
		]);
	});

	it("skips escaped mentions", () => {
		expect(dids(`\\@${PLC}`)).toEqual([]);
		expect(dids(`\\\\ @${PLC}`)).toEqual([`@${PLC}`]);
	});

	it("skips mentions inside code", () => {
		expect(dids(`\` @${PLC}\``)).toEqual([]);
		expect(dids(`\`\`\`\n@${PLC}\n\`\`\``)).toEqual([]);
	});

	it("needs a word boundary before a bare mention", () => {
		expect(dids(`mail@${PLC}`)).toEqual([]);
	});
});

describe("typed links", () => {
	const links = (text: string) => {
		return findInlineChips(text, { links: true }).flatMap((match) =>
			match.kind === "link" ? [match.uri] : [],
		);
	};

	it("finds a link once whitespace follows it", () => {
		expect(links("see https://colibri.social/app")).toEqual([]);

		expect(links("see https://colibri.social/app ")).toEqual([
			"https://colibri.social/app",
		]);
	});

	it("leaves markdown link targets alone", () => {
		expect(links("[x](https://colibri.social/app) ")).toEqual([]);
		expect(links("<https://colibri.social/app> ")).toEqual([]);
	});
});
