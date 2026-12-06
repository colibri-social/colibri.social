import { GamepadIcon } from "@solar-icons/solid/bold/gamepad";
import { GlobalIcon } from "@solar-icons/solid/bold/global";
import { LinkIcon } from "@solar-icons/solid/bold/link";
import { createEffect, createSignal, For, type JSX, on, Show } from "solid-js";
import { BlueskyClientLogo } from "../../icons/animated/brand";
import { cx } from "../../utils/cx";
import { Button } from "../Button/Button";
import { CustomEmojiImage } from "../Emoji/Emoji";
import type { CustomEmoji } from "../EmojiPicker/EmojiPicker";
import {
	ListGroup,
	NavRow,
	RadioRow,
	RadioRowGroup,
	SectionLabel,
	ToggleRow,
} from "../List/List";
import type { DoubleTapAction } from "../MessageActions/MessageGestures";
import { PROVIDER_MARKS } from "../Profile/provider-marks";
import {
	Select,
	type SelectOption,
	type SelectPlatform,
} from "../Select/Select";
import { TextField } from "../TextField/TextField";
import type {
	BlueskyClientChoice,
	ListeningSource,
	TouchGestures,
} from "./types";

export const BLUESKY_CLIENT_NAMES: Record<BlueskyClientChoice, string> = {
	linked: "Where they point",
	anisota: "Anisota",
	blacksky: "Blacksky",
	bluesky: "Bluesky",
	deer: "Deer Social",
	mu: "Mu Social",
	northsky: "Northsky",
	witchsky: "Witchsky",
	custom: "Another app",
};

const BLUESKY_CLIENTS: BlueskyClientChoice[] = [
	"linked",
	"bluesky",
	"anisota",
	"blacksky",
	"deer",
	"mu",
	"northsky",
	"witchsky",
	"custom",
];

const isBlueskyClient = (value: string): value is BlueskyClientChoice => {
	return (BLUESKY_CLIENTS as string[]).includes(value);
};

const clientIcon = (id: BlueskyClientChoice) => {
	if (id === "linked") return <LinkIcon />;
	if (id === "custom") return <GlobalIcon />;

	return <BlueskyClientLogo client={id} class="size-4" />;
};

const clientOptions = (): SelectOption[] => {
	return BLUESKY_CLIENTS.map((id) => ({
		value: id,
		label: BLUESKY_CLIENT_NAMES[id],
		icon: () => clientIcon(id),
	}));
};

export const GIF_LOOP_LIMITS = [1, 2, 3, 5] as const;

const UNLIMITED_LOOPS = "unlimited";

const PLAY_ON_DEMAND = "demand";

const gifLoopLabel = (limit: number) => {
	return limit === 1 ? "Play once" : `Play ${limit} times`;
};

const gifLoopOptions = (): SelectOption[] => {
	return [
		...GIF_LOOP_LIMITS.map((limit) => ({
			value: String(limit),
			label: gifLoopLabel(limit),
		})),
		{ value: UNLIMITED_LOOPS, label: CHAT_SETTINGS_COPY.gifLoopsUnlimited },
		{ value: PLAY_ON_DEMAND, label: CHAT_SETTINGS_COPY.gifLoopsOnDemand },
	];
};

const gifLoopValue = (limit: number | undefined, autoplay: boolean) => {
	if (!autoplay) return PLAY_ON_DEMAND;

	return limit && (GIF_LOOP_LIMITS as readonly number[]).includes(limit)
		? String(limit)
		: UNLIMITED_LOOPS;
};

const DOUBLE_TAP_ACTIONS: {
	value: DoubleTapAction;
	title: string;
	description: string;
}[] = [
	{
		value: "react",
		title: "React with an emoji",
		description: "Adds the reaction you pick below.",
	},
	{
		value: "editOrReply",
		title: "Edit or reply",
		description: "Edits your own messages and replies to everyone else's.",
	},
];

const isDoubleTapAction = (value: string): value is DoubleTapAction => {
	return DOUBLE_TAP_ACTIONS.some((action) => action.value === value);
};

