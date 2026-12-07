import { AltArrowRightIcon } from "@solar-icons/solid/bold/alt-arrow-right";
import { ChatSquareDotsIcon } from "@solar-icons/solid/bold/chat-square-dots";
import { ClockCircleIcon } from "@solar-icons/solid/bold/clock-circle";
import { VolumeLoudIcon } from "@solar-icons/solid/bold/volume-loud";
import {
	type Accessor,
	createEffect,
	For,
	type JSX,
	Match,
	on,
	Show,
	Switch,
} from "solid-js";
import { ThreadIcon } from "../../icons/custom";
import { cx } from "../../utils/cx";
import { Avatar } from "../Avatar/Avatar";
import {
	type MemberIdentityData,
	MemberNameLine,
} from "../Members/MemberIdentity";
import type { SuggestionItem, SuggestionTrigger } from "./suggestions";
import type { MemberSuggestion } from "./types";

export const suggestionOptionId = (listId: string, index: number) => {
	return `${listId}-option-${index}`;
};

const SECTION_LABEL: Record<SuggestionItem["kind"], string> = {
	member: "Members",
	bridged: "Bridged",
	role: "Roles",
	channel: "Channels",
	customEmoji: "Custom emoji",
	emoji: "Emoji",
	time: "Time",
};

const EMPTY_LABEL: Record<SuggestionTrigger, string> = {
	"@": "No matching members",
	"#": "No matching channels",
	":": "No matching emoji",
};

const optionClass = cx(
	"flex min-h-10 cursor-pointer items-center gap-3 rounded-control-sm px-2 py-1.5",
	"data-active:bg-popover-highlight",
);

const memberIdentityOf = (
	member: Accessor<MemberSuggestion>,
): MemberIdentityData => {
	return {
		get id() {
			return member().did;
		},
		get name() {
			return member().name;
		},
		get role() {
			return member().role;
		},
		get owner() {
			return member().owner;
		},
		get bot() {
			return member().bot;
		},
	};
};

const SuggestionRow = (props: { item: SuggestionItem }): JSX.Element => {
	return (
		<Switch>
			<Match when={props.item.kind === "member" && props.item.member}>
				{(member) => (
					<>
						<Avatar
							size="sm"
							name={member().name}
							seed={member().did}
							src={member().avatarSrc}
							color={member().color}
							presence={member().presence}
						/>
						<MemberNameLine
							size="sm"
							class="flex-1 text-foreground"
							member={memberIdentityOf(member)}
						/>
						<Show when={member().handle}>
							<span class="max-w-[45%] shrink-0 truncate text-sm text-muted-foreground">
								{member().handle}
							</span>
						</Show>
					</>
				)}
			</Match>
			<Match when={props.item.kind === "bridged" && props.item.person}>
				{(person) => (
					<>
						<Avatar
							size="sm"
							name={person().name}
							seed={`${person().platform}:${person().remoteId}`}
							src={person().avatarSrc}
						/>
						<span class="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
							{person().name}
						</span>
						<span class="shrink-0 text-sm text-muted-foreground">
							on {person().platformName ?? person().platform}
						</span>
					</>
				)}
			</Match>
			<Match when={props.item.kind === "role" && props.item.role}>
				{(role) => (
					<>
						<span class="flex size-6 shrink-0 items-center justify-center">
							<span
								aria-hidden="true"
								class="size-3 rounded-full"
								style={{ "background-color": role().color ?? "currentColor" }}
							/>
						</span>
						<span class="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
							@{role().name}
						</span>
					</>
				)}
			</Match>
			<Match when={props.item.kind === "channel" && props.item.channel}>
				{(channel) => (
					<>
						<span
							aria-hidden="true"
							class="flex size-6 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-5"
						>
							<Switch fallback={<ChatSquareDotsIcon />}>
								<Match when={channel().kind === "voice"}>
									<VolumeLoudIcon />
								</Match>
								<Match when={channel().kind === "thread"}>
									<ThreadIcon />
								</Match>
							</Switch>
						</span>
						<span class="flex min-w-0 flex-1 items-center gap-1 text-sm">
							<Show when={channel().parentName ?? channel().categoryLabel}>
								{(category) => (
									<>
										<span class="truncate text-muted-foreground">
											{category()}
										</span>
										<AltArrowRightIcon
											aria-hidden="true"
											class="size-3.5 shrink-0 text-muted-foreground"
										/>
									</>
								)}
							</Show>
							<span class="truncate font-medium text-foreground">
								{channel().name}
							</span>
						</span>
					</>
				)}
			</Match>
			<Match when={props.item.kind === "customEmoji" && props.item.emoji}>
				{(emoji) => (
					<>
						<img
							aria-hidden="true"
							alt=""
							src={emoji().src}
							draggable={false}
							data-custom-emoji-suggestion={emoji().name}
							class="emoji-shadow size-6 shrink-0 object-contain"
						/>
						<span class="min-w-0 flex-1 truncate text-sm text-foreground">
							:{emoji().name}:
						</span>
						<Show when={emoji().source}>
							{(source) => (
								<span class="max-w-[40%] shrink-0 truncate text-sm text-muted-foreground">
									{source()}
								</span>
							)}
						</Show>
					</>
				)}
			</Match>
			<Match
				when={
					props.item.kind === "emoji" &&
					(props.item as Extract<SuggestionItem, { kind: "emoji" }>)
				}
			>
				{(emoji) => (
					<>
						<span
							aria-hidden="true"
							class="flex size-6 shrink-0 items-center justify-center overflow-hidden text-xl leading-none"
						>
							{emoji().emoji}
						</span>
						<span class="min-w-0 flex-1 truncate text-sm text-foreground">
							:{emoji().name}:
						</span>
					</>
				)}
			</Match>
			<Match when={props.item.kind === "time"}>
				<span
					aria-hidden="true"
					class="flex size-6 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-5"
				>
					<ClockCircleIcon />
				</span>
				<span class="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
					Time
				</span>
				<span class="shrink-0 text-sm text-muted-foreground">
					Insert a timestamp
				</span>
			</Match>
		</Switch>
	);
};

