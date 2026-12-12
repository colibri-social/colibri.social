import {
	LinkWarning,
	linkWarningHost,
	type RichTextExternalLink,
} from "@colibri-social/ui";
import { createRoot, createSignal } from "solid-js";
import { isNativeShell } from "../../../auth/native";
import { blueskyClientOf } from "../../../data/bluesky-client";
import type { PreferenceStore } from "../../../data/preferences/store";
import { useData } from "../../../data/store";
import { openAppLink } from "../../../native/deep-links";
import { openExternalUrl } from "../../../native/open-external";
import { usePlatform } from "../../../screen/platform";

const DEFAULT_TRUSTED = ["colibri.social", "spaces.colibri.social", "bsky.app"];

const trustedHosts = createRoot(() => {
	const [hosts, setHosts] = createSignal<ReadonlySet<string>>(
		new Set([
			...DEFAULT_TRUSTED,
			...(typeof location === "undefined" ? [] : [location.hostname]),
		]),
	);

	return {
		has: (host: string) => hosts().has(host.toLowerCase()),
		add: (host: string) =>
			setHosts((current) => new Set([...current, host.toLowerCase()])),
	};
});

const isTrustedHost = (host: string) => {
	return trustedHosts.has(host);
};

const trustHost = (host: string) => {
	return trustedHosts.add(host);
};

export const trustsHost = (
	host: string,
	preferences: Pick<PreferenceStore, "client">,
) => {
	return (
		isTrustedHost(host) ||
		host.toLowerCase() === blueskyClientOf(preferences).base
	);
};

export const createLinkOpener = () => {
	const platform = usePlatform();
	const data = useData();

	const [pending, setPending] = createSignal<{
		url: string;
		disguised: boolean;
		fromTile: boolean;
	}>();

	const [open, setOpen] = createSignal(false);

	const onExternalLink = (url: string, link: RichTextExternalLink) => {
		const fromTile = link.fromTile ?? false;

		const alwaysAsk = link.disguised || fromTile;

		if (!alwaysAsk && openAppLink(url)) return;

		const host = linkWarningHost(url);

		if (!host) return;

		const warn = data.preferences.client().warnOnExternalLinks;

		if (!alwaysAsk && (!warn || trustsHost(host, data.preferences))) {
			openExternalUrl(url);

			return;
		}

		setPending({ url, disguised: link.disguised, fromTile });
		setOpen(true);
	};

	const LinkWarningOutlet = () => {
		return (
			<LinkWarning
				open={open()}
				onOpenChange={setOpen}
				url={pending()?.url ?? ""}
				disguised={pending()?.disguised}
				fromTile={pending()?.fromTile}
				platform={platform()}
				openAsAnchor={!isNativeShell()}
				onConfirm={({ trustHost: trust, opened }) => {
					const current = pending();

					if (!current) return;
					if (trust) trustHost(linkWarningHost(current.url));
					if (!opened) openExternalUrl(current.url);
				}}
			/>
		);
	};

	return { onExternalLink, LinkWarningOutlet };
};
