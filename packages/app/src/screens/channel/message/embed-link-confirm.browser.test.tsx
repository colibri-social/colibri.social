import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import "../../../app.css";
import type { LinkEmbed } from "@colibri-social/sdk";
import type { RichTextExternalLink } from "@colibri-social/ui";
import { MessageAttachments } from "./MessageAttachments";

const split = { media: [], audio: [], files: [] };

let stop: (() => void) | undefined;
let host: HTMLDivElement | undefined;

afterEach(() => {
	stop?.();
	host?.remove();
});

it("asks before opening a link inside a social post embed", () => {
	const opened: string[] = [];

	const onExternalLink = (href: string, _link: RichTextExternalLink) => {
		opened.push(href);
	};

	const embed = {
		uri: "https://x.com/a/status/1",
		siteName: "X",
		author: { name: "A", handle: "a", url: "https://x.com/a" },
		post: {
			body: [{ kind: "paragraph", spans: [{ text: "Hi" }] }],
		},
	} as unknown as LinkEmbed;

	host = document.createElement("div");
	document.body.append(host);

	stop = render(
		() => (
			<MessageAttachments
				split={split}
				embeds={[embed]}
				onExternalLink={onExternalLink}
			/>
		),
		host,
	);

	expect(host.querySelector("[data-social-embed]")).not.toBeNull();

	const anchor = host.querySelector<HTMLAnchorElement>(
		"[data-social-embed] a[href]",
	);

	expect(anchor).not.toBeNull();

	const click = new MouseEvent("click", {
		bubbles: true,
		cancelable: true,
		button: 0,
	});

	anchor?.dispatchEvent(click);

	expect(click.defaultPrevented).toBe(true);
	expect(opened).toEqual([anchor?.href]);
});
