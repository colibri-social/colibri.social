import { HourglassLineIcon } from "@solar-icons/solid/bold/hourglass-line";
import { createUniqueId, For, type JSX, Match, Show, Switch } from "solid-js";
import { Dynamic } from "solid-js/web";
import { cx } from "../../utils/cx";
import {
	Select,
	type SelectOption,
	type SelectPlatform,
} from "../Select/Select";
import { Skeleton, SkeletonGroup } from "../Skeleton/Skeleton";
import { BridgeImportStatus } from "./BridgeImportStatus";
import { SettingsNotice } from "./SettingsNotice";

export const BRIDGE_UNLINKED = "unlinked";
export const BRIDGE_OPEN = "open";

export const BRIDGE_HISTORY_DEPTHS = [
	{ value: "none", label: "Don't import" },
	{ value: "day", label: "Last day" },
	{ value: "week", label: "Last 7 days" },
	{ value: "month", label: "Last 30 days" },
	{ value: "all", label: "All history" },
] as const;

export type BridgeHistoryDepth =
	(typeof BRIDGE_HISTORY_DEPTHS)[number]["value"];

export type BridgeRoomAccess = "noAccess" | "noHistory";

export type BridgeHistoryLimit = {
	reason: "members" | "messages";
	days: number;
};

export type BridgeRoom = {
	id: string;
	name: string;
	parent?: string;
	access?: BridgeRoomAccess;
};

export type BridgeHistoryImport = {
	depth: BridgeHistoryDepth;
	requestedAt: Date | string;
	state: "queued" | "running" | "done" | "failed";
	imported: number;
	progress?: number;
	reached?: Date | string;
	failure?: BridgeRoomAccess;
	limited?: BridgeHistoryLimit;
};

export type BridgeLinkChannel = {
	id: string;
	name: string;
	room: string;
	category?: string;
	history?: BridgeHistoryDepth;
	saved?: BridgeHistoryImport;
};

export type BridgeLinksProps = {
	platform?: SelectPlatform;
	channels: readonly BridgeLinkChannel[];
	rooms: readonly BridgeRoom[];
	awaitingRooms?: boolean;
	loading?: boolean;
	error?: string;
	disabled?: boolean;
	title?: string;
	headingLevel?: 2 | 3;
	intro?: JSX.Element;
	onRoomChange?: (channel: string, room: string) => void;
	onHistoryChange?: (channel: string, depth: BridgeHistoryDepth) => void;
	class?: string;
};

const roomLabel = (room: BridgeRoom) => {
	return room.parent ? `${room.name} (${room.parent})` : room.name;
};

const historyOptions: SelectOption[] = BRIDGE_HISTORY_DEPTHS.map((depth) => ({
	value: depth.value,
	label: depth.label,
}));

const channelPlace = (channel: BridgeLinkChannel) => {
	return channel.category
		? `${channel.name} in ${channel.category}`
		: channel.name;
};

type ChannelGroup = {
	category?: string;
	channels: BridgeLinkChannel[];
};

const groupChannels = (channels: readonly BridgeLinkChannel[]) => {
	const groups: ChannelGroup[] = [];

	for (const channel of channels) {
		const last = groups.at(-1);

		if (last && last.category === channel.category) {
			last.channels.push(channel);
		} else {
			groups.push({ category: channel.category, channels: [channel] });
		}
	}

	return groups;
};

const linkedToRoom = (channel: BridgeLinkChannel) => {
	return channel.room !== BRIDGE_UNLINKED && channel.room !== BRIDGE_OPEN;
};

const ROOM_ACCESS_NOTES: Record<BridgeRoomAccess, string> = {
	noAccess:
		"The bridge can't see this room. Give it permission to view the room, or pick another one.",
	noHistory:
		"The bridge can't read this room's earlier messages, so it can't import them. New messages still go both ways.",
};

const ROOM_ACCESS_HINTS: Record<BridgeRoomAccess, string> = {
	noAccess: "The bridge can't see this room",
	noHistory: "The bridge can't read earlier messages here",
};

