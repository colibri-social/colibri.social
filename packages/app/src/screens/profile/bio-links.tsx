import type { JSX } from "solid-js";
import {
	blueskyClientOf,
	buildBskyProfileUrl,
} from "../../data/bluesky-client";
import { useData } from "../../data/store";
import { createLinkOpener } from "../channel/message/link-opener";
import { bioSegments } from "./bio-segments";

export type BioLinkOptions = {
	profileHref: (handle: string) => string;
	onLink: (href: string, label: string) => void;
};

const plainClick = (event: MouseEvent) => {
	return (
		event.button === 0 &&
		!event.metaKey &&
		!event.ctrlKey &&
		!event.shiftKey &&
		!event.altKey
	);
};

export const linkifyBio = (
	text: string,
	options: BioLinkOptions,
): JSX.Element => {
	const anchor = (href: string, label: string) => {
		return (
			<a
				href={href}
				target="_blank"
				rel="noreferrer"
				data-bio-link=""
				onClick={(event) => {
					if (!plainClick(event)) return;

					event.preventDefault();
					options.onLink(href, label);
				}}
			>
				{label}
			</a>
		);
	};

	return (
		<span class="leading-prose whitespace-pre-line">
			{bioSegments(text).map((segment) => {
				if (segment.kind === "link") return anchor(segment.href, segment.text);

				if (segment.kind === "mention") {
					return anchor(options.profileHref(segment.handle), segment.text);
				}

				return segment.text;
			})}
		</span>
	);
};

export const createBioRenderer = () => {
	const links = createLinkOpener();
	const data = useData();

	const render = (text: string | undefined) => {
		const trimmed = text?.trim();

		if (!trimmed) return undefined;

		return linkifyBio(trimmed, {
			profileHref: (handle) =>
				buildBskyProfileUrl(blueskyClientOf(data.preferences), handle),
			onLink: (href, label) =>
				links.onExternalLink(href, { label, disguised: false }),
		});
	};

	const openLink = (href: string, label: string) => {
		return links.onExternalLink(href, { label, disguised: false });
	};

	return { render, openLink, LinkWarningOutlet: links.LinkWarningOutlet };
};