const revealVertically = (option: HTMLElement, scroller: HTMLElement) => {
	const optionRect = option.getBoundingClientRect();
	const top = scroller.getBoundingClientRect().top + scroller.clientTop;
	const bottom = top + scroller.clientHeight;

	if (optionRect.top < top) {
		scroller.scrollTop -= top - optionRect.top;

		return;
	}

	if (optionRect.bottom > bottom) {
		scroller.scrollTop += optionRect.bottom - bottom;
	}
};

export type SuggestionListProps = {
	id: string;
	trigger: SuggestionTrigger;
	items: SuggestionItem[];
	activeIndex: Accessor<number>;
	onActiveIndexChange: (index: number) => void;
	onSelect: (index: number) => void;
};

export const SuggestionList = (props: SuggestionListProps) => {
	let list: HTMLDivElement | undefined;

	createEffect(
		on(props.activeIndex, (index) => {
			const option = list?.querySelector<HTMLElement>(
				`#${CSS.escape(suggestionOptionId(props.id, index))}`,
			);

			const scroller = list?.parentElement;

			if (option && scroller) revealVertically(option, scroller);
		}),
	);

	const startsSection = (index: number) => {
		return (
			index === 0 || props.items[index - 1].kind !== props.items[index].kind
		);
	};

	return (
		<Show
			when={props.items.length > 0}
			fallback={
				<p class="px-3 py-2.5 text-sm text-muted-foreground" role="status">
					{EMPTY_LABEL[props.trigger]}
				</p>
			}
		>
			<div
				ref={list}
				id={props.id}
				role="listbox"
				aria-label="Suggestions"
				class="flex flex-col p-1"
			>
				<For each={props.items}>
					{(item, index) => (
						<>
							<Show when={startsSection(index())}>
								<p
									aria-hidden="true"
									class={cx(
										"eyebrow px-2 pb-1",
										index() === 0 ? "pt-1.5" : "pt-3",
									)}
								>
									{SECTION_LABEL[item.kind]}
								</p>
							</Show>
							<div
								id={suggestionOptionId(props.id, index())}
								role="option"
								tabIndex={-1}
								aria-selected={index() === props.activeIndex()}
								data-suggestion-kind={item.kind}
								data-active={index() === props.activeIndex() || undefined}
								class={optionClass}
								onPointerDown={(event) => event.preventDefault()}
								onPointerMove={(event) => {
									if (event.pointerType === "mouse") {
										props.onActiveIndexChange(index());
									}
								}}
								onClick={() => props.onSelect(index())}
							>
								<SuggestionRow item={item} />
							</div>
						</>
					)}
				</For>
			</div>
		</Show>
	);
};
