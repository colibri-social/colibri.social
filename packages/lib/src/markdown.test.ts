import { describe, expect, it } from "vitest";
import type { ColibriRichTextFacet } from "./facets.js";
import {
	facetsToSource,
	LITERAL_SHORTCODE_FEATURE,
	normalizeWhitespace,
	parseMarkdown,
} from "./markdown.js";

type Feature = ColibriRichTextFacet["features"][number];

const kindOf = (feature: Feature): string => {
	return (feature.$type ?? "").split("#")[1] ?? "";
};

/** Facets as `start-end:kind` strings, for readable assertions */
const summarize = (facets: Array<ColibriRichTextFacet>): Array<string> => {
	return facets.map(
		(facet) =>
			`${facet.index.byteStart}-${facet.index.byteEnd}:${facet.features
				.map(kindOf)
				.join("+")}`,
	);
};

const buildFacet = (
	byteStart: number,
	byteEnd: number,
	...features: Array<Feature>
): ColibriRichTextFacet => {
	return {
		$type: "social.colibri.beta.richtext.facet",
		index: {
			$type: "social.colibri.beta.richtext.facet#byteSlice",
			byteStart,
			byteEnd,
		},
		features,
	};
};

const BOLD: Feature = { $type: "social.colibri.beta.richtext.facet#bold" };
const QUOTE: Feature = { $type: "social.colibri.beta.richtext.facet#quote" };

const CODEBLOCK: Feature = {
	$type: "social.colibri.beta.richtext.facet#codeblock",
};

const heading = (level: number): Feature => {
	return {
		$type: "social.colibri.beta.richtext.facet#heading",
		level,
	};
};

const list = (ordered: boolean): Feature => {
	return {
		$type: "social.colibri.beta.richtext.facet#list",
		ordered,
	};
};

const sliceFacet = (text: string, facet: ColibriRichTextFacet): string => {
	return new TextDecoder().decode(
		new TextEncoder()
			.encode(text)
			.subarray(facet.index.byteStart, facet.index.byteEnd),
	);
};

describe("quote lines", () => {
	it("marks a single quoted line", () => {
		const { text, facets } = parseMarkdown("> hello", []);

		expect(text).toBe("hello");
		expect(summarize(facets)).toEqual(["0-5:quote"]);
	});

	it("merges consecutive quoted lines into one quote", () => {
		const { text, facets } = parseMarkdown("> one\n> two", []);

		expect(text).toBe("one\ntwo");
		expect(summarize(facets)).toEqual(["0-7:quote"]);
	});

	it("ends a quote at the first unquoted line instead of absorbing it", () => {
		const { text, facets } = parseMarkdown("> one\nplain\n> two", []);

		expect(text).toBe("one\nplain\ntwo");
		expect(summarize(facets)).toEqual(["0-3:quote", "10-13:quote"]);
		expect(facets.map((f) => sliceFacet(text, f))).toEqual(["one", "two"]);
	});

	it("keeps quotes separated by a blank line separate", () => {
		const { text, facets } = parseMarkdown("> one\n\n> two", []);

		expect(text).toBe("one\n\ntwo");
		expect(summarize(facets)).toEqual(["0-3:quote", "5-8:quote"]);
	});

	it("requires whitespace or end of line after the marker", () => {
		const { text, facets } = parseMarkdown(">hello", []);

		expect(text).toBe(">hello");
		expect(facets).toEqual([]);
	});

	it("treats a marker alone on a line as an empty quoted line", () => {
		const { text, facets } = parseMarkdown("> one\n>\n> two", []);

		expect(text).toBe("one\n\ntwo");
		expect(summarize(facets)).toEqual(["0-8:quote"]);
	});

	it("starts a quote after unquoted text", () => {
		const { text, facets } = parseMarkdown("intro\n> quoted", []);

		expect(text).toBe("intro\nquoted");
		expect(summarize(facets)).toEqual(["6-12:quote"]);
	});

	it("allows up to three spaces before the marker", () => {
		const { text, facets } = parseMarkdown("   > indented", []);

		expect(text).toBe("indented");
		expect(summarize(facets)).toEqual(["0-8:quote"]);
	});

	it("keeps a carriage return from splitting one quote in two", () => {
		const { text, facets } = parseMarkdown("> one\r\n> two", []);

		expect(text).toBe("one\r\ntwo");
		expect(summarize(facets)).toEqual(["0-8:quote"]);
	});

	it("does not treat a marker inside a code block as a quote", () => {
		const { text, facets } = parseMarkdown("```\n> not a quote\n```", []);

		expect(text).toBe("> not a quote");
		expect(summarize(facets)).toEqual(["0-13:codeblock"]);
	});
});

