import { VOICE_CHANNEL } from "@colibri-social/sdk";
import {
	AppShell,
	DiscardChangesDialog,
	StatusScreen,
} from "@colibri-social/ui";
import { ChatSquareDotsIcon } from "@solar-icons/solid/bold/chat-square-dots";
import {
	createEffect,
	createMemo,
	createSignal,
	type JSX,
	lazy,
	onCleanup,
	onMount,
	Show,
	type Signal,
	Suspense,
	untrack,
} from "solid-js";
import { channelSlug, spaceKey } from "../../data/ids";
import { useData } from "../../data/store";
import { ProfileSheetProvider } from "../../screens/profile/profile-sheet";
import { hasNoSpaces } from "../../screens/spaces/spaces.contract";
import SpacesScreen from "../../screens/spaces/spaces.screen";
import VoiceScreen from "../../screens/voice/voice.screen";
import { voiceChatAvailable } from "../../screens/voice/voice-chat";
import { AppLinkHost } from "../AppLinkHost";
import { claimBlockingDialog } from "../blocking-dialogs";
import { lastViewedSpace } from "../cold-start";
import { HostReturnHost } from "../HostReturnHost";
import { type Layer, sameLayer } from "../layers";
import { LoadErrorState, NotFoundScreen } from "../load-error";
import { NotificationHost } from "../NotificationHost";
import { followRemovedSpaces } from "../removed-space";
import { StackContext } from "../stack";
import { topmostTextChannel } from "../text-channel";
import { followMovedThreads } from "../thread-moves";
import { WhatsNewHost } from "../WhatsNewHost";
import { WriteFailureToasts } from "../WriteFailureToasts";
import {
	DesktopShellContext,
	type OutletName,
	PlacementContext,
} from "./context";
import { Dock } from "./Dock";
import { isModalLayer } from "./desktop-route";
import { createDesktopStack } from "./desktop-stack";
import { ModalHost } from "./modal-areas";
import { paneLayerOf, rememberedPaneOf } from "./pane-memory";
import { ShortcutDialog } from "./ShortcutReference";
import { createShortcuts } from "./shortcuts";
import {
	storedSidebarWidth,
	storedThreadWidth,
	storeSidebarWidth,
	storeThreadWidth,
} from "./sidebar-width";
import { TitleBar } from "./TitleBar";
import { anchorToasts } from "./toast-anchor";

const ChannelScreen = lazy(
	() => import("../../screens/channel/channel.screen"),
);

const MembersScreen = lazy(
	() => import("../../screens/members/members.screen"),
);

const ThreadScreen = lazy(() => import("../../screens/thread/thread.screen"));

const ThreadsScreen = lazy(
	() => import("../../screens/threads/threads.screen"),
);

const ThreadDraftScreen = lazy(
	() => import("../../screens/thread-draft/thread-draft.screen"),
);

const VoiceStage = lazy(() => import("../../screens/voice/desktop-stage"));

const THREAD_WIDTH_SAVE_MS = 250;

const sameValue = (a: Layer | undefined, b: Layer | undefined) => {
	return a === b || sameLayer(a, b);
};

const NoChannel = () => {
	return (
		<StatusScreen
			tone="neutral"
			icon={<ChatSquareDotsIcon />}
			title="No channel open"
			description="Pick a channel from the list to start chatting."
		/>
	);
};

