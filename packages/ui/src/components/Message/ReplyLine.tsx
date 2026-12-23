import { For, Show } from "solid-js";
import { cx } from "../../utils/cx";
import { nameColorClass, nameColorStyle } from "../../utils/name-color";
import { isStaticSource } from "../../utils/playback";
import { AnimatedImage } from "../AnimatedImage/AnimatedImage";
import { PreviewSpoiler } from "../RichText/facets";
import {
	type MessageReply,
	REPLY_BLOCKED_TEXT,
	REPLY_HIDDEN_TEXT,
	useAuthorNameColor,
} from "./message-row-types";

type ReplyMask = "unavailable" | "hidden" | "blocked";

const MASK_TEXT: Record<ReplyMask, string> = {
	unavailable: "This message is no longer available.",
	hidden: REPLY_HIDDEN_TEXT,
	blocked: REPLY_BLOCKED_TEXT,
};

export const ReplyLine = (props: { reply: MessageReply }) => {
	const mask = (): ReplyMask | undefined => {
		if (props.reply.unavailable) return "unavailable";
		if (props.reply.hidden) return "hidden";

		return props.reply.blocked ? "blocked" : undefined;
	};

	const interactive = () => {
		return !!props.reply.onClick && !props.reply.unavailable;
	};

	const replyNameColor = useAuthorNameColor(() => props.reply.author);

	return (
		<div
			data-message-reply=""
			class="relative flex h-4 items-center pl-[calc(40px+var(--chat-avatar-gap,12px))] select-none"
		>
			<span
				aria-hidden="true"
				data-reply-connector=""
				class="pointer-events-none absolute top-[7.5px] left-[19.5px] h-4 w-[calc(16px+var(--chat-avatar-gap,12px))] rounded-tl-[8px] border-t border-l border-secondary group-hover/reply:border-muted-foreground"
			/>
			<Show
				when={mask()}
				fallback={
					<button
						type="button"
						disabled={!interactive()}
						onClick={() => props.reply.onClick?.()}
						class={cx(
							"group/reply flex min-w-0 flex-1 items-center gap-2 text-left text-xs leading-4 text-foreground",
							"outline-none focus-visible:rounded-control-xs focus-ring",
							interactive() ? "cursor-pointer" : "cursor-default",
						)}
					>
						<Show when={props.reply.author}>
							{(author) => (
								<span class="flex shrink-0 items-center gap-1">
									<span class="relative size-4 shrink-0 overflow-hidden rounded-full bg-accent">
										<Show when={author().avatarSrc} keyed>
											{(src) => (
												<AnimatedImage
													src={src}
													alt=""
													animated={!isStaticSource(src)}
													playback="demand"
													frameSize={16}
													class="size-full object-cover"
													draggable={false}
												/>
											)}
										</Show>
									</span>
									<span
										data-author-name=""
										class={cx(
											"font-semibold whitespace-nowrap",
											replyNameColor() && nameColorClass,
										)}
										style={nameColorStyle(replyNameColor())}
									>
										{author().name}
									</span>
								</span>
							)}
						</Show>
						<span
							data-reply-text=""
							class="min-w-0 flex-1 truncate text-muted-foreground group-hover/reply:text-foreground"
						>
							<Show when={props.reply.parts} fallback={props.reply.text}>
								{(parts) => (
									<For each={parts()}>
										{(part) =>
											typeof part === "string" ? (
												part
											) : "spoiler" in part ? (
												<PreviewSpoiler text={part.spoiler} />
											) : (
												<img
													data-reply-emoji=""
													src={part.src}
													alt={part.alt ?? `:${part.name}:`}
													title={`:${part.name}:`}
													draggable={false}
													class="inline-block size-4 align-[-0.1875rem] object-contain"
												/>
											)
										}
									</For>
								)}
							</Show>
						</span>
					</button>
				}
			>
				{(value) => (
					<Show
						when={interactive()}
						fallback={
							<span
								data-reply-masked={value()}
								class="truncate text-xs leading-4 text-muted-foreground italic"
							>
								{MASK_TEXT[value()]}
							</span>
						}
					>
						<button
							type="button"
							data-reply-masked={value()}
							onClick={() => props.reply.onClick?.()}
							class="group/reply min-w-0 cursor-pointer truncate text-left text-xs leading-4 text-muted-foreground italic outline-none hover:text-foreground focus-visible:rounded-control-xs focus-ring"
						>
							{MASK_TEXT[value()]}
						</button>
					</Show>
				)}
			</Show>
		</div>
	);
};