describe("blocks nested in a quote", () => {
	it("keeps a heading sharing the quote's range as its own facet", () => {
		const { text, facets } = parseMarkdown("> # title", []);

		expect(text).toBe("title");
		expect(summarize(facets)).toEqual(["0-5:quote", "0-5:heading"]);
	});

	it("keeps a heading on a later quoted line", () => {
		const { text, facets } = parseMarkdown("> intro\n> # title", []);

		expect(text).toBe("intro\ntitle");
		expect(summarize(facets)).toEqual(["0-11:quote", "6-11:heading"]);
	});

	it("keeps list items inside the quote's range", () => {
		const { text, facets } = parseMarkdown("> - one\n> - two", []);

		expect(text).toBe("one\ntwo");
		expect(summarize(facets)).toEqual(["0-3:list", "0-7:quote", "4-7:list"]);
	});

	it("detects subtext on a quoted line", () => {
		const { text, facets } = parseMarkdown("> -# small", []);

		expect(text).toBe("small");
		expect(summarize(facets)).toEqual(["0-5:quote", "0-5:subtext"]);
	});

	it("covers a fenced block inside a quote with both facets", () => {
		const { text, facets } = parseMarkdown("> ```\n> code\n> ```", []);

		expect(text).toBe("code");
		expect(summarize(facets)).toEqual(["0-4:quote", "0-4:codeblock"]);
	});

	it("drops a fence that opens inside a quote and closes outside it", () => {
		const { facets } = parseMarkdown("> ```js\n> a\nb\n> ```", []);

		for (const facet of facets) {
			expect(facet.index.byteEnd).toBeGreaterThan(facet.index.byteStart);
		}

		expect(summarize(facets).some((f) => f.endsWith("codeblock"))).toBe(false);
	});

	it("does not merge a list across a quote boundary", () => {
		const { text, facets } = parseMarkdown("- one\n> - two", []);

		expect(text).toBe("one\ntwo");
		expect(summarize(facets)).toEqual(["0-3:list", "4-7:quote", "4-7:list"]);
	});
});

describe("inline marks and quotes", () => {
	it("keeps an inline mark that spans a quote boundary", () => {
		const { text, facets } = parseMarkdown("**one\n> two**", []);

		expect(text).toBe("one\ntwo");
		expect(summarize(facets)).toEqual(["0-7:bold", "4-7:quote"]);
	});

	it("keeps an inline mark inside a quote", () => {
		const { text, facets } = parseMarkdown("> **bold**", []);

		expect(text).toBe("bold");
		expect(summarize(facets)).toEqual(["0-4:quote", "0-4:bold"]);
	});
});

describe("facetsToSource", () => {
	it("re-emits a marker on every line of a quote", () => {
		const { text, facets } = parseMarkdown("> one\n> two", []);

		expect(facetsToSource(text, facets).source).toBe("> one\n> two");
	});

	it("does not add markers to lines that were never quoted", () => {
		const { text, facets } = parseMarkdown("> one\nplain\n> two", []);

		expect(facetsToSource(text, facets).source).toBe("> one\nplain\n> two");
	});

	it("keeps a trailing empty quoted line", () => {
		const { text, facets } = parseMarkdown("> one\n>", []);

		expect(facetsToSource(text, facets).source).toBe("> one\n> ");
	});

	it("prefixes every line of a fence nested in a quote", () => {
		const { text, facets } = parseMarkdown("> ```\n> code\n> ```", []);

		expect(facetsToSource(text, facets).source).toBe("> ```\n> code\n> ```");
	});

	it("leaves an unquoted fence unprefixed", () => {
		const { text, facets } = parseMarkdown("```\ncode\n```", []);

		expect(facetsToSource(text, facets).source).toBe("```\ncode\n```");
	});

	it("returns instead of hanging on a zero-length codeblock facet", () => {
		const facet: ColibriRichTextFacet = {
			$type: "social.colibri.beta.richtext.facet",
			index: {
				$type: "social.colibri.beta.richtext.facet#byteSlice",
				byteStart: 0,
				byteEnd: 0,
			},
			features: [{ $type: "social.colibri.beta.richtext.facet#codeblock" }],
		};

		expect(facetsToSource("abc", [facet]).source).toBe("abc");
	});
});

