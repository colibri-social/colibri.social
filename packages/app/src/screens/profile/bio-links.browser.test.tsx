import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { linkifyBio } from "./bio-links";
import { bioSegments } from "./bio-segments";

let dispose: (() => void) | undefined;

afterEach(() => {
	dispose?.();
	dispose = undefined;
	document.body.replaceChildren();
});

describe("bio links", () => {
	it("splits links and mentions out of the text", () => {
		expect(
			bioSegments("Birds at example.com/birds, ping @ana.bsky.social\nhi"),
		).toEqual([
			{ kind: "text", text: "Birds at " },
			{
				kind: "link",
				text: "example.com/birds",
				href: "https://example.com/birds",
			},
			{ kind: "text", text: ", ping " },
			{ kind: "mention", text: "@ana.bsky.social", handle: "ana.bsky.social" },
			{ kind: "text", text: "\nhi" },
		]);

		expect(bioSegments("mail me at a@b")).toEqual([
			{ kind: "text", text: "mail me at a@b" },
		]);
	});

	it("keeps sentence punctuation and emails out of links", () => {
		const links = (text: string) => {
			return bioSegments(text)
				.filter((segment) => segment.kind === "link")
				.map((segment) => segment.text);
		};

		expect(links("Visit lou.gg.")).toEqual(["lou.gg"]);

		expect(links("Sites: lou.gg, colibri.social!")).toEqual([
			"lou.gg",
			"colibri.social",
		]);

		expect(links("(see https://lou.gg/a)")).toEqual(["https://lou.gg/a"]);

		expect(links("wiki en.wikipedia.org/wiki/Bird_(disambiguation)")).toEqual([
			"en.wikipedia.org/wiki/Bird_(disambiguation)",
		]);

		expect(links("mail hi@lou.gg")).toEqual([]);
	});

	it.each([
		"node.js",
		"v1.beta",
		"notes.txt",
		"e.g. this",
		"@ana",
		"@ana.notatld",
		"@-ana.com",
		"@1.in-addr.arpa",
		"@user@mastodon.social",
		"did:web:lou.gg",
		"at://lou.gg/x",
		"at:space/lou.gg/x",
		"ftp://lou.gg",
		"mailto:hi@lou.gg",
		"https://good.com@evil.com",
		"https://",
		"loved it.So much",
		"lou.gg_x",
	])("keeps %s as plain text", (text) => {
		expect(bioSegments(text)).toEqual([{ kind: "text", text }]);
	});

	it.each([
		["(lou.gg)", "lou.gg"],
		['"lou.gg"', "lou.gg"],
		["•lou.gg", "lou.gg"],
		["🐦lou.gg", "lou.gg"],
		["Website:lou.gg", "lou.gg"],
		["lou.gg's", "lou.gg"],
		["lou.gg/a’s", "lou.gg/a"],
		["lou.gg。", "lou.gg"],
		["lou.gg/a。", "lou.gg/a"],
		["[lou.gg/a]", "lou.gg/a"],
		["lou.gg:8080/a?b=c#d", "lou.gg:8080/a?b=c#d"],
		["lou.gg/a,b!c?d", "lou.gg/a,b!c?d"],
		["lou.gg/a，b", "lou.gg/a"],
		["medium.com/@ana", "medium.com/@ana"],
		["пример.рф", "пример.рф"],
		["main.rs", "main.rs"],
		["EXAMPLE.COM", "EXAMPLE.COM"],
		["Lou.gg", "Lou.gg"],
	])("links the domain in %s", (text, link) => {
		const segments = bioSegments(text);

		expect(segments.filter((segment) => segment.kind !== "text")).toEqual([
			{ kind: "link", text: link, href: `https://${link}` },
		]);

		expect(segments.map((segment) => segment.text).join("")).toBe(text);
	});

	it.each([
		"@ana.bsky.social.",
		"(@ana.bsky.social)",
		"🐦@ana.bsky.social's",
		"bsky:@ana.bsky.social, hi",
	])("finds the handle in %s", (text) => {
		const segments = bioSegments(text);

		expect(segments.filter((segment) => segment.kind !== "text")).toEqual([
			{ kind: "mention", text: "@ana.bsky.social", handle: "ana.bsky.social" },
		]);

		expect(segments.map((segment) => segment.text).join("")).toBe(text);
	});

	it("routes plain clicks through the link handler", () => {
		const onLink = vi.fn();
		const host = document.createElement("div");

		document.body.append(host);

		dispose = render(
			() =>
				linkifyBio("See https://lou.gg and @ana.bsky.social", {
					profileHref: (handle) => `https://bsky.app/profile/${handle}`,
					onLink,
				}),
			host,
		);

		const links = Array.from(host.querySelectorAll("a"));

		expect(links.map((link) => link.getAttribute("href"))).toEqual([
			"https://lou.gg",
			"https://bsky.app/profile/ana.bsky.social",
		]);

		const click = new MouseEvent("click", { bubbles: true, cancelable: true });

		links[0]?.dispatchEvent(click);
		expect(click.defaultPrevented).toBe(true);
		expect(onLink).toHaveBeenCalledWith("https://lou.gg", "https://lou.gg");

		links[1]?.dispatchEvent(
			new MouseEvent("click", { bubbles: true, cancelable: true }),
		);

		expect(onLink).toHaveBeenLastCalledWith(
			"https://bsky.app/profile/ana.bsky.social",
			"@ana.bsky.social",
		);

		const modified = new MouseEvent("click", {
			bubbles: true,
			cancelable: true,
			metaKey: true,
		});

		const anchor = links[0];

		anchor?.addEventListener("click", (event) => event.preventDefault(), {
			once: true,
		});

		anchor?.dispatchEvent(modified);
		expect(onLink).toHaveBeenCalledTimes(2);
	});
});
