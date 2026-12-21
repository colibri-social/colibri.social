import { AltArrowRightIcon } from "@solar-icons/solid/bold/alt-arrow-right";
import { ChatRoundLineIcon } from "@solar-icons/solid/bold/chat-round-line";
import { LockKeyholeMinimalisticIcon } from "@solar-icons/solid/bold/lock-keyhole-minimalistic";
import { createMemo, Match, Show, Switch } from "solid-js";
import { ThreadIcon } from "../../icons/custom";
import { cx } from "../../utils/cx";
import { AnimatedImage } from "../AnimatedImage/AnimatedImage";
import { Tooltip, TooltipContent, TooltipTrigger } from "../Tooltip/Tooltip";
import type { RichTextResolvers } from "./context";
import {
	CHANNEL_CLASS,
	CHIP_CLASS,
	CHIP_GLYPH_CLASS,
	CHIP_SPACE_ICON_CLASS,
	LOCKED_CLASS,
	MESSAGE_CHIP_LABEL,
} from "./facet-classes";
import { RecordChip } from "./RecordChip";

const spaceInitials = (name: string) => {
	return name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((word) => Array.from(word)[0] ?? "")
		.join("")
		.toUpperCase();
};

export const ChannelChip = (props: {
	channel: string;
	text: string;
	ctx: RichTextResolvers;
	space?: string;
	href?: string;
	thread?: { thread: string; href: string };
	message?: { rkey: string; href: string };
	uri?: string;
}) => {
	const resolved = createMemo(() =>
		props.space
			? props.ctx.channelIn?.(props.space, props.channel)
			: props.ctx.channel?.(props.channel),
	);

	const facetType = () => {
		if (props.message) return "message";

		return props.thread ? "thread" : "channel";
	};

	const targetHref = () => {
		return props.message?.href ?? props.thread?.href ?? props.href;
	};

	const threadName = () => {
		const target = props.thread;

		if (!target) return undefined;

		return (
			props.ctx.threadName?.(props.channel, target.thread, props.space) ??
			"Thread"
		);
	};

	const locked = () => {
		return (
			<button
				type="button"
				data-facet-type={facetType()}
				data-chip=""
				data-locked=""
				data-channel={props.channel}
				data-thread={props.thread?.thread}
				data-message={props.message?.rkey}
				data-space={props.space}
				class={cx(
					LOCKED_CLASS,
					"inline border-0 font-[inherit] text-[length:inherit] leading-[1.3125]",
				)}
				onClick={() => props.ctx.onLockedChannel?.(props.channel)}
			>
				<LockKeyholeMinimalisticIcon
					size="1em"
					class={CHIP_GLYPH_CLASS}
					aria-hidden="true"
				/>
				No access
			</button>
		);
	};

	return (
		<Switch fallback={locked()}>
			<Match when={resolved()?.state === "loading"}>
				<span
					data-facet-type={facetType()}
					data-chip=""
					data-loading=""
					data-channel={props.channel}
					data-thread={props.thread?.thread}
					data-message={props.message?.rkey}
					data-space={props.space}
					class={cx(CHIP_CLASS, "text-muted-foreground")}
				>
					{props.text}
				</span>
			</Match>
			<Match
				when={(() => {
					const value = resolved();

					return value?.state === "ready" ? value : undefined;
				})()}
			>
				{(ready) => (
					<RecordChip
						uri={
							props.uri ??
							(props.thread || props.message ? undefined : ready().uri)
						}
						ctx={props.ctx}
					>
						<Tooltip disabled={!ready().space?.name}>
							<TooltipTrigger
								as="a"
								data-facet-type={facetType()}
								data-chip=""
								data-channel={props.channel}
								data-thread={props.thread?.thread}
								data-message={props.message?.rkey}
								data-space={props.space}
								href={targetHref() ?? ready().href ?? "#"}
								class={CHANNEL_CLASS}
								onClick={(event) => {
									const href = targetHref();

									if (href) {
										props.ctx.onNavigate?.(href, event);

										return;
									}

									if (!ready().href) event.preventDefault();
									if (props.space) return;

									props.ctx.onChannelOpen?.(props.channel, event);
								}}
							>
								<Show when={ready().space}>
									{(space) => (
										<>
											<Show
												when={space().iconSrc}
												fallback={
													<span
														aria-hidden="true"
														class={cx(
															CHIP_SPACE_ICON_CLASS,
															"bg-secondary text-center leading-[1em]",
														)}
													>
														<span class="align-middle text-[0.55em] font-semibold">
															{spaceInitials(space().name)}
														</span>
													</span>
												}
											>
												{(src) => (
													<AnimatedImage
														src={src()}
														alt=""
														class={cx(CHIP_SPACE_ICON_CLASS, "object-cover")}
													/>
												)}
											</Show>
											<AltArrowRightIcon
												size="1em"
												class={CHIP_GLYPH_CLASS}
												aria-hidden="true"
											/>
										</>
									)}
								</Show>
								<Show when={ready().category}>
									{(category) => (
										<>
											{category()}
											<AltArrowRightIcon
												size="1em"
												class={CHIP_GLYPH_CLASS}
												aria-hidden="true"
											/>
										</>
									)}
								</Show>
								{`#${ready().name}`}
								<Show when={threadName()}>
									{(name) => (
										<>
											<AltArrowRightIcon
												size="1em"
												class={CHIP_GLYPH_CLASS}
												aria-hidden="true"
											/>
											<ThreadIcon class={CHIP_GLYPH_CLASS} aria-hidden="true" />
											{name()}
										</>
									)}
								</Show>
								<Show when={props.message}>
									<AltArrowRightIcon
										size="1em"
										class={CHIP_GLYPH_CLASS}
										aria-hidden="true"
									/>
									<ChatRoundLineIcon
										size="1em"
										class={CHIP_GLYPH_CLASS}
										aria-hidden="true"
									/>
									<span class="sr-only">{MESSAGE_CHIP_LABEL}</span>
								</Show>
							</TooltipTrigger>
							<TooltipContent>{ready().space?.name}</TooltipContent>
						</Tooltip>
					</RecordChip>
				)}
			</Match>
		</Switch>
	);
};