describe("block prefixes", () => {
	it("puts a heading marker outside an inline mark starting at the same offset", () => {
		expect(
			facetsToSource("x", [
				buildFacet(0, 1, BOLD),
				buildFacet(0, 1, heading(1)),
			]).source,
		).toBe("# **x**");
	});

	it("ignores feature order within a merged facet", () => {
		expect(
			facetsToSource("x", [buildFacet(0, 1, BOLD, heading(1))]).source,
		).toBe("# **x**");

		expect(
			facetsToSource("x", [buildFacet(0, 1, BOLD, list(false))]).source,
		).toBe("- **x**");
	});

	it("emits one marker per kind when a range carries two of the same", () => {
		expect(
			facetsToSource("x", [
				buildFacet(0, 1, list(false)),
				buildFacet(0, 1, list(true)),
			]).source,
		).toBe("- x");

		expect(
			facetsToSource("x", [
				buildFacet(0, 1, heading(1)),
				buildFacet(0, 1, heading(2)),
			]).source,
		).toBe("# x");
	});

	it("does not spend an ordered number on a discarded marker", () => {
		expect(
			facetsToSource("x\ny", [
				buildFacet(0, 1, list(false)),
				buildFacet(0, 1, list(true)),
				buildFacet(2, 3, list(true)),
			]).source,
		).toBe("- x\n1. y");
	});

	it("drops a prefix colliding with a fence rather than fencing the text twice", () => {
		expect(
			facetsToSource("code", [
				buildFacet(0, 4, list(false)),
				buildFacet(0, 4, CODEBLOCK),
			]).source,
		).toBe("```\ncode\n```");
	});

	it("nests a quote, list, heading and inline mark on one range", () => {
		expect(
			facetsToSource("x", [
				buildFacet(0, 1, QUOTE),
				buildFacet(0, 1, list(false)),
				buildFacet(0, 1, heading(1)),
				buildFacet(0, 1, BOLD),
			]).source,
		).toBe("> - # **x**");
	});
});

describe("round trip", () => {
	const cases = [
		"> one",
		"> one\n> two",
		"> one\nplain\n> two",
		"> one\n\n> two",
		">not a quote",
		"> # title",
		"> intro\n> # title",
		"> - one\n> - two",
		"> -# small",
		"> ```\n> code\n> ```",
		"> one\n>",
		"intro\n> quoted",
		"```\n> not a quote\n```",
		"**one\n> two**",
		"- one\n> - two",
		"> - one\n- two",
		"> one\r\n> two",
		"> one\n>\n> two",
		"> **bold**",
		">>> one\ntwo",
		"one\n> two\nthree\n> four",
		"```js\ncode\n```",
		"# title\n- one\n- two",
		"plain text",
		"> one\n> two\nplain\n> three",
		"> ```js\n> a\n> b\n> ```\nafter",
		"- **Test**",
		"- *i*",
		"- `c`",
		"- [x](https://e.com)",
		"- ||sp||",
		"- ~~gone~~",
		"- a **b**",
		"- # head",
		"- ### deep",
		"- # **x** y",
		"- **a**\nplain\n- **b**",
		"1. **a**\n2. **b**",
		"1. # h",
		"> - `c`",
		"> - # **x**",
		"> 1. **a**\n> 2. **b**",
		"# **x** y",
		"-# **x** y",
		"## `c` tail",
		"# [a](https://x.y) z",
		"- -# small",
		"-# - x",
		"- x\n  -# y",
		"- ```\ncode\n```",
	];

	it.each(cases)("is stable for %j", (source) => {
		const first = parseMarkdown(source, []);

		const second = parseMarkdown(
			facetsToSource(first.text, first.facets).source,
			[],
		);

		expect(second).toEqual(first);
	});

	it.each(cases)("emits no empty facet for %j", (source) => {
		for (const facet of parseMarkdown(source, []).facets) {
			expect(facet.index.byteEnd).toBeGreaterThan(facet.index.byteStart);
		}
	});
});

