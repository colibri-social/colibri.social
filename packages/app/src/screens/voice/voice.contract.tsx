import { VOICE_CHANNEL } from "@colibri-social/sdk";
import {
	type CallControlSize,
	CallControls,
	ChannelHeader,
	IconButton,
	MemberContextMenu,
	VoiceGrid,
	VoiceJoinActions,
	VoiceJoinPrompt,
	VoiceJoinRoster,
	VoiceSheetHeader,
	type VoiceTileData,
} from "@colibri-social/ui";
import { ChatRoundDotsIcon } from "@solar-icons/solid/bold/chat-round-dots";
import { VolumeSmallIcon } from "@solar-icons/solid/bold/volume-small";
import {
	batch,
	createEffect,
	createMemo,
	createSignal,
	type JSX,
	Show,
	untrack,
} from "solid-js";
import { voiceStripPrefs } from "../../data/device-prefs";
import { skeyOf } from "../../data/ids";
import { useData } from "../../data/store";
import { type VoiceCall, voice } from "../../data/voice";
import { defineContract, slot } from "../../screen/define";
import { usePlatform } from "../../screen/platform";
import { useOptionalDesktopShell } from "../../shell/desktop/context";
import { popoutsAvailable } from "../../shell/popout/popout";
import { useStack } from "../../shell/stack";
import { canInSpace } from "../admin/space-admin";
import { whenOverlaysClosed } from "../channel/forward/overlay-wait";
import { useMemberMenu } from "../members/member-menu";
import { useProfileSheet } from "../profile/profile-sheet";
import { CallOutput } from "./call-output";
import { streamVolumeMenu } from "./member-voice";
import {
	screenShareAvailable,
	screenShareMenu,
	toggleScreenShare,
} from "./screen-share";
import { createScreenViewer } from "./screen-viewer";
import {
	openStreamPopout,
	reportStreamView,
	withoutPoppedOut,
} from "./stream-popout";
import { callTiles } from "./tiles";
import { voiceChatAvailable } from "./voice-chat";
import { canJoinVoice } from "./voice-click";
import { closeVoicePrompt, voicePrompt } from "./voice-prompt";

export type VoiceArgs = { space?: string; channel?: string };

export type VoiceMode = "prompt" | "call";

const VOICE_COPY = {
	fallbackName: "Voice",
	empty: "This voice channel is empty. Join to get the conversation started!",
	emptyLocked: "This voice channel is empty.",
	cannotJoin: "You can't join this voice channel.",
	minimize: "Minimize call",
	close: "Close",
	joinLabel: (name: string) => `Join ${name}`,
	callLabel: "Voice call",
} as const;

const sharedFocus = <T,>(shared: boolean | undefined, value: () => T) => {
	return shared ? value() : undefined;
};

