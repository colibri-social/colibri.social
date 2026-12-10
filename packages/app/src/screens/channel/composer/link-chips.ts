import type { ChannelChip, LinkMatch } from "@colibri-social/ui";
import { getWebtile } from "../../../data/webtiles";
import { routeFromLink } from "../../../native/deep-links";
import { type LinkTargetContext, linkTargetFor } from "../message/link-targets";

type ForeignChannel = {
	name?: string;
	spaceName?: string;
	spaceIconSrc?: string;
};

export type ComposerLinkContext = LinkTargetContext & {
	channelName: (channel: string) => string | undefined;
	foreignChannel: (
		space: string,
		channel: string,
	) => ForeignChannel | undefined;
	threadName: (channel: string, thread: string) => string | undefined;
};

const MESSAGE_LABEL = "Message";
const THREAD_LABEL = "Thread";
const PACK_LABEL = "Emoji pack";
const WEBTILE_LABEL = "Webtile";

const webtileChip = async (uri: string): Promise<ChannelChip> => {
	const tile = await getWebtile(uri).tile.catch(() => false as const);
	const name = tile ? tile.manifest.name?.trim() : undefined;

	return { label: name || WEBTILE_LABEL };
};

type ResolvedChannel = { chip: ChannelChip; name?: string };

const resolveChannel = (
	context: ComposerLinkContext,
	channel: string,
	space: string | undefined,
): ResolvedChannel => {
	if (!space || space === context.space) {
		const name = context.channelName(channel);

		return { chip: { label: name ?? channel }, name };
	}

	const foreign = context.foreignChannel(space, channel);
	const chip: ChannelChip = { label: foreign?.name ?? channel };

	if (foreign?.spaceName) chip.spaceName = foreign.spaceName;
	if (foreign?.spaceIconSrc) chip.spaceAvatarSrc = foreign.spaceIconSrc;

	return { chip, name: foreign?.name };
};

const localChannelOf = (uri: string, context: ComposerLinkContext) => {
	const layer = routeFromLink(uri)?.layers.findLast(
		(entry) => entry.kind === "chat" || entry.kind === "thread",
	);

	if (layer?.kind !== "chat" || layer.message) return undefined;

	return layer.space === context.space ? layer.channel : undefined;
};

export const composerLinkMatch = (
	uri: string,
	context: ComposerLinkContext,
): LinkMatch | null => {
	const local = localChannelOf(uri, context);

	if (local) {
		const name = context.channelName(local);

		return name
			? { kind: "channel", uri, channelId: local, chip: { label: name } }
			: { kind: "channel", uri, channelId: local };
	}

	const target = linkTargetFor(uri, context);

	if (!target) return null;

	switch (target.kind) {
		case "channel": {
			const { chip, name } = resolveChannel(
				context,
				target.channel,
				target.space,
			);

			if (!target.space) {
				return name
					? { kind: "channel", uri, channelId: target.channel, chip }
					: { kind: "channel", uri, channelId: target.channel };
			}

			return { kind: "channel", uri, chip };
		}
		case "thread": {
			const parent = resolveChannel(context, target.channel, target.space);
			const foreign = !!target.space && target.space !== context.space;

			const name = foreign
				? undefined
				: context.threadName(target.channel, target.thread);

			return {
				kind: "thread",
				uri,
				chip: {
					...parent.chip,
					label: name ?? THREAD_LABEL,
					category: parent.name,
				},
			};
		}
		case "message": {
			const space = target.foreign ? target.space : undefined;
			const parent = resolveChannel(context, target.channel, space);

			return {
				kind: "message",
				uri,
				chip: {
					...parent.chip,
					label: MESSAGE_LABEL,
					category: `#${parent.chip.label}`,
				},
			};
		}
		case "pack":
			return {
				kind: "pack",
				uri,
				chip: { label: target.name ?? PACK_LABEL },
			};
		case "webtile":
			return target.name
				? { kind: "webtile", uri, chip: { label: target.name } }
				: { kind: "webtile", uri, resolve: () => webtileChip(target.uri) };
		default:
			return null;
	}
};