describe("nested lists", () => {
	const indentsOf = (source: string): Array<number> => {
		return parseMarkdown(source, [])
			.facets.flatMap((facet) => facet.features)
			.filter((feature) => kindOf(feature) === "list")
			.map((feature) =>
				"indent" in feature && feature.indent !== undefined
					? Number(feature.indent)
					: 0,
			);
	};

	const roundTrip = (source: string): string => {
		const parsed = parseMarkdown(source, []);

		return facetsToSource(parsed.text, parsed.facets).source;
	};

	it("tags each item with its nesting depth", () => {
		expect(indentsOf("- a\n  - b\n    - c\n- d")).toEqual([0, 1, 2, 0]);
	});

	it("omits indent on a flat list", () => {
		const features = parseMarkdown("- a\n- b", [])
			.facets.flatMap((facet) => facet.features)
			.filter((feature) => kindOf(feature) === "list");

		for (const feature of features) {
			expect(feature).not.toHaveProperty("indent");
		}
	});

	it("keeps the indent spaces in the stored text", () => {
		expect(parseMarkdown("- a\n  - b\n- c", []).text).toBe("a\n  b\nc");
	});

	it("numbers each depth on its own", () => {
		expect(roundTrip("1. a\n   1. b\n   2. c\n2. d")).toBe(
			"1. a\n   1. b\n   2. c\n2. d",
		);
	});

	it("keeps counting the outer level across a nested bullet", () => {
		expect(roundTrip("1. a\n   - b\n2. c")).toBe("1. a\n   - b\n2. c");
	});

	it("places markers after an astral character", () => {
		expect(roundTrip("- a \u{1f600}\n  - \u{1f600} b")).toBe(
			"- a \u{1f600}\n  - \u{1f600} b",
		);

		expect(roundTrip("\u{1f600} **bold** \u{1f389}")).toBe(
			"\u{1f600} **bold** \u{1f389}",
		);
	});

	it("restarts numbering after a blank line", () => {
		expect(roundTrip("1. a\n2. b\n\n1. c")).toBe("1. a\n2. b\n\n1. c");
	});
});

describe("normalizeWhitespace", () => {
	const normalized = (source: string): string => {
		return normalizeWhitespace(parseMarkdown(source, [])).text;
	};

	it("strips trailing whitespace on every line", () => {
		expect(normalized("a   \nb\t\t\nc")).toBe("a\nb\nc");
	});

	it("keeps a run of blank lines", () => {
		expect(normalized("a\n\n\n\n\nb")).toBe("a\n\n\n\n\nb");
	});

	it("empties whitespace-only lines inside a run", () => {
		expect(normalized("a\n  \n\t\nb")).toBe("a\n\n\nb");
	});

	it("keeps a single blank line", () => {
		expect(normalized("a\n\nb")).toBe("a\n\nb");
	});

	it("drops every blank line under a heading", () => {
		expect(normalized("# H\n\n\nbody")).toBe("H\nbody");
	});

	it("trims the whole message", () => {
		expect(normalized("\n\n  hello  \n\n")).toBe("hello");
	});

	it("leaves blank lines and trailing spaces inside a fence alone", () => {
		const source = "```js\nconst a = 1;\n\n\n\nconst b = 2;   \n```";

		expect(normalized(source)).toBe("const a = 1;\n\n\n\nconst b = 2;   ");
	});

	it("leaves list indentation alone", () => {
		expect(normalized("- a\n  - b\n- c")).toBe("a\n  b\nc");
	});

	it("keeps facets aligned with the text it kept", () => {
		const parsed = parseMarkdown("# H\n\n\n**bold**   ", []);
		const result = normalizeWhitespace(parsed);

		expect(result.text).toBe("H\nbold");
		expect(summarize(result.facets)).toEqual(["0-1:heading", "2-6:bold"]);
	});
});

describe("parseMarkdown link policy", () => {
	const rejectAll = { allowLink: () => false };

	it("keeps the literal markers when a link is rejected", () => {
		const { text, facets } = parseMarkdown(
			"[https://good.example](https://bad.example)",
			[],
			rejectAll,
		);

		expect(text).toBe("[https://good.example](https://bad.example)");
		expect(facets).toEqual([]);
	});

	it("passes the label and the target to the policy", () => {
		const seen: Array<[string, string]> = [];

		parseMarkdown("see [the docs](https://good.example/a)", [], {
			allowLink: (label, uri) => {
				seen.push([label, uri]);

				return true;
			},
		});

		expect(seen).toEqual([["the docs", "https://good.example/a"]]);
	});

	it("leaves other tokens alone when a link is rejected", () => {
		const { text, facets } = parseMarkdown(
			"**b** [a](https://x.example)",
			[],
			rejectAll,
		);

		expect(text).toBe("b [a](https://x.example)");
		expect(facets.flatMap((f) => f.features.map(kindOf))).toEqual(["bold"]);
	});

	it("still emits the link when the policy allows it", () => {
		const { text, facets } = parseMarkdown("[a](https://x.example)", [], {
			allowLink: () => true,
		});

		expect(text).toBe("a");
		expect(facets.flatMap((f) => f.features.map(kindOf))).toEqual(["link"]);
	});
});