const AfterPaint = (props: { children: JSX.Element }) => {
	const [ready, setReady] = createSignal(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	const frame = requestAnimationFrame(() => {
		timer = setTimeout(() => setReady(true));
	});

	onCleanup(() => {
		cancelAnimationFrame(frame);
		clearTimeout(timer);
	});

	return <Show when={ready()}>{props.children}</Show>;
};

export const DesktopShell = () => {
	const data = useData();
	const stack = createDesktopStack();

	const shortcuts = createShortcuts(
		/Mac|iPhone|iPad/.test(
			window.navigator.platform || window.navigator.userAgent,
		),
	);

	onCleanup(stack.dispose);

	const [shortcutsOpen, setShortcutsOpen] = createSignal(false);
	const [voiceChatOpen, setVoiceChatOpen] = createSignal(false);

	const outlets: Record<OutletName, Signal<HTMLElement | undefined>> = {
		rail: createSignal<HTMLElement>(),
		header: createSignal<HTMLElement>(),
		main: createSignal<HTMLElement>(),
	};

	const outletSignal = (name: OutletName) => {
		return outlets[name];
	};

	const route = stack.route;
	const navigator = stack.navigator;

	followRemovedSpaces(data, navigator);
	followMovedThreads(data, navigator);

	claimBlockingDialog(() => navigator.leaveGuard.prompting());

	const [threadWidth, setThreadWidth] = createSignal(storedThreadWidth());
	let threadWidthTimer: ReturnType<typeof setTimeout> | undefined;

	const saveThreadWidth = () => {
		threadWidthTimer = undefined;

		const width = threadWidth();

		if (width !== undefined) storeThreadWidth(width);
	};

	const changeThreadWidth = (width: number) => {
		setThreadWidth(width);

		if (threadWidthTimer !== undefined) clearTimeout(threadWidthTimer);

		threadWidthTimer = setTimeout(saveThreadWidth, THREAD_WIDTH_SAVE_MS);
	};

	onCleanup(() => {
		if (threadWidthTimer === undefined) return;

		clearTimeout(threadWidthTimer);
		saveThreadWidth();
	});

	const rememberedPaneLayers = (space: string, chat: string): Layer[] => {
		const remembered = data.rememberedPane(space);

		if (!remembered || remembered.chat !== chat) return [];

		return [paneLayerOf(space, remembered)];
	};

	createEffect(() => {
		const current = route();

		if (current.chat || current.notFound || stack.restingAtBase()) return;

		const key = current.root.space;
		const list = data.communities.value();

		if (!list) return;

		const community = key
			? data.spaceByKey(key)
			: (lastViewedSpace(data, list) ?? list[0]);

		if (!community) return;

		const space = data.space(community);
		const channels = space.channels.value();

		if (!channels) return;

		const last = data.lastChannel(spaceKey(community));

		const remembered = channels.find(
			(channel) => channelSlug(channel) === last,
		);

		const categories = space.categories.value();

		if (!remembered && !categories && !space.categories.error()) return;

		const target = remembered ?? topmostTextChannel(channels, categories);

		if (!target) {
			untrack(stack.flushHistory);

			return;
		}

		const chatLayer: Layer = {
			kind: "chat",
			space: spaceKey(community),
			channel: channelSlug(target),
			channelType: target.type,
		};

		untrack(() =>
			stack.openBase(
				chatLayer,
				rememberedPaneLayers(spaceKey(community), chatLayer.channel),
			),
		);
	});

	const modalDepth = () => {
		const layers = navigator.mounted();
		const index = layers.findIndex((layer) => isModalLayer(layer));

		return index === -1 ? layers.length : index;
	};

	const modalLayers = (): Layer[] => {
		return navigator.mounted().slice(modalDepth());
	};

	const chat = createMemo(() => route().chat, undefined, {
		equals: sameValue,
	});

	const currentPane = createMemo(() => route().pane, undefined, {
		equals: sameValue,
	});

	const chatTarget = () => {
		const current = chat();
		const community = current ? data.spaceByKey(current.space) : undefined;

		const view =
			current && community
				? data.space(community).channelBySlug(current.channel)
				: undefined;

		return { community, view };
	};

	createEffect(() => {
		const current = chat();

		if (current?.channelType !== VOICE_CHANNEL) return;

		const { community, view } = chatTarget();

		if (community && view && data.space(community).isGuestChannel(view.space)) {
			return;
		}

		untrack(() => data.setLastChannel(current.space, current.channel));
	});

	createEffect(() => {
		const current = chat();

		if (!current) return;

		data.rememberPane(current.space, rememberedPaneOf(current, currentPane()));
	});

	const threadsOverlay = createMemo(() => route().overlay, undefined, {
		equals: sameValue,
	});

	const fullThread = () => {
		const current = currentPane();

		return current?.kind === "thread" && current.presentation === "full"
			? current
			: undefined;
	};

	const splitPane = () => {
		return fullThread() ? undefined : currentPane();
	};

	const isVoice = () => {
		return chat()?.channelType === VOICE_CHANNEL;
	};

	const membersTarget = () => {
		if (isVoice()) return undefined;

		const current = chat();

		if (!current) return undefined;

		return { ...current, thread: fullThread()?.thread };
	};

	const loadFailure = createMemo(() => {
		if (!data.communities.value()) {
			const error = data.communities.error();

			return error
				? {
						error,
						title: "Your Spaces didn't load",
						retry: data.communities.retry,
					}
				: undefined;
		}

		const key = route().root.space;
		const community = key ? data.spaceByKey(key) : undefined;

		if (!community) return undefined;

		const space = data.space(community);
		const error = space.channels.value() ? undefined : space.channels.error();

		return error
			? {
					error,
					title: "Channels didn't load",
					retry: () =>
						Promise.all([space.channels.retry(), space.categories.retry()]),
				}
			: undefined;
	});

	const empty = () => {
		return hasNoSpaces(data);
	};

	const mainOutlet = (node: HTMLElement) => {
		const [, setOutlet] = outletSignal("main");

		setOutlet(node);
		onCleanup(() => setOutlet(undefined));
	};

	const idle = (): JSX.Element => {
		return (
			<Show
				when={!empty()}
				fallback={<div ref={mainOutlet} data-outlet="main" class="contents" />}
			>
				<Show when={loadFailure()} keyed fallback={<NoChannel />}>
					{(failure) => (
						<LoadErrorState
							title={failure.title}
							error={failure.error}
							onRetry={failure.retry}
						/>
					)}
				</Show>
			</Show>
		);
	};

	const main = (): JSX.Element => {
		return (
			<div class="relative flex min-h-0 flex-1 flex-col">
				<Show when={route().notFound} keyed>
					{(missing) => (
						<NotFoundScreen path={missing.path} platform="desktop" />
					)}
				</Show>
				<Show when={chat()} keyed fallback={route().notFound ? null : idle()}>
					{(current) => (
						<Suspense>
							<Show
								when={current.channelType === VOICE_CHANNEL}
								fallback={
									<ChannelScreen
										args={{
											space: current.space,
											channel: current.channel,
											channelType: current.channelType,
										}}
									/>
								}
							>
								<VoiceStage space={current.space} channel={current.channel} />
							</Show>
						</Suspense>
					)}
				</Show>
				<Show when={fullThread()} keyed>
					{(layer) => (
						<div
							data-thread-full=""
							class="absolute inset-0 z-10 flex flex-col bg-card"
						>
							<Suspense>
								<ThreadScreen
									args={{
										space: layer.space,
										channel: layer.channel,
										thread: layer.thread,
									}}
								/>
							</Suspense>
						</div>
					)}
				</Show>
				<Show when={threadsOverlay()} keyed>
					{(list) => (
						<div
							data-threads-overlay=""
							class="absolute inset-0 z-20 flex flex-col bg-card"
						>
							<Suspense>
								<ThreadsScreen
									args={{
										space: list.space,
										channel: list.channel,
										channelType: list.channelType,
									}}
								/>
							</Suspense>
						</div>
					)}
				</Show>
			</div>
		);
	};

	const voiceChat = createMemo(() => {
		if (!isVoice() || !voiceChatOpen()) return undefined;

		const target = chatTarget();

		return voiceChatAvailable(data, target.community, target.view)
			? chat()
			: undefined;
	});

	const pane = (): JSX.Element => {
		return (
			<Show when={splitPane() || voiceChat()}>
				<PlacementContext.Provider value="pane">
					<Suspense>
						<Show
							when={splitPane()}
							keyed
							fallback={
								<Show when={voiceChat()} keyed>
									{(target) => (
										<ChannelScreen
											args={{
												space: target.space,
												channel: target.channel,
												channelType: target.channelType,
											}}
										/>
									)}
								</Show>
							}
						>
							{(layer) =>
								layer.kind === "thread" ? (
									<ThreadScreen
										args={{
											space: layer.space,
											channel: layer.channel,
											thread: layer.thread,
										}}
									/>
								) : (
									<ThreadDraftScreen
										args={{
											space: layer.space,
											channel: layer.channel,
											channelType: layer.channelType,
											anchor: layer.anchor,
										}}
									/>
								)
							}
						</Show>
					</Suspense>
				</PlacementContext.Provider>
			</Show>
		);
	};

	return (
		<DesktopShellContext.Provider
			value={{
				stack,
				shortcuts,
				showShortcuts: () => setShortcutsOpen(true),
				outlet: (name) => outletSignal(name)[0],
				voiceChatOpen,
				setVoiceChatOpen,
				fullThread,
			}}
		>
			<StackContext.Provider value={navigator}>
				<ProfileSheetProvider>
					<AppShell
						windowBar={<TitleBar />}
						defaultSidebarWidth={storedSidebarWidth()}
						onSidebarWidthCommit={storeSidebarWidth}
						rail={
							<div
								ref={(node) => outletSignal("rail")[1](node)}
								data-outlet="rail"
								class="contents"
							/>
						}
						sidebar={<SpacesScreen args={{ slug: route().root.space }} />}
						sidebarHidden={empty()}
						dock={
							<div ref={(element) => onMount(() => anchorToasts(element))}>
								<Dock />
							</div>
						}
						header={
							<div
								ref={(node) => outletSignal("header")[1](node)}
								data-outlet="header"
								class="contents"
							/>
						}
						members={
							<Show when={membersTarget()}>
								{(current) => (
									<Suspense>
										<AfterPaint>
											<MembersScreen
												args={{
													get space() {
														return current().space;
													},
													get channel() {
														return current().channel;
													},
													get thread() {
														return current().thread;
													},
												}}
											/>
										</AfterPaint>
									</Suspense>
								)}
							</Show>
						}
						membersOpen={
							stack.membersOpen() && !!chat() && !isVoice() && !splitPane()
						}
						thread={pane()}
						threadWidth={threadWidth()}
						onThreadWidthChange={changeThreadWidth}
					>
						{main()}
					</AppShell>
					<ShortcutDialog
						open={shortcutsOpen()}
						onOpenChange={setShortcutsOpen}
					/>
					<ModalHost layers={modalLayers()} depth={modalDepth()} />
					<VoiceScreen args={{}} />
					<DiscardChangesDialog guard={navigator.leaveGuard} />
					<NotificationHost stack={navigator} />
					<AppLinkHost stack={navigator} />
					<HostReturnHost />
					<WhatsNewHost stack={navigator} />
					<WriteFailureToasts />
				</ProfileSheetProvider>
			</StackContext.Provider>
		</DesktopShellContext.Provider>
	);
};