const LISTENING_SOURCES: {
	value: ListeningSource;
	label: string;
	description: string;
	mark?: string;
}[] = [
	{
		value: "all",
		label: "All of them",
		description: "Everything you're listening to, newest first.",
	},
	{
		value: "teal.fm",
		label: "teal.fm",
		description: "One at a time, teal.fm first.",
		mark: PROVIDER_MARKS["teal.fm"],
	},
	{
		value: "rocksky.app",
		label: "Rocksky",
		description: "One at a time, Rocksky first.",
		mark: PROVIDER_MARKS["rocksky.app"],
	},
	{
		value: "atradio.fm",
		label: "atradio",
		description: "One at a time, atradio first.",
		mark: PROVIDER_MARKS["atradio.fm"],
	},
];

const isListeningSource = (value: string): value is ListeningSource => {
	return LISTENING_SOURCES.some((source) => source.value === value);
};

const listeningSourceOptions = (): SelectOption[] => {
	return LISTENING_SOURCES.map((source) => ({
		value: source.value,
		label: source.label,
		description: source.description,
		icon: source.mark
			? () => (
					<img
						src={source.mark}
						alt=""
						width={16}
						height={16}
						draggable={false}
						class="size-4 rounded-sm"
					/>
				)
			: undefined,
	}));
};

export const CHAT_SETTINGS_COPY = {
	links: "Links",
	linkPreviews: "Show link previews on messages I send",
	linkPreviewsDescription:
		"Adds a preview when you post a link. You can still turn it off for a single message.",
	warnOnExternalLinks: "Warn me before I leave Colibri",
	warnOnExternalLinksDescription:
		"Shows the full address and asks first when a link leads to another site. Links to Colibri and to your Bluesky app open right away.",
	bluesky: "Bluesky",
	blueskyClient: "Open Bluesky links in",
	blueskyClientDescription:
		"Bluesky posts and profiles open where their link points. Pick an app to open them there instead.",
	customDomain: "Address of the app",
	customDomainDescription: "For example bsky.app.",
	customDomainSave: "Save",
	gifs: "GIFs",
	gifLoops: "Play GIFs in chat",
	gifLoopsDescription:
		"A paused GIF plays again when you hover over it, press its GIF button, or open it.",
	gifLoopsUnlimited: "Keep playing",
	gifLoopsOnDemand: "Don't play automatically",
	gestures: "Touch gestures",
	swipeToReply: "Swipe left to reply",
	swipeToReplyDescription:
		"Swiping left on a message replies to it. When this is off, it opens the member list.",
	doubleTap: "Double tap a message",
	doubleTapDescription:
		"Reacts or replies without opening the long-press menu.",
	doubleTapAction: "When I double tap",
	reactionEmoji: "Reaction",
	reactionFallback: (emoji: string) =>
		`In Spaces that don't allow this emoji, double tap reacts with ${emoji}.`,
	activity: "Activity",
	shareActivity: "Share what I'm doing",
	shareActivityDescription:
		"Shows what you're playing or listening to on your profile and in the member list. Turning this off clears it for everyone right away.",
	listeningSource: "Listening apps to show",
	listeningSourceDescription:
		"When you pick an app, others see one song or station at a time. If that app isn't playing anything, your newest one shows instead.",
} as const;

export type ChatSettingsProps = {
	linkPreviews: boolean;
	onLinkPreviewsChange: (show: boolean) => void;
	warnOnExternalLinks: boolean;
	onWarnOnExternalLinksChange: (warn: boolean) => void;
	blueskyClient: BlueskyClientChoice;
	onBlueskyClientChange: (client: BlueskyClientChoice) => void;
	customClientDomain: string;
	onCustomClientDomainSave: (domain: string) => void;
	customClientDomainError?: JSX.Element;
	gifLoopLimit?: number;
	onGifLoopLimitChange?: (limit: number | undefined) => void;
	autoplayGifs?: boolean;
	onAutoplayGifsChange?: (autoplay: boolean) => void;
	gestures?: TouchGestures;
	onGesturesChange?: (change: Partial<TouchGestures>) => void;
	onPickReactionEmoji?: () => void;
	reactionCustomEmoji?: CustomEmoji;
	shareActivity?: boolean;
	onShareActivityChange?: (share: boolean) => void;
	listeningSource?: ListeningSource;
	onListeningSourceChange?: (source: ListeningSource) => void;
	platform?: SelectPlatform;
	class?: string;
};