describe("bare link source", () => {
	const link = (uri: `${string}:${string}`): Feature => {
		return {
			$type: "social.colibri.beta.richtext.facet#link",
			uri,
		};
	};

	const URI = "https://colibri.social/docs";

	it("writes a link whose text is its url as the bare url", () => {
		const text = `read ${URI} now`;

		expect(
			facetsToSource(text, [buildFacet(5, 5 + URI.length, link(URI))]).source,
		).toBe(text);
	});

	it("writes a bare at uri as plain text", () => {
		const uri = "at://did:plc:abc/app.bsky.feed.post/3k";

		expect(
			facetsToSource(uri, [buildFacet(0, uri.length, link(uri))]).source,
		).toBe(uri);
	});

	it("writes a bare space uri as plain text", () => {
		const uri = "at:space/did:plc:abc/social.colibri.beta.channel.text/general";

		expect(
			facetsToSource(uri, [buildFacet(0, uri.length, link(uri))]).source,
		).toBe(uri);
	});

	it("keeps the markdown when the label differs", () => {
		expect(facetsToSource("docs", [buildFacet(0, 4, link(URI))]).source).toBe(
			`[docs](${URI})`,
		);
	});

	it("keeps the markdown when the url touches other text", () => {
		const text = `a${URI}`;

		expect(
			facetsToSource(text, [buildFacet(1, 1 + URI.length, link(URI))]).source,
		).toBe(`a[${URI}](${URI})`);
	});

	it("keeps the markdown when a trailing full stop would fall off", () => {
		const uri = `${URI}.`;

		expect(
			facetsToSource(uri, [buildFacet(0, uri.length, link(uri))]).source,
		).toBe(`[${uri}](${uri})`);
	});

	it("keeps the markdown for a non-web scheme", () => {
		const uri = "mailto:hi@colibri.social";

		expect(
			facetsToSource(uri, [buildFacet(0, uri.length, link(uri))]).source,
		).toBe(`[${uri}](${uri})`);
	});
});

describe("backslash escapes", () => {
	it.each([
		["\\*hi*", "*hi*"],
		["\\**hi**", "**hi**"],
		["\\_hi_", "_hi_"],
		["\\~~hi~~", "~~hi~~"],
		["\\`hi`", "`hi`"],
		["\\||hi||", "||hi||"],
		["\\# hi", "# hi"],
		["\\- hi", "- hi"],
		["1\\. hi", "1. hi"],
		["\\> hi", "> hi"],
		["\\-# hi", "-# hi"],
		["\\[a](https://b.example)", "[a](https://b.example)"],
	])("turns %s into plain %s", (source, text) => {
		const parsed = parseMarkdown(source, []);

		expect(parsed.text).toBe(text);
		expect(parsed.facets).toEqual([]);
	});

	it("keeps an escaped backslash and formats what follows", () => {
		const parsed = parseMarkdown("\\\\*hi*", []);

		expect(parsed.text).toBe("\\hi");
		expect(summarize(parsed.facets)).toEqual(["1-3:italic"]);
	});

	it("keeps a backslash before a letter", () => {
		expect(parseMarkdown("a\\b", []).text).toBe("a\\b");
	});

	it("keeps backslashes inside inline code", () => {
		const parsed = parseMarkdown("`\\*`", []);

		expect(parsed.text).toBe("\\*");
		expect(summarize(parsed.facets)).toEqual(["0-2:code"]);
	});

	it("keeps backslashes inside a code block", () => {
		expect(parseMarkdown("```\n\\*a*\n```", []).text).toBe("\\*a*");
	});

	it("drops the backslash inside a quote", () => {
		const parsed = parseMarkdown("> \\*hi*", []);

		expect(parsed.text).toBe("*hi*");
		expect(summarize(parsed.facets)).toEqual(["0-4:quote"]);
	});

	it("keeps an escaped pipe inside a spoiler", () => {
		const parsed = parseMarkdown("||a\\||b||", []);

		expect(parsed.text).toBe("a||b");
		expect(summarize(parsed.facets)).toEqual(["0-4:spoiler"]);
	});

	it("drops the backslash before a url and skips the autolink", () => {
		const parsed = parseMarkdown("see \\https://example.com", [], {
			autolink: true,
		});

		expect(parsed.text).toBe("see https://example.com");
		expect(parsed.facets).toEqual([]);
	});
});