const ChannelRow = (props: {
	channel: BridgeLinkChannel;
	platform?: SelectPlatform;
	roomOptions: SelectOption[];
	access?: BridgeRoomAccess;
	disabled?: boolean;
	onRoomChange?: (channel: string, room: string) => void;
	onHistoryChange?: (channel: string, depth: BridgeHistoryDepth) => void;
}) => {
	const historyValue = () => {
		return props.channel.history ?? props.channel.saved?.depth ?? "none";
	};

	const requested = () => {
		return !!props.channel.history && props.channel.history !== "none";
	};

	return (
		<div data-bridge-link="" class="flex min-w-0 flex-col gap-2">
			<Select
				platform={props.platform}
				label={`#${props.channel.name}`}
				aria-label={`Room linked to ${channelPlace(props.channel)}`}
				options={props.roomOptions}
				value={props.channel.room}
				onChange={(room) => props.onRoomChange?.(props.channel.id, room)}
				disabled={props.disabled}
			/>
			<Show when={linkedToRoom(props.channel) && props.access}>
				{(access) => (
					<span
						data-bridge-access={access()}
						class={cx(
							"text-xs text-pretty",
							access() === "noAccess"
								? "text-destructive"
								: "text-muted-foreground",
						)}
					>
						{ROOM_ACCESS_NOTES[access()]}
					</span>
				)}
			</Show>
			<Show when={linkedToRoom(props.channel) && !props.access}>
				<Select
					platform={props.platform}
					aria-label={`Import earlier messages into ${channelPlace(props.channel)}`}
					options={historyOptions}
					value={historyValue()}
					reselect={!!props.channel.saved}
					onChange={(depth) =>
						props.onHistoryChange?.(
							props.channel.id,
							depth as BridgeHistoryDepth,
						)
					}
					disabled={props.disabled}
				/>
				<Switch>
					<Match when={requested() && props.channel.saved}>
						<span class="text-xs text-pretty text-muted-foreground">
							A new import starts when you save.
						</span>
					</Match>
					<Match when={props.channel.saved}>
						{(saved) => <BridgeImportStatus saved={saved()} />}
					</Match>
				</Switch>
			</Show>
		</div>
	);
};

const CategoryGroup = (props: {
	name: string;
	headingLevel: 3 | 4;
	children: JSX.Element;
}) => {
	const headingId = createUniqueId();

	return (
		<fieldset
			aria-labelledby={headingId}
			data-bridge-category=""
			class="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
		>
			<Dynamic
				component={props.headingLevel === 4 ? "h4" : "h3"}
				id={headingId}
				class="m-0 text-sm font-medium text-muted-foreground"
			>
				{props.name}
			</Dynamic>
			{props.children}
		</fieldset>
	);
};

const LinksSkeleton = () => {
	return (
		<SkeletonGroup label="Loading channels" class="flex flex-col gap-4">
			<For each={[0, 1, 2]}>
				{() => (
					<div class="flex flex-col gap-2">
						<Skeleton class="h-5 w-24 rounded-control-sm" />
						<Skeleton class="h-10 w-full rounded-control" />
					</div>
				)}
			</For>
		</SkeletonGroup>
	);
};

export const BridgeLinks = (props: BridgeLinksProps) => {
	const headingId = createUniqueId();

	const awaiting = () => {
		return props.awaitingRooms ?? props.rooms.length === 0;
	};

	const roomOptions = (): SelectOption[] => {
		return [
			{ value: BRIDGE_UNLINKED, label: "Not linked" },
			{ value: BRIDGE_OPEN, label: "Let the bridge read and reply" },
			...props.rooms.map((room) => ({
				value: room.id,
				label: roomLabel(room),
				...(room.access
					? {
							description: ROOM_ACCESS_HINTS[room.access],
							disabled: room.access === "noAccess",
						}
					: {}),
			})),
		];
	};

	const accessOf = (channel: BridgeLinkChannel) => {
		return props.rooms.find((room) => room.id === channel.room)?.access;
	};

	const rows = (channels: readonly BridgeLinkChannel[]) => {
		return (
			<For each={channels}>
				{(channel) => (
					<ChannelRow
						channel={channel}
						platform={props.platform}
						roomOptions={roomOptions()}
						access={accessOf(channel)}
						disabled={props.disabled}
						onRoomChange={props.onRoomChange}
						onHistoryChange={props.onHistoryChange}
					/>
				)}
			</For>
		);
	};

	return (
		<section
			data-bridge-links=""
			aria-labelledby={headingId}
			class={cx("flex min-w-0 flex-col gap-3", props.class)}
		>
			<Dynamic
				component={props.headingLevel === 3 ? "h3" : "h2"}
				id={headingId}
				class="m-0 text-sm font-semibold"
			>
				{props.title ?? "Linked channels"}
			</Dynamic>
			<Switch>
				<Match when={props.error}>
					{(error) => (
						<p role="alert" class="m-0 text-sm text-destructive">
							{error()}
						</p>
					)}
				</Match>
				<Match when={props.loading}>
					<LinksSkeleton />
				</Match>
				<Match when={true}>
					<Show when={props.intro}>
						<p class="m-0 text-sm text-pretty text-muted-foreground">
							{props.intro}
						</p>
					</Show>
					<Show when={awaiting()}>
						<SettingsNotice
							icon={<HourglassLineIcon />}
							title="Waiting for the bridge to report its channels"
							description="This usually takes a moment. Until then, you can let the bridge read and reply in a channel, or leave it unlinked."
						/>
					</Show>
					<div class="flex flex-col gap-6">
						<For each={groupChannels(props.channels)}>
							{(group) => (
								<Show
									when={group.category}
									fallback={
										<div class="flex flex-col gap-4">
											{rows(group.channels)}
										</div>
									}
								>
									{(category) => (
										<CategoryGroup
											name={category()}
											headingLevel={props.headingLevel === 3 ? 4 : 3}
										>
											{rows(group.channels)}
										</CategoryGroup>
									)}
								</Show>
							)}
						</For>
					</div>
				</Match>
			</Switch>
		</section>
	);
};