export const ChatSettings = (props: ChatSettingsProps) => {
	const [domain, setDomain] = createSignal(props.customClientDomain);

	createEffect(
		on(
			() => props.customClientDomain,
			(saved) => setDomain(saved),
			{ defer: true },
		),
	);

	const domainChanged = () => {
		return (
			domain().trim().length > 0 &&
			domain().trim() !== props.customClientDomain.trim()
		);
	};

	const saveDomain = () => {
		if (domainChanged()) props.onCustomClientDomainSave(domain().trim());
	};

	return (
		<div
			data-chat-settings=""
			class={cx("flex w-full min-w-0 flex-col gap-6", props.class)}
		>
			<ListGroup label={CHAT_SETTINGS_COPY.links}>
				<ToggleRow
					title={CHAT_SETTINGS_COPY.linkPreviews}
					description={CHAT_SETTINGS_COPY.linkPreviewsDescription}
					keywords={["embeds"]}
					checked={props.linkPreviews}
					onChange={props.onLinkPreviewsChange}
				/>
				<ToggleRow
					title={CHAT_SETTINGS_COPY.warnOnExternalLinks}
					description={CHAT_SETTINGS_COPY.warnOnExternalLinksDescription}
					keywords={["external", "safety"]}
					checked={props.warnOnExternalLinks}
					onChange={props.onWarnOnExternalLinksChange}
				/>
			</ListGroup>
			<section data-bluesky-client-settings="" class="flex flex-col gap-2">
				<SectionLabel label={CHAT_SETTINGS_COPY.bluesky} />
				<Select
					platform={props.platform}
					options={clientOptions()}
					value={props.blueskyClient}
					onChange={(value) => {
						if (isBlueskyClient(value)) props.onBlueskyClientChange(value);
					}}
					label={CHAT_SETTINGS_COPY.blueskyClient}
					description={CHAT_SETTINGS_COPY.blueskyClientDescription}
				/>
				<Show when={props.blueskyClient === "custom"}>
					<form
						class="flex flex-col"
						onSubmit={(event) => {
							event.preventDefault();
							saveDomain();
						}}
					>
						<TextField
							label={CHAT_SETTINGS_COPY.customDomain}
							description={CHAT_SETTINGS_COPY.customDomainDescription}
							error={props.customClientDomainError}
							value={domain()}
							onChange={setDomain}
							placeholder="bsky.app"
							inputMode="url"
							autocomplete="off"
							trailingAction={
								<Button
									type="submit"
									variant="secondary"
									disabled={!domainChanged()}
								>
									{CHAT_SETTINGS_COPY.customDomainSave}
								</Button>
							}
						/>
					</form>
				</Show>
			</section>
			<Show when={props.onGifLoopLimitChange}>
				{(onChange) => (
					<section data-gif-settings="" class="flex flex-col gap-2">
						<SectionLabel label={CHAT_SETTINGS_COPY.gifs} />
						<Select
							platform={props.platform}
							options={gifLoopOptions()}
							value={gifLoopValue(
								props.gifLoopLimit,
								props.autoplayGifs ?? true,
							)}
							onChange={(value) => {
								if (value === PLAY_ON_DEMAND) {
									props.onAutoplayGifsChange?.(false);

									return;
								}

								const limit = Number(value);

								props.onAutoplayGifsChange?.(true);
								onChange()(Number.isInteger(limit) ? limit : undefined);
							}}
							label={CHAT_SETTINGS_COPY.gifLoops}
							description={CHAT_SETTINGS_COPY.gifLoopsDescription}
						/>
					</section>
				)}
			</Show>
			<Show when={props.shareActivity !== undefined}>
				<section data-activity-settings="" class="flex flex-col gap-2">
					<ListGroup label={CHAT_SETTINGS_COPY.activity}>
						<ToggleRow
							icon={<GamepadIcon />}
							title={CHAT_SETTINGS_COPY.shareActivity}
							description={CHAT_SETTINGS_COPY.shareActivityDescription}
							keywords={["listening", "playing", "music", "game"]}
							checked={props.shareActivity ?? false}
							onChange={(share) => props.onShareActivityChange?.(share)}
						/>
					</ListGroup>
					<Show when={props.onListeningSourceChange}>
						{(onChange) => (
							<Select
								platform={props.platform}
								options={listeningSourceOptions()}
								value={props.listeningSource ?? "all"}
								disabled={!props.shareActivity}
								onChange={(value) => {
									if (isListeningSource(value)) onChange()(value);
								}}
								label={CHAT_SETTINGS_COPY.listeningSource}
								description={CHAT_SETTINGS_COPY.listeningSourceDescription}
							/>
						)}
					</Show>
				</section>
			</Show>
			<Show when={props.gestures}>
				{(gestures) => (
					<div data-gesture-settings="" class="flex flex-col gap-6">
						<ListGroup label={CHAT_SETTINGS_COPY.gestures}>
							<ToggleRow
								title={CHAT_SETTINGS_COPY.swipeToReply}
								description={CHAT_SETTINGS_COPY.swipeToReplyDescription}
								keywords={["gestures", "swipe"]}
								checked={gestures().swipeLeftAction === "reply"}
								onChange={(checked) =>
									props.onGesturesChange?.({
										swipeLeftAction: checked ? "reply" : "members",
									})
								}
							/>
							<ToggleRow
								title={CHAT_SETTINGS_COPY.doubleTap}
								description={CHAT_SETTINGS_COPY.doubleTapDescription}
								keywords={["gestures", "double tap"]}
								checked={gestures().doubleTapEnabled}
								onChange={(checked) =>
									props.onGesturesChange?.({ doubleTapEnabled: checked })
								}
							/>
						</ListGroup>
						<Show when={gestures().doubleTapEnabled}>
							<RadioRowGroup
								label={CHAT_SETTINGS_COPY.doubleTapAction}
								value={gestures().doubleTapAction}
								onChange={(value) => {
									if (isDoubleTapAction(value)) {
										props.onGesturesChange?.({ doubleTapAction: value });
									}
								}}
							>
								<For each={DOUBLE_TAP_ACTIONS}>
									{(action) => (
										<RadioRow
											value={action.value}
											title={action.title}
											description={action.description}
											keywords={["double tap"]}
										/>
									)}
								</For>
							</RadioRowGroup>
							<Show when={gestures().doubleTapAction === "react"}>
								<div data-reaction-setting="" class="flex flex-col gap-2">
									<ListGroup>
										<NavRow
											label={CHAT_SETTINGS_COPY.reactionEmoji}
											keywords={["double tap", "emoji"]}
											value={
												props.reactionCustomEmoji
													? undefined
													: gestures().doubleTapReactionEmoji
											}
											valueIcon={
												props.reactionCustomEmoji && (
													<CustomEmojiImage
														src={props.reactionCustomEmoji.src}
														name={props.reactionCustomEmoji.name}
														size={16}
													/>
												)
											}
											disabled={!props.onPickReactionEmoji}
											onClick={() => props.onPickReactionEmoji?.()}
										/>
									</ListGroup>
									<Show when={props.reactionCustomEmoji}>
										<p class="m-0 px-1 text-xs text-pretty text-muted-foreground">
											{CHAT_SETTINGS_COPY.reactionFallback(
												gestures().doubleTapReactionEmoji,
											)}
										</p>
									</Show>
								</div>
							</Show>
						</Show>
					</div>
				)}
			</Show>
		</div>
	);
};