describe("literal sequences", () => {
	const SHRUG = "¯\\_(ツ)_/¯";

	it.each([
		SHRUG,
		`${SHRUG} and ${SHRUG}`,
		"¯_(ツ)_/¯",
		"¯_(ツ)_/¯ and ¯_(ツ)_/¯",
	])("keeps %s as typed", (source) => {
		const parsed = parseMarkdown(source, []);

		expect(parsed.text).toBe(source);
		expect(parsed.facets).toEqual([]);
	});

	it.each([
		[`**${SHRUG}**`, "0-13:bold"],
		[`__${SHRUG}__`, "0-13:underline"],
		[`*${SHRUG}*`, "0-13:italic"],
		[`~~${SHRUG}~~`, "0-13:strikethrough"],
		[`||${SHRUG}||`, "0-13:spoiler"],
		[`\`${SHRUG}\``, "0-13:code"],
		[`> ${SHRUG}`, "0-13:quote"],
		[`- ${SHRUG}`, "0-13:list"],
		[`# ${SHRUG}`, "0-13:heading"],
		[`-# ${SHRUG}`, "0-13:subtext"],
	])("formats %s around the sequence", (source, facet) => {
		const parsed = parseMarkdown(source, []);

		expect(parsed.text).toBe(SHRUG);
		expect(summarize(parsed.facets)).toEqual([facet]);
	});

	it("formats text next to the sequence", () => {
		const parsed = parseMarkdown(`hey ${SHRUG} _x_`, []);

		expect(parsed.text).toBe(`hey ${SHRUG} x`);
		expect(summarize(parsed.facets)).toEqual(["18-19:italic"]);
	});

	it.each([
		SHRUG,
		`${SHRUG} and ${SHRUG}`,
		`**${SHRUG}** *x*`,
		`> ${SHRUG}`,
		`||${SHRUG}||`,
	])("round trips %s", (source) => {
		const parsed = parseMarkdown(source, []);

		expect(facetsToSource(parsed.text, parsed.facets).source).toBe(source);
	});
});

describe("autolink option", () => {
	it("links absolute urls", () => {
		const parsed = parseMarkdown("see **https://example.com**", [], {
			autolink: true,
		});

		expect(parsed.text).toBe("see https://example.com");
		expect(summarize(parsed.facets)).toEqual(["4-23:bold", "4-23:link"]);
	});

	it("leaves bare domains alone", () => {
		const parsed = parseMarkdown("mu.social and example.com", [], {
			autolink: true,
		});

		expect(parsed.facets).toEqual([]);
	});

	it("leaves markdown link targets alone", () => {
		const parsed = parseMarkdown("[a](https://example.com)", [], {
			autolink: true,
		});

		expect(summarize(parsed.facets)).toEqual(["0-1:link"]);
	});

	it("links a bare space uri", () => {
		const uri = "at:space/did:plc:abc/social.colibri.beta.channel.text/general";
		const parsed = parseMarkdown(`see ${uri}.`, [], { autolink: true });

		expect(parsed.facets).toEqual([
			buildFacet(4, 4 + uri.length, {
				$type: "social.colibri.beta.richtext.facet#link",
				uri,
			} as Feature),
		]);
	});

	it("leaves a space uri without a valid authority alone", () => {
		const parsed = parseMarkdown("at:space/not_a_did/x", [], {
			autolink: true,
		});

		expect(parsed.facets).toEqual([]);
	});
});

describe("escape round trip", () => {
	it.each([
		"\\*hi*",
		"\\**hi**",
		"\\_hi_",
		"\\~~hi~~",
		"\\`hi`",
		"\\||hi||",
		"\\# hi",
		"\\- hi",
		"\\> hi",
		"\\-# hi",
		"\\[a](https://b.example)",
		"\\\\*hi*",
		"**a\\\\**",
		"see \\https://example.com now",
		"*a* and \\*b*",
		"`\\*` stays",
		"keep \\:smile: as text",
	])("restores %s", (source) => {
		const first = parseMarkdown(source, [], { autolink: true });
		const rebuilt = facetsToSource(first.text, first.facets).source;
		const second = parseMarkdown(rebuilt, [], { autolink: true });

		expect(second).toEqual(first);
	});

	it("does not escape plain text", () => {
		const parsed = parseMarkdown("it's fine - really, 1.5 * 2", []);

		expect(facetsToSource(parsed.text, parsed.facets).source).toBe(
			"it's fine - really, 1.5 * 2",
		);
	});
});

