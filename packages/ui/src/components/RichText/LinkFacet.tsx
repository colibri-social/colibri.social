import { GamepadIcon } from "@solar-icons/solid/bold/gamepad";
import { SmileCircleIcon } from "@solar-icons/solid/bold/smile-circle";
import { createMemo, type JSX, Match, Switch } from "solid-js";
import {
	isDisguisedLink,
	isSafeLinkUri,
	literalMarkdownLink,
} from "../../utils/rich-text/link-safety";
import { Tooltip, TooltipContent, TooltipTrigger } from "../Tooltip/Tooltip";
import { ChannelChip } from "./ChannelChip";
import type { RichTextLinkTarget, RichTextResolvers } from "./context";
import {
	CHANNEL_CLASS,
	CHIP_GLYPH_CLASS,
	LINK_CLASS,
	PACK_CHIP_FALLBACK_LABEL,
	WEBTILE_CHIP_FALLBACK_LABEL,
} from "./facet-classes";
import { RecordChip } from "./RecordChip";

type PackLinkTarget = Extract<RichTextLinkTarget, { kind: "pack" }>;
type WebtileLinkTarget = Extract<RichTextLinkTarget, { kind: "webtile" }>;

const PackChip = (props: {
	target: PackLinkTarget;
	ctx: RichTextResolvers;
}) => {
	return (
		<a
			data-facet-type="pack"
			data-chip=""
			data-pack={`${props.target.did}/${props.target.rkey}`}
			data-loading={props.target.name ? undefined : ""}
			href={props.target.href}
			draggable={false}
			class={CHANNEL_CLASS}
			onClick={(event) => props.ctx.onNavigate?.(props.target.href, event)}
		>
			<SmileCircleIcon size="1em" class={CHIP_GLYPH_CLASS} aria-hidden="true" />
			{props.target.name || PACK_CHIP_FALLBACK_LABEL}
		</a>
	);
};

const WebtileChip = (props: {
	target: WebtileLinkTarget;
	label: string;
	ctx: RichTextResolvers;
}) => {
	const open = (event: MouseEvent) => {
		const confirm = props.ctx.onExternalLink;

		if (!confirm) return;

		event.preventDefault();
		confirm(props.target.href, { label: props.label, disguised: false });
	};

	return (
		<a
			data-facet-type="webtile"
			data-chip=""
			data-uri={props.target.uri}
			data-loading={props.target.name ? undefined : ""}
			href={props.target.href}
			target="_blank"
			rel="noreferrer noopener"
			draggable={false}
			class={CHANNEL_CLASS}
			onClick={open}
		>
			<GamepadIcon size="1em" class={CHIP_GLYPH_CLASS} aria-hidden="true" />
			{props.target.name || WEBTILE_CHIP_FALLBACK_LABEL}
		</a>
	);
};

export const LinkFacet = (props: {
	uri: string;
	label: string;
	ctx: RichTextResolvers;
	children: JSX.Element;
}) => {
	const disguised = () => {
		return isDisguisedLink(props.label, props.uri);
	};

	const safe = () => {
		return (
			isSafeLinkUri(props.uri) && (!disguised() || !!props.ctx.onExternalLink)
		);
	};

	const target = createMemo(() =>
		safe() && !disguised() ? props.ctx.linkTarget?.(props.uri) : undefined,
	);

	const href = () => {
		const value = target();

		if (value?.kind === "external") return value.href;

		return props.ctx.rewriteUrl?.(props.uri) ?? props.uri;
	};

	const label = () => {
		const value = target();

		return value?.kind === "external" ? props.uri : href();
	};

	const bare = () => {
		return props.label.trim() === props.uri;
	};

	const open = (event: MouseEvent) => {
		const confirm = props.ctx.onExternalLink;

		if (confirm) {
			event.preventDefault();
			confirm(href(), { label: props.label, disguised: disguised() });

			return;
		}

		props.ctx.onLinkOpen?.(href(), event);
	};

	return (
		<Switch
			fallback={
				<Tooltip disabled={bare()}>
					<TooltipTrigger
						as="a"
						data-facet-type="link"
						data-uri={props.uri}
						href={href()}
						target="_blank"
						rel="noreferrer noopener"
						draggable={false}
						data-disguised={disguised() || undefined}
						class={LINK_CLASS}
						onClick={open}
					>
						{bare() ? label() : props.children}
					</TooltipTrigger>
					<TooltipContent class="break-all">{href()}</TooltipContent>
				</Tooltip>
			}
		>
			<Match when={!safe()}>
				<span data-facet-type="unsafe-link">
					{literalMarkdownLink(props.label, props.uri)}
				</span>
			</Match>
			<Match
				when={(() => {
					const value = target();

					return value?.kind === "channel" ? value : undefined;
				})()}
			>
				{(channel) => (
					<ChannelChip
						channel={channel().channel}
						text={props.label}
						ctx={props.ctx}
						space={channel().space}
						href={channel().href}
						uri={channel().uri}
					/>
				)}
			</Match>
			<Match
				when={(() => {
					const value = target();

					return value?.kind === "thread" ? value : undefined;
				})()}
			>
				{(thread) => (
					<ChannelChip
						channel={thread().channel}
						text={props.label}
						ctx={props.ctx}
						space={thread().space}
						thread={{
							thread: thread().thread,
							href: thread().href ?? props.uri,
						}}
						uri={thread().uri}
					/>
				)}
			</Match>
			<Match
				when={(() => {
					const value = target();

					return value?.kind === "message" ? value : undefined;
				})()}
			>
				{(message) => (
					<ChannelChip
						channel={message().channel}
						text={props.label}
						ctx={props.ctx}
						space={message().foreign ? message().space : undefined}
						thread={(() => {
							const thread = message().thread;

							return thread ? { thread, href: message().href } : undefined;
						})()}
						message={{ rkey: message().rkey, href: message().href }}
						uri={message().uri}
					/>
				)}
			</Match>
			<Match
				when={(() => {
					const value = target();

					return value?.kind === "pack" ? value : undefined;
				})()}
			>
				{(pack) => (
					<RecordChip uri={pack().uri} ctx={props.ctx}>
						<PackChip target={pack()} ctx={props.ctx} />
					</RecordChip>
				)}
			</Match>
			<Match
				when={(() => {
					const value = target();

					return value?.kind === "webtile" ? value : undefined;
				})()}
			>
				{(tile) => (
					<RecordChip uri={tile().uri} ctx={props.ctx}>
						<WebtileChip target={tile()} label={props.label} ctx={props.ctx} />
					</RecordChip>
				)}
			</Match>
			<Match
				when={(() => {
					const value = target();

					return value?.kind === "internal" ? value : undefined;
				})()}
			>
				{(internal) => (
					<a
						data-facet-type="link"
						data-uri={props.uri}
						href={internal().href}
						draggable={false}
						class={LINK_CLASS}
						onClick={(event) => props.ctx.onNavigate?.(internal().href, event)}
					>
						{props.children}
					</a>
				)}
			</Match>
		</Switch>
	);
};