export const voiceScreen = defineContract({
	id: "voice",
	model: (args: VoiceArgs) => {
		const data = useData();
		const stack = useStack();
		const desktop = useOptionalDesktopShell();
		const [joinMuted, setJoinMuted] = createSignal(false);

		const pinned = createMemo<VoiceCall | undefined>(() => {
			const space = args.space;
			const slug = args.channel;

			if (!space || !slug) return undefined;

			const community = data.spaceByKey(space);

			const view = community
				? data.space(community).channelBySlug(slug)
				: undefined;

			return view ? { space, channel: view.space } : undefined;
		});

		const isPinned = () => {
			return !!args.channel;
		};

		const liveMode = (): VoiceMode | undefined => {
			if (isPinned()) {
				const current = pinned();

				if (!current) return undefined;

				return voice.current()?.channel === current.channel ? "call" : "prompt";
			}

			if (voicePrompt()) return "prompt";
			if (voice.current() && voice.expanded()) return "call";

			return undefined;
		};

		const liveTarget = (): VoiceCall | undefined => {
			if (isPinned()) return pinned();

			return liveMode() === "prompt" ? voicePrompt() : voice.current();
		};

		const shown = createMemo<
			{ mode: VoiceMode; target: VoiceCall } | undefined
		>((previous) => {
			const mode = liveMode();
			const target = liveTarget();

			return mode && target ? { mode, target } : previous;
		});

		const open = () => {
			return liveMode() !== undefined;
		};

		const joined = () => {
			return shown()?.mode === "call";
		};

		const target = () => {
			return shown()?.target;
		};

		const community = createMemo(() => {
			const current = target();

			return current ? data.spaceByKey(current.space) : undefined;
		});

		const channel = createMemo(() => {
			const current = target();
			const space = community();

			if (!current || !space) return undefined;

			return data.space(space).channelBySlug(skeyOf(current.channel));
		});

		const name = () => {
			return channel()?.name ?? VOICE_COPY.fallbackName;
		};

		const chatAvailable = () => {
			return voiceChatAvailable(data, community(), channel());
		};

		const chatUnread = () => {
			const current = target();
			const space = community();

			if (!current || !space) return undefined;

			return data.space(space).unread(skeyOf(current.channel));
		};

		const canJoin = () => {
			const current = channel();

			return !current || canJoinVoice(current);
		};

		const emptyText = () => {
			return canJoin() ? VOICE_COPY.empty : VOICE_COPY.emptyLocked;
		};

		const participants = () => {
			const current = target();

			return current ? voice.participants(current.channel) : [];
		};

		const tiles = (): VoiceTileData[] => {
			const current = target();

			if (!current || !joined()) return participants();

			return withoutPoppedOut(
				callTiles({
					participants: participants(),
					videos: voice.videos(),
					viewer: data.viewer.did,
					view: data.preferences.client().voiceView,
				}),
			);
		};

		const platform = usePlatform();
		const memberMenu = useMemberMenu();

		const memberMenuFor = (
			did: string,
			element: JSX.Element,
			fullscreen?: () => (() => void) | undefined,
		) => {
			const space = target()?.space;

			if (!space || platform() !== "desktop") return element;

			return memberMenu.contextMenu(
				did,
				space,
				element,
				"contents",
				fullscreen,
			);
		};

		const tileMenuFor = (
			tile: VoiceTileData,
			element: JSX.Element,
			fullscreen: () => (() => void) | undefined,
		) => {
			if (platform() !== "desktop") return element;

			if (tile.kind !== "screen") {
				return memberMenuFor(tile.id, element, fullscreen);
			}

			const menu = createMemo(() => streamVolumeMenu(data, tile.id));

			return (
				<MemberContextMenu
					name={tile.name}
					voice={menu()}
					onFullscreen={fullscreen()}
					onPopout={
						popoutsAvailable() ? () => void openStreamPopout(tile) : undefined
					}
					disabled={!menu() && !fullscreen() && !popoutsAvailable()}
					class="contents"
				>
					{element}
				</MemberContextMenu>
			);
		};

		const openMemberMenu = (did: string) => {
			const space = target()?.space;

			if (!space || platform() === "desktop") return;

			close();
			memberMenu.open(did, space);
		};

		const strip = voiceStripPrefs();
		const [stripHeight, setStripHeight] = createSignal(strip.height());

		const commitStripHeight = (height: number) => {
			setStripHeight(height);
			strip.setHeight(height);
		};

		const canManage = () => {
			return canInSpace(community(), "channel.update");
		};

		const guestTarget = () => {
			const current = liveTarget();
			const space = current ? data.spaceByKey(current.space) : undefined;

			if (!current || !space) return undefined;

			return data.space(space).isGuestChannel(current.channel)
				? current
				: undefined;
		};

		let lastGuest: VoiceCall | undefined;

		createEffect(() => {
			const guest = guestTarget();

			if (guest) {
				lastGuest = guest;

				return;
			}

			const gone = lastGuest;

			if (!gone) return;

			lastGuest = undefined;

			const space = data.spaceByKey(gone.space);

			const listed =
				!!space && !!data.space(space).channelBySlug(skeyOf(gone.channel));

			if (listed) return;

			untrack(() => {
				if (voicePrompt()?.channel === gone.channel) closeVoicePrompt();

				const top = stack.top();

				if (
					isPinned() &&
					top?.kind === "chat" &&
					top.space === gone.space &&
					top.channel === skeyOf(gone.channel)
				) {
					stack.pop();
				}
			});
		});

		const profileSheet = useProfileSheet();

		const openParticipant = (did: string) => {
			return profileSheet.open(did, target()?.space);
		};

		const close = () => {
			return batch(() => {
				closeVoicePrompt();
				voice.collapse();
			});
		};

		const join = () => {
			const current = isPinned() ? pinned() : voicePrompt();

			if (!current || !canJoin()) return;

			batch(() => {
				voice.join(current, { muted: joinMuted() });
				closeVoicePrompt();
				setJoinMuted(false);
			});
		};

		const leave = () => {
			return voice.leave();
		};

		const afterClose = (run: (current: VoiceCall) => void) => {
			const current = target();

			if (!current) return;

			close();
			void whenOverlaysClosed().then(() => run(current));
		};

		const chatOpen = () => {
			return desktop ? desktop.voiceChatOpen() && chatAvailable() : undefined;
		};

		const openChat = () => {
			if (!chatAvailable()) return;

			if (isPinned() && desktop) {
				desktop.setVoiceChatOpen(!desktop.voiceChatOpen());

				return;
			}

			afterClose((current) =>
				stack.push({
					kind: "chat",
					channelType: VOICE_CHANNEL,
					space: current.space,
					channel: skeyOf(current.channel),
				}),
			);
		};

		const openSettings = () => {
			return afterClose((current) =>
				stack.push({
					kind: "admin",
					space: current.space,
					page: "channel",
					id: skeyOf(current.channel),
				}),
			);
		};

		return {
			open,
			pinned,
			chatOpen,
			chatAvailable,
			chatUnread,
			joined,
			name,
			participants,
			openParticipant,
			memberMenuFor,
			tileMenuFor,
			openMemberMenu,
			mobile: () => platform() !== "desktop",
			tiles,
			stripHeight,
			setStripHeight,
			commitStripHeight,
			stripHidden: strip.hidden,
			setStripHidden: strip.setHidden,
			canManage,
			joinMuted,
			setJoinMuted,
			canJoin,
			emptyText,
			close,
			join,
			leave,
			openChat,
			openSettings,
			label: () =>
				joined() ? VOICE_COPY.callLabel : VOICE_COPY.joinLabel(name()),
		};
	},
	slots: {
		Header: slot((m, p: { platform?: "mobile" | "desktop" }) => (
			<Show
				when={p.platform === "desktop"}
				fallback={
					<VoiceSheetHeader
						title={m.name()}
						closeLabel={m.joined() ? VOICE_COPY.minimize : VOICE_COPY.close}
						onClose={m.close}
						onOpenSettings={m.canManage() ? m.openSettings : undefined}
					/>
				}
			>
				<ChannelHeader
					platform="desktop"
					name={m.name()}
					icon={<VolumeSmallIcon />}
					actions={
						<Show when={m.chatAvailable()}>
							<IconButton
								variant="ghost"
								size="md"
								label={m.chatOpen() ? "Close chat" : "Open chat"}
								aria-pressed={!!m.chatOpen()}
								icon={<ChatRoundDotsIcon />}
								onClick={m.openChat}
							/>
						</Show>
					}
				/>
			</Show>
		)),
		Roster: slot((m) => (
			<VoiceJoinRoster
				channelName={m.name()}
				participants={m.participants()}
				onOpenParticipant={m.openParticipant}
				onParticipantMenu={m.openMemberMenu}
				participantMenu={(participant, row) =>
					m.memberMenuFor(participant.id, row)
				}
				emptyText={m.emptyText()}
			/>
		)),
		DesktopJoin: slot((m) => (
			<VoiceJoinPrompt
				channelName={m.name()}
				participants={m.participants()}
				emptyText={m.emptyText()}
				joinDisabled={!m.canJoin()}
				joinDisabledReason={VOICE_COPY.cannotJoin}
				onJoin={m.join}
			/>
		)),
		JoinActions: slot((m) => (
			<VoiceJoinActions
				joinMuted={m.joinMuted()}
				onJoinMutedChange={(next) => {
					m.setJoinMuted(next);
					voice.cue(next ? "mute" : "unmute");
				}}
				onJoin={m.join}
				joinDisabled={!m.canJoin()}
				joinDisabledReason={VOICE_COPY.cannotJoin}
				onOpenChat={m.openChat}
				chatAvailable={m.chatAvailable()}
				chatOpen={m.pinned() ? m.chatOpen() : undefined}
				chatUnread={m.chatUnread()?.hasUnread}
				chatMentions={m.chatUnread()?.mentions || undefined}
			/>
		)),
		Stage: slot((m, p: { portrait?: boolean; shareFocus?: boolean }) => {
			const viewer = createScreenViewer({
				tiles: m.tiles,
				enabled: m.mobile,
				report: (key, view) => reportStreamView("inline", key, view),
			});

			return (
				<div data-voice-stage="" class="min-h-0 flex-1">
					<VoiceGrid
						tiles={m.tiles()}
						portrait={p.portrait ?? true}
						focusedKey={sharedFocus(p.shareFocus, voice.focusedKey)}
						onFocusChange={sharedFocus(p.shareFocus, () => voice.setFocusedKey)}
						tileMenu={m.tileMenuFor}
						showFullscreenControl={!m.mobile()}
						onTileMenu={
							m.mobile() ? (tile) => m.openMemberMenu(tile.id) : undefined
						}
						stripHeight={m.stripHeight()}
						onStripHeightChange={m.setStripHeight}
						onStripHeightCommit={m.commitStripHeight}
						stripHidden={m.stripHidden()}
						onStripHiddenChange={m.setStripHidden}
						onOpenScreen={viewer.onOpenScreen()}
						onVideoSize={viewer.onVideoSize}
					/>
					<viewer.View />
				</div>
			);
		}),
		Controls: slot((m, p: { size?: CallControlSize }) => (
			<CallControls
				size={p.size}
				muted={voice.muted()}
				micMissing={voice.micMissing()}
				micDenied={voice.micDenied()}
				listenDenied={voice.listenDenied()}
				cameraDenied={voice.cameraDenied()}
				screenshareDenied={voice.screenshareDenied()}
				deafened={voice.deafened()}
				cameraOn={voice.camera()}
				cameraPending={voice.cameraPending()}
				screenSharing={voice.screenSharing()}
				onToggleCamera={voice.toggleCamera}
				onToggleScreenShare={
					screenShareAvailable() ? () => void toggleScreenShare() : undefined
				}
				screenShareMenu={screenShareAvailable() ? screenShareMenu() : undefined}
				onToggleMute={voice.toggleMute}
				onToggleDeafen={voice.toggleDeafen}
				output={<CallOutput size={p.size} />}
				onOpenChat={m.openChat}
				chatAvailable={m.chatAvailable()}
				chatOpen={m.pinned() ? m.chatOpen() : undefined}
				chatUnread={m.chatUnread()?.hasUnread}
				chatMentions={m.chatUnread()?.mentions || undefined}
				onLeave={m.leave}
			/>
		)),
	},
});