describe("escaped shortcodes", () => {
	it("marks an escaped shortcode as literal", () => {
		const parsed = parseMarkdown("a \\:smile: b", []);

		expect(parsed.text).toBe("a :smile: b");

		expect(parsed.facets).toEqual([
			expect.objectContaining({
				index: expect.objectContaining({ byteStart: 2, byteEnd: 9 }),
				features: [{ $type: LITERAL_SHORTCODE_FEATURE }],
			}),
		]);
	});

	it("leaves other escaped colons unmarked", () => {
		expect(parseMarkdown("a \\: b", []).facets).toEqual([]);
	});
});

describe("embed suppression", () => {
	const URI = "https://colibri.social/docs";

	const link = (uri: `${string}:${string}`): Feature => {
		return {
			$type: "social.colibri.beta.richtext.facet#link",
			uri,
		};
	};

	const suppressed = (source: string) => {
		return parseMarkdown(source, [], { autolink: true }).suppressedEmbeds;
	};

	it("flags a masked link with an angle bracket destination", () => {
		const parsed = parseMarkdown(`[docs](<${URI}>)`, [], { autolink: true });

		expect(parsed.text).toBe("docs");
		expect(parsed.suppressedEmbeds).toEqual([URI]);
	});

	it("allows whitespace before the angle bracket", () => {
		expect(suppressed(`[docs](  <${URI}>)`)).toEqual([URI]);
	});

	it("flags an angle bracket autolink", () => {
		const parsed = parseMarkdown(`see <${URI}> now`, [], { autolink: true });

		expect(parsed.text).toBe(`see ${URI} now`);
		expect(summarize(parsed.facets)).toEqual([`4-${4 + URI.length}:link`]);
		expect(parsed.suppressedEmbeds).toEqual([URI]);
	});

	it("leaves plain masked links and bare urls alone", () => {
		expect(suppressed(`[docs](${URI}) and ${URI}`)).toEqual([]);
	});

	it("ignores an escaped angle bracket", () => {
		expect(suppressed(`\\<${URI}>`)).toEqual([]);
	});

	it("ignores angle brackets inside a code span", () => {
		expect(suppressed(`\`<${URI}>\``)).toEqual([]);
		expect(suppressed(`\`[docs](<${URI}>)\``)).toEqual([]);
	});

	it("lists each url once", () => {
		expect(suppressed(`<${URI}> [docs](<${URI}>)`)).toEqual([URI]);
	});

	it("skips links the policy rejects", () => {
		const parsed = parseMarkdown(`<${URI}>`, [], {
			allowLink: () => false,
		});

		expect(parsed.suppressedEmbeds).toEqual([]);
	});

	it("keeps the list through normalizeWhitespace", () => {
		const parsed = normalizeWhitespace(parseMarkdown(`  <${URI}>  `, []));

		expect(parsed.text).toBe(URI);
		expect(parsed.suppressedEmbeds).toEqual([URI]);
	});

	it("writes a suppressed bare url as an angle bracket autolink", () => {
		const text = `read ${URI} now`;

		expect(
			facetsToSource(text, [buildFacet(5, 5 + URI.length, link(URI))], [URI])
				.source,
		).toBe(`read <${URI}> now`);
	});

	it("writes a suppressed masked link with an angle bracket destination", () => {
		expect(
			facetsToSource("docs", [buildFacet(0, 4, link(URI))], [URI]).source,
		).toBe(`[docs](<${URI}>)`);
	});

	it.each([
		`see <${URI}> now`,
		`[docs](<${URI}>) and ${URI}`,
		`<${URI}>.`,
		`**[docs](<${URI}>)**`,
	])("round trips %s", (source) => {
		const first = parseMarkdown(source, [], { autolink: true });

		const rebuilt = facetsToSource(
			first.text,
			first.facets,
			first.suppressedEmbeds,
		).source;

		expect(parseMarkdown(rebuilt, [], { autolink: true })).toEqual(first);
	});
});
