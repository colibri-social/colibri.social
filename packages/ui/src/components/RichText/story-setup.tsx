import { fn } from "storybook/test";
import { Popover, PopoverContent, PopoverTrigger } from "../Popover/Popover";
import {
	type RichTextChannel,
	RichTextProvider,
	type RichTextResolvers,
	type TextWithFacets,
} from "./context";
import { RichTextRenderer } from "./RichText";

const MEMBERS: Record<string, { did: string; name: string }> = {
	"did:plc:lou": { did: "did:plc:lou", name: "Lou" },
};

const ROLES: Record<string, { rkey: string; name: string; color?: string }> = {
	mods: { rkey: "mods", name: "Mods", color: "#3fbf7f" },
	plain: { rkey: "plain", name: "Plain" },
};

const CHANNELS: Record<string, RichTextChannel> = {
	general: { state: "ready", name: "general", href: "/c/general" },
	rules: {
		state: "ready",
		name: "rules",
		category: "Info",
		href: "/c/rules",
	},
	foreign: {
		state: "ready",
		name: "showcase",
		space: { name: "Hummingbird Club" },
		href: "/c/showcase",
	},
	secret: { state: "locked" },
	pending: { state: "loading" },
};

const CLUB_ICON = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="#7c5cff"/><circle cx="12" cy="12" r="6" fill="#ffd166"/></svg>',
)}`;

const OTHER_SPACE_CHANNELS: Record<string, RichTextChannel> = {
	"did:plc:club/showcase": {
		state: "ready",
		name: "showcase",
		space: { name: "Hummingbird Club", iconSrc: CLUB_ICON },
	},
	"did:plc:garden/general": {
		state: "ready",
		name: "general",
		space: { name: "Night Garden" },
	},
	"did:plc:club/staff": { state: "locked" },
	"did:plc:club/pending": { state: "loading" },
};

const THREADS: Record<string, string> = {
	"spring-tuning": "Spring tuning",
};

const PACKS: Record<string, { name?: string }> = {
	owls: { name: "Night owls" },
	plain: { name: "Plain pack" },
	loading: {},
};

export const onLinkOpen = fn((_href: string, event: MouseEvent) =>
	event.preventDefault(),
).mockName("onLinkOpen");

export const onNavigate = fn((_href: string, event: MouseEvent) =>
	event.preventDefault(),
).mockName("onNavigate");

export const onChannelOpen = fn((_channel: string, event: MouseEvent) =>
	event.preventDefault(),
).mockName("onChannelOpen");

export const onLockedChannel = fn().mockName("onLockedChannel");
export const onExternalLink = fn().mockName("onExternalLink");
export const onLinkConfirm = fn().mockName("onLinkConfirm");

export const resolvers: RichTextResolvers = {
	member: (did) => MEMBERS[did],
	wrapMention: (member, chip) => (
		<Popover>
			<PopoverTrigger
				as="span"
				class="cursor-pointer"
				aria-label={`Open ${member.name}'s profile`}
			>
				{chip}
			</PopoverTrigger>
			<PopoverContent class="p-3" aria-label={`${member.name}'s profile`}>
				<span class="text-sm">{member.name}</span>
			</PopoverContent>
		</Popover>
	),
	role: (rkey) => ROLES[rkey],
	channel: (channel) => CHANNELS[channel],
	channelIn: (space, channel) => OTHER_SPACE_CHANNELS[`${space}/${channel}`],
	onChannelOpen,
	onLockedChannel,
	linkTarget: (uri) => {
		const other = uri.match(
			/^https:\/\/colibri\.social\/s\/([\w:]+)\/c\/(\w+)(?:\/t\/([\w-]+))?(?:\/m\/(\w+))?$/,
		);

		if (other) {
			const [, space, channel, thread, rkey] = other;

			if (rkey) {
				return {
					kind: "message",
					space,
					foreign: true,
					channel,
					rkey,
					href: uri,
					...(thread ? { thread } : {}),
				};
			}

			return thread
				? { kind: "thread", space, channel, thread, href: uri }
				: { kind: "channel", space, channel };
		}

		const message = uri.match(
			/^https:\/\/colibri\.social\/c\/(\w+)(?:\/t\/([\w-]+))?\/m\/(\w+)$/,
		);

		if (message) {
			const [, channel, thread, rkey] = message;

			return {
				kind: "message",
				space: "did:plc:space",
				channel,
				rkey,
				href: uri,
				...(thread ? { thread } : {}),
			};
		}

		const pack = uri.match(/^https:\/\/colibri\.social\/emoji\/(\w+)$/);

		if (pack) {
			return {
				kind: "pack",
				did: "did:plc:lou",
				rkey: pack[1],
				href: `/app/emoji/did:plc:lou/${pack[1]}`,
				...PACKS[pack[1]],
			};
		}

		if (uri.startsWith("at://")) {
			return { kind: "external", href: `https://pdsls.dev/${uri}` };
		}

		const invite = uri.match(/^https:\/\/colibri\.social\/invite\/(\w+)$/);

		if (invite) return { kind: "internal", href: `/app/invite/${invite[1]}` };

		const thread = uri.match(
			/^https:\/\/colibri\.social\/c\/(\w+)\/t\/([\w-]+)$/,
		);

		if (thread) {
			return { kind: "thread", channel: thread[1], thread: thread[2] };
		}

		const channel = uri.match(/^https:\/\/colibri\.social\/c\/(\w+)$/);

		if (channel) return { kind: "channel", channel: channel[1] };

		return undefined;
	},
	threadName: (_channel, thread) => THREADS[thread],
	rewriteUrl: (uri) =>
		uri.replace("https://bsky.app/", "https://witchsky.app/"),
	onLinkOpen,
	onNavigate,
	bridgePlatformName: (platform) => (platform === "chat" ? "Chat" : platform),
	highlight: (_lang, code) =>
		code
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(
				/\b(const|return)\b/g,
				'<span style="color:var(--primary-highlight)">$1</span>',
			),
};

export const Frame = (props: {
	value: TextWithFacets;
	platform?: "mobile" | "desktop";
}) => {
	return (
		<RichTextProvider value={{ ...resolvers, platform: props.platform }}>
			<div class="min-h-dvh bg-background p-4 text-base leading-message text-foreground">
				<RichTextRenderer value={props.value} />
			</div>
		</RichTextProvider>
	);
};
