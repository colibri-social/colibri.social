import type {
	ChannelView,
	Did,
	Presence,
	SpaceRef,
	VoiceState,
} from "@colibri-social/sdk";
import { createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import type { ProfileTheme } from "./source";
import { createVoice } from "./voice";
import type {
	VoiceConnection,
	VoiceConnectionMonitor,
	VoiceEndReason,
	VoiceModeration,
	VoiceMoveDestination,
	VoiceMoveNotice,
	VoicePermissions,
	VoiceSession,
	VoiceVideo,
} from "./voice/types";
import type { VoiceSound } from "./voice-sounds";

const VIEWER = "did:plc:viewer" as Did;
const SPACE = "did:plc:space";
const LOUNGE = `at://${SPACE}/space/social.colibri.beta.channel.voice/lounge`;
const STANDUP = `at://${SPACE}/space/social.colibri.beta.channel.voice/standup`;

const setup = (theme?: ProfileTheme, systemMuteTone = false) => {
	const sent: (VoiceState | undefined)[] = [];
	const presence = new Map<string, Presence>();
	const [version, setVersion] = createSignal(0);

	const bump = () => {
		return setVersion((value) => value + 1);
	};

	const setVoice = vi.fn(async (state: VoiceState | undefined) => {
		sent.push(state);

		const next: Presence = { onlineState: "online" };

		if (state) next.voice = state;

		presence.set(VIEWER, next);
		bump();

		return next;
	});

	const played: VoiceSound[] = [];

	const { controller, connect } = createVoice(
		(sound) => played.push(sound),
		undefined,
		undefined,
		() => systemMuteTone,
	);

	connect({
		communities: { value: () => [], loading: () => false },
		space: () => {
			throw new Error("unused");
		},
		viewer: {
			did: VIEWER,
			handle: "viewer.test",
			displayName: "Viewer",
			theme,
		},
		presenceOf: (did: Did) => {
			version();

			return presence.get(did);
		},
		inVoice: (channel: string) =>
			version() >= 0 &&
			[...presence.entries()]
				.filter(([, value]) => value.voice?.channel === channel)
				.map(([did]) => did as Did),
		isSpeaking: () => false,
		setVoice,
	} as unknown as Parameters<typeof connect>[0]);

	const setPresence = (did: Did, voice: VoiceState) => {
		presence.set(did, { onlineState: "online", voice });
		bump();
	};

	return { voice: controller, sent, setVoice, played, setPresence };
};

describe("voice activity", () => {
	it("reports whether anyone is in the given channels", () => {
		const { voice, setPresence } = setup();

		expect(voice.activityIn([LOUNGE, STANDUP])).toBeUndefined();
		setPresence(VIEWER, { channel: STANDUP as SpaceRef });
		expect(voice.activityIn([LOUNGE])).toBeUndefined();
		expect(voice.activityIn([LOUNGE, STANDUP])).toBe("voice");
	});

	it("reports a screen share in any of the given channels", () => {
		const { voice, setPresence } = setup();

		setPresence(VIEWER, { channel: LOUNGE as SpaceRef });

		setPresence("did:plc:sharer" as Did, {
			channel: STANDUP as SpaceRef,
			screen: true,
		});

		expect(voice.activityIn([LOUNGE])).toBe("voice");
		expect(voice.activityIn([LOUNGE, STANDUP])).toBe("screen");
	});
});

describe("voice", () => {
	it("joins expanded and publishes the viewer's voice state", () => {
		const { voice, sent } = setup();

		voice.join({ space: SPACE, channel: LOUNGE });
		expect(voice.current()).toEqual({ space: SPACE, channel: LOUNGE });
		expect(voice.expanded()).toBe(true);

		expect(sent.at(-1)).toEqual({
			channel: LOUNGE,
			muted: undefined,
			deafened: undefined,
		});
	});

	it("joins muted when asked", () => {
		const { voice, sent } = setup();

		voice.join({ space: SPACE, channel: LOUNGE }, { muted: true });
		expect(voice.muted()).toBe(true);
		expect(sent.at(-1)?.muted).toBe(true);
	});

	it("treats deafen as mute and restores the previous mic on undeafen", () => {
		const { voice, sent } = setup();

		voice.join({ space: SPACE, channel: LOUNGE });
		voice.toggleDeafen();
		expect(voice.deafened()).toBe(true);
		expect(voice.muted()).toBe(true);
		expect(sent.at(-1)).toMatchObject({ muted: true, deafened: true });
		voice.toggleDeafen();
		expect(voice.deafened()).toBe(false);
		expect(voice.muted()).toBe(false);
	});

	it("unmuting while deafened clears both", () => {
		const { voice } = setup();

		voice.join({ space: SPACE, channel: LOUNGE });
		voice.toggleDeafen();
		voice.toggleMute();
		expect(voice.deafened()).toBe(false);
		expect(voice.muted()).toBe(false);
	});

	it("switches the call when joining another channel", () => {
		const { voice, sent } = setup();

		voice.join({ space: SPACE, channel: LOUNGE });
		voice.toggleCamera();
		voice.collapse();
		voice.join({ space: SPACE, channel: STANDUP });
		expect(voice.current()?.channel).toBe(STANDUP);
		expect(voice.camera()).toBe(false);
		expect(voice.expanded()).toBe(true);
		expect(sent.at(-1)?.channel).toBe(STANDUP);
	});

	it("re-joining the current channel only expands", () => {
		const { voice, setVoice } = setup();

		voice.join({ space: SPACE, channel: LOUNGE });
		voice.collapse();
		voice.join({ space: SPACE, channel: LOUNGE });
		expect(voice.expanded()).toBe(true);
		expect(setVoice).toHaveBeenCalledTimes(1);
	});

	it("leaves, clears local state and the published voice state", () => {
		const { voice, sent } = setup();

		voice.join({ space: SPACE, channel: LOUNGE });
		voice.toggleCamera();
		voice.leave();
		expect(voice.current()).toBeUndefined();
		expect(voice.expanded()).toBe(false);
		expect(voice.camera()).toBe(false);
		expect(sent.at(-1)).toBeUndefined();
	});

	it("only expands and toggles the camera during a call", () => {
		const { voice } = setup();

		voice.expand();
		voice.toggleCamera();
		expect(voice.expanded()).toBe(false);
		expect(voice.camera()).toBe(false);
	});

	it("lists the viewer once they are in the channel", async () => {
		const { voice } = setup();

		voice.join({ space: SPACE, channel: LOUNGE });
		await Promise.resolve();

		expect(voice.participants(LOUNGE).map((person) => person.id)).toEqual([
			VIEWER,
		]);

		expect(voice.participants(STANDUP)).toEqual([]);
	});

	it("fills a participant's tile with their banner colors", async () => {
		const cases: [ProfileTheme | undefined, string | undefined][] = [
			[{ bannerColor: "#336699" }, "#336699"],
			[
				{ gradient: { primary: "#112233", secondary: "#445566" } },
				"linear-gradient(135deg, #112233, #445566)",
			],
			[undefined, undefined],
		];

		for (const [theme, fill] of cases) {
			const { voice } = setup(theme);

			voice.join({ space: SPACE, channel: LOUNGE });
			await Promise.resolve();
			expect(voice.participants(LOUNGE)[0]?.bannerFill).toBe(fill);
			voice.leave();
		}
	});

	it("marks only participants sharing their screen as streaming, joined or not", () => {
		const { voice, setPresence } = setup();
		const alice = "did:plc:alice" as Did;
		const bob = "did:plc:bob" as Did;
		const carol = "did:plc:carol" as Did;

		setPresence(alice, {
			channel: STANDUP as VoiceState["channel"],
			camera: true,
		});

		setPresence(bob, {
			channel: STANDUP as VoiceState["channel"],
			screen: true,
		});

		setPresence(carol, { channel: STANDUP as VoiceState["channel"] });

		expect(
			voice
				.participants(STANDUP)
				.map((person) => [person.id, person.streaming]),
		).toEqual([
			[alice, undefined],
			[bob, true],
			[carol, undefined],
		]);
	});

	it("plays the call sounds for the viewer's own actions", () => {
		const { voice, played } = setup();

		voice.toggleMute();
		expect(played).toEqual(["mute"]);
		played.length = 0;
		voice.join({ space: SPACE, channel: LOUNGE });
		voice.toggleMute();
		voice.toggleMute();
		voice.toggleDeafen();
		voice.toggleDeafen();
		voice.toggleCamera();
		voice.toggleCamera();
		voice.leave();

		expect(played).toEqual([
			"join",
			"unmute",
			"mute",
			"deafen",
			"undeafen",
			"camOn",
			"camOff",
			"leave",
		]);
	});

	it("leaves in-call mute feedback to the system tone where CallKit plays one", () => {
		const { voice, played } = setup(undefined, true);

		voice.toggleMute();
		expect(played).toEqual(["mute"]);
		played.length = 0;
		voice.join({ space: SPACE, channel: LOUNGE });
		voice.toggleMute();
		voice.toggleMute();
		voice.toggleDeafen();
		voice.leave();

		expect(played).toEqual(["join", "deafen", "leave"]);
	});

	it("plays mute and deafen sounds without a call and publishes nothing", () => {
		const { voice, played, sent } = setup();

		voice.toggleMute();
		voice.toggleMute();
		voice.toggleDeafen();
		voice.toggleDeafen();
		voice.cue("mute");
		expect(played).toEqual(["mute", "unmute", "deafen", "undeafen", "mute"]);
		expect(sent).toEqual([]);
		voice.toggleCamera();
		expect(played).toHaveLength(5);
	});
});

const fakeMonitor = () => {
	const [connection, setConnection] = createSignal<VoiceConnection>({
		state: "disconnected",
		quality: "unknown",
		latency: null,
	});

	const [speakers, setSpeakers] = createSignal<ReadonlySet<string>>(new Set());
	const [videos, setVideos] = createSignal<readonly VoiceVideo[]>([]);

	const [moderation, setModeration] = createSignal<
		Record<string, VoiceModeration>
	>({});

	let endedListener: ((reason: VoiceEndReason) => void) | undefined;

	let movedListener:
		| ((channel: string, destination?: VoiceMoveDestination) => void)
		| undefined;

	let cameraResult = true;

	const [permissions, setPermissions] = createSignal<VoicePermissions>(
		new Set([
			"voice.speak",
			"voice.listen",
			"voice.camera",
			"voice.screenshare",
			"voice.chat",
		]),
	);

	const [screenSharing, setScreenSharing] = createSignal(false);
	const [micAvailable, setMicAvailable] = createSignal(true);
	let screenShareListener: ((sharing: boolean) => void) | undefined;
	let micListener: ((available: boolean) => void) | undefined;

	const monitor = {
		connection,
		start: vi.fn((session?: VoiceSession) => {
			if (session) setConnection({ ...connection(), state: "connecting" });
		}),
		stop: vi.fn(),
		setMuted: vi.fn(),
		setDeafened: vi.fn(),
		setCamera: vi.fn(async (on: boolean) => on && cameraResult),
		shareScreen: vi.fn(async () => {
			setScreenSharing(true);
			screenShareListener?.(true);

			return true;
		}),
		stopScreen: vi.fn(() => {
			setScreenSharing(false);
			screenShareListener?.(false);
		}),
		applyScreenQuality: vi.fn(),
		screenSharing,
		micAvailable,
		onMicAvailable: (listener: (available: boolean) => void) => {
			micListener = listener;

			return () => {
				micListener = undefined;
			};
		},
		onScreenShare: (listener: (sharing: boolean) => void) => {
			screenShareListener = listener;

			return () => {
				screenShareListener = undefined;
			};
		},
		speakers,
		videos,
		moderation,
		permissions,
		onEnded: (listener: (reason: VoiceEndReason) => void) => {
			endedListener = listener;

			return () => {
				endedListener = undefined;
			};
		},
		onMoved: (
			listener: (channel: string, destination?: VoiceMoveDestination) => void,
		) => {
			movedListener = listener;

			return () => {
				movedListener = undefined;
			};
		},
	} satisfies VoiceConnectionMonitor;

	return {
		monitor,
		setMicAvailable: (available: boolean) => {
			setMicAvailable(available);
			micListener?.(available);
		},
		setSpeakers,
		setVideos,
		setModeration,
		end: (reason: VoiceEndReason) => endedListener?.(reason),
		move: (channel: string, destination?: VoiceMoveDestination) =>
			movedListener?.(channel, destination),
		setPermissions: (keys: string[]) =>
			setPermissions(new Set(keys) as VoicePermissions),
		peerScreen: (sharing: boolean) => screenShareListener?.(sharing),
		failCamera: () => {
			cameraResult = false;
		},
	};
};

const setupWithMonitor = () => {
	const fake = fakeMonitor();
	const notices: string[] = [];
	const retries: (() => void)[] = [];
	const sent: (VoiceState | undefined)[] = [];
	const presence = new Map<string, Presence>();
	const [version, setVersion] = createSignal(0);
	const played: VoiceSound[] = [];

	const { controller, connect } = createVoice(
		(sound) => played.push(sound),
		() => fake.monitor,
		(key, retry) => {
			notices.push(key);

			if (retry) retries.push(retry);
		},
	);

	connect({
		communities: { value: () => [], loading: () => false },
		space: () => {
			throw new Error("unused");
		},
		viewer: { did: VIEWER, handle: "viewer.test", displayName: "Viewer" },
		presenceOf: (did: Did) => {
			version();

			return presence.get(did);
		},
		inVoice: (channel: string) =>
			version() >= 0 &&
			[...presence.entries()]
				.filter(([, value]) => value.voice?.channel === channel)
				.map(([did]) => did as Did),
		isSpeaking: () => true,
		setVoice: async (state: VoiceState | undefined) => {
			sent.push(state);

			const next: Presence = { onlineState: "online" };

			if (state) next.voice = state;

			presence.set(VIEWER, next);
			setVersion((value) => value + 1);

			return next;
		},
	} as unknown as Parameters<typeof connect>[0]);

	return { voice: controller, fake, notices, retries, sent, played };
};

describe("voice with a media engine", () => {
	it("starts the engine with the viewer's mute state", () => {
		const { voice, fake } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE }, { muted: true });

		expect(fake.monitor.start).toHaveBeenCalledWith({
			channel: LOUNGE,
			muted: true,
			deafened: false,
		});
	});

	it("shows the viewer muted when the call has no microphone", () => {
		const { voice, fake, sent } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });
		expect(voice.muted()).toBe(false);
		fake.setMicAvailable(false);
		expect(voice.muted()).toBe(true);
		expect(sent.at(-1)).toEqual({ channel: LOUNGE, muted: true });
		voice.toggleMute();
		expect(voice.muted()).toBe(true);
		voice.leave();
		expect(voice.muted()).toBe(false);
	});

	it("passes mute and deafen changes to the engine", () => {
		const { voice, fake } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });
		voice.toggleDeafen();
		expect(fake.monitor.setDeafened).toHaveBeenLastCalledWith(true);
		expect(fake.monitor.setMuted).toHaveBeenLastCalledWith(true);
		voice.toggleMute();
		expect(fake.monitor.setDeafened).toHaveBeenLastCalledWith(false);
		expect(fake.monitor.setMuted).toHaveBeenLastCalledWith(false);
	});

	it("takes speaking state from the engine, only for the joined call", async () => {
		const { voice, fake } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });
		await Promise.resolve();
		expect(voice.participants(LOUNGE)[0]?.speaking).toBe(false);
		fake.setSpeakers(new Set([VIEWER]));
		expect(voice.participants(LOUNGE)[0]?.speaking).toBe(true);
	});

	it("takes streaming from the engine's videos, only for the joined call", async () => {
		const { voice, fake } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });
		await Promise.resolve();
		expect(voice.participants(LOUNGE)[0]?.streaming).toBeUndefined();
		fake.setVideos([{ did: VIEWER, source: "cam", stream: {} as MediaStream }]);
		expect(voice.participants(LOUNGE)[0]?.streaming).toBeUndefined();

		fake.setVideos([
			{ did: VIEWER, source: "cam", stream: {} as MediaStream },
			{ did: VIEWER, source: "screen", stream: {} as MediaStream },
		]);

		expect(voice.participants(LOUNGE)[0]?.streaming).toBe(true);
		voice.leave();
		expect(voice.participants(LOUNGE)).toEqual([]);
	});

	it("counts the viewer's own share as screen activity", async () => {
		const { voice, fake } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });
		await Promise.resolve();
		expect(voice.activityIn([LOUNGE])).toBe("voice");

		fake.setVideos([
			{ did: VIEWER, source: "screen", stream: {} as MediaStream },
		]);

		expect(voice.activityIn([LOUNGE])).toBe("screen");
		voice.leave();
		expect(voice.activityIn([LOUNGE])).toBeUndefined();
	});

	it("keeps the viewer muted while a moderator has them muted", () => {
		const { voice, fake, notices, played } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE }, { muted: true });

		fake.setModeration({
			[VIEWER]: { serverMuted: true, serverDeafened: false },
		});

		played.length = 0;
		voice.toggleMute();
		expect(voice.muted()).toBe(true);
		expect(notices).toEqual(["serverMuted"]);
		expect(played).toEqual([]);
		expect(voice.moderationOf(VIEWER).serverMuted).toBe(true);
	});

	it("leaves and tells the viewer when the engine ends the call", () => {
		const { voice, fake, notices, sent, played } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });
		played.length = 0;
		fake.end("moderator");
		expect(voice.current()).toBeUndefined();
		expect(notices).toEqual(["moderator"]);
		expect(played).toEqual(["leave"]);
		expect(sent.at(-1)).toBeUndefined();
	});

	it("offers a retry that rejoins the call when every voice node failed", () => {
		const { voice, fake, notices, retries } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE }, { muted: true });
		fake.end("nodesDown");
		expect(voice.current()).toBeUndefined();
		expect(notices).toEqual(["nodesDown"]);
		expect(retries).toHaveLength(1);
		fake.monitor.start.mockClear();
		retries[0]?.();
		expect(voice.current()).toEqual({ space: SPACE, channel: LOUNGE });

		expect(fake.monitor.start).toHaveBeenCalledWith({
			channel: LOUNGE,
			muted: true,
			deafened: false,
		});
	});

	it("offers no retry for other endings", () => {
		const { fake, voice, retries } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });
		fake.end("failed");
		expect(retries).toEqual([]);
	});

	it("rejoins the destination when a moderator moves the viewer", () => {
		const { voice, fake, notices, sent, played } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE }, { muted: true });
		played.length = 0;
		fake.move(STANDUP);
		expect(voice.current()).toEqual({ space: SPACE, channel: STANDUP });

		expect(fake.monitor.start).toHaveBeenLastCalledWith({
			channel: STANDUP,
			muted: true,
			deafened: false,
		});

		expect(notices).toEqual(["moved"]);
		expect(played).toEqual(["join"]);

		expect(sent.at(-1)).toEqual({
			channel: STANDUP,
			muted: true,
			deafened: undefined,
		});
	});

	it("ignores a move while the viewer is not in a call", () => {
		const { voice, fake, notices } = setupWithMonitor();

		fake.move(STANDUP);
		expect(voice.current()).toBeUndefined();
		expect(notices).toEqual([]);
	});

	it("turns the camera back off when the engine can't start it", async () => {
		const { voice, fake } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });
		fake.failCamera();
		voice.toggleCamera();
		expect(voice.camera()).toBe(true);
		await vi.waitFor(() => expect(voice.camera()).toBe(false));
		expect(fake.monitor.setCamera).toHaveBeenCalledWith(true);
	});

	it("ignores camera toggles while the camera is starting", async () => {
		const { voice, fake } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });

		let finish: (on: boolean) => void = () => {};

		fake.monitor.setCamera.mockImplementationOnce(
			() =>
				new Promise<boolean>((resolve) => {
					finish = resolve;
				}),
		);

		voice.toggleCamera();
		expect(voice.camera()).toBe(true);
		expect(voice.cameraPending()).toBe(true);
		voice.toggleCamera();
		expect(voice.camera()).toBe(true);
		expect(fake.monitor.setCamera).toHaveBeenCalledTimes(1);
		finish(true);
		await vi.waitFor(() => expect(voice.cameraPending()).toBe(false));
		expect(voice.camera()).toBe(true);
		voice.toggleCamera();
		expect(voice.camera()).toBe(false);
		expect(voice.cameraPending()).toBe(false);
		expect(fake.monitor.setCamera).toHaveBeenLastCalledWith(false);
	});

	it("clears the pending camera when the call ends", () => {
		const { voice, fake } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });

		fake.monitor.setCamera.mockImplementationOnce(
			() => new Promise<boolean>(() => {}),
		);

		voice.toggleCamera();
		expect(voice.cameraPending()).toBe(true);
		voice.leave();
		expect(voice.cameraPending()).toBe(false);
	});

	it("shares the screen during a call and plays the share sounds", async () => {
		const { voice, fake, played } = setupWithMonitor();

		const capture = {
			video: { stop: vi.fn() } as unknown as MediaStreamTrack,
			audio: null,
			release: vi.fn(),
		};

		const quality = { resolution: "1080", framerate: 30 } as const;

		expect(await voice.shareScreen(capture, quality)).toBe(false);
		expect(capture.release).toHaveBeenCalledOnce();
		voice.join({ space: SPACE, channel: LOUNGE });
		played.length = 0;
		expect(await voice.shareScreen(capture, quality)).toBe(true);
		expect(fake.monitor.shareScreen).toHaveBeenCalledWith(capture, quality);
		expect(voice.screenSharing()).toBe(true);
		voice.applyScreenQuality({ resolution: "720", framerate: 15 });

		expect(fake.monitor.applyScreenQuality).toHaveBeenCalledWith({
			resolution: "720",
			framerate: 15,
		});

		voice.stopScreenShare();
		expect(voice.screenSharing()).toBe(false);
		expect(played).toEqual(["screenShared", "screenUnshared"]);
	});

	it("plays the share sounds when someone else shares", () => {
		const { voice, fake, played } = setupWithMonitor();

		fake.peerScreen(true);
		expect(played).toEqual([]);
		voice.join({ space: SPACE, channel: LOUNGE });
		played.length = 0;
		fake.peerScreen(true);
		fake.peerScreen(false);
		expect(played).toEqual(["screenShared", "screenUnshared"]);
	});

	it("stays quiet about the share when leaving the call", async () => {
		const { voice, played } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });

		await voice.shareScreen(
			{
				video: { stop: vi.fn() } as unknown as MediaStreamTrack,
				audio: null,
				release: vi.fn(),
			},
			{ resolution: "1080", framerate: 30 },
		);

		played.length = 0;
		voice.leave();
		expect(voice.screenSharing()).toBe(false);
		expect(played).toEqual(["leave"]);
	});
});

describe("call move notices", () => {
	it("passes call move notices from the connection to the app", () => {
		let emit: ((move: VoiceMoveNotice | null) => void) | undefined;

		const monitor = {
			connection: () => ({
				state: "disconnected",
				quality: "unknown",
				latency: null,
			}),
			start: () => {},
			stop: () => {},
			onMove: (listener: (move: VoiceMoveNotice | null) => void) => {
				emit = listener;

				return () => {
					emit = undefined;
				};
			},
		} as unknown as VoiceConnectionMonitor;

		const voice = createVoice(
			() => {},
			() => monitor,
		);

		const seen: (VoiceMoveNotice | null)[] = [];
		const moveNow = vi.fn();

		voice.setMoveNotifier((move) => seen.push(move));
		emit?.({ deadline: 1_000, moveNow });
		emit?.(null);

		expect(seen).toEqual([{ deadline: 1_000, moveNow }, null]);
	});
});

const HIDDEN = `at://${SPACE}/space/social.colibri.beta.channel.voice/office`;

const hiddenView = (): ChannelView => {
	return {
		space: HIDDEN as ChannelView["space"],
		type: "social.colibri.beta.channel.voice",
		name: "Mod office",
		private: true,
		viewer: { canRead: false, canPost: false },
	};
};

describe("voice permissions", () => {
	it("treats every permission as granted outside a call", () => {
		const { voice, fake } = setupWithMonitor();

		fake.setPermissions([]);
		expect(voice.micDenied()).toBe(false);
		expect(voice.cameraDenied()).toBe(false);
	});

	it("refuses denied controls with a notice and produces nothing", async () => {
		const { voice, fake, notices } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });
		fake.setPermissions(["voice.chat"]);
		expect(voice.micDenied()).toBe(true);
		expect(voice.listenDenied()).toBe(true);
		expect(voice.muted()).toBe(true);
		notices.length = 0;

		voice.toggleMute();
		voice.toggleDeafen();
		voice.toggleCamera();

		const shared = await voice.shareScreen(
			{
				video: { stop: vi.fn() } as unknown as MediaStreamTrack,
				audio: null,
				release: vi.fn(),
			},
			{ resolution: "1080", framerate: 30 },
		);

		expect(shared).toBe(false);
		expect(voice.camera()).toBe(false);
		expect(fake.monitor.setCamera).not.toHaveBeenCalled();
		expect(fake.monitor.shareScreen).not.toHaveBeenCalled();

		expect(notices).toEqual([
			"speakDenied",
			"listenDenied",
			"cameraDenied",
			"screenshareDenied",
		]);
	});

	it("keeps a moved-into channel as the guest channel until the call ends", () => {
		const { voice, fake, notices } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });
		fake.move(HIDDEN, { view: hiddenView(), after: LOUNGE });

		expect(voice.guestChannel()).toMatchObject({
			community: SPACE,
			after: LOUNGE,
			view: { name: "Mod office" },
		});

		expect(notices.at(-1)).toBe("movedPrivate");
		voice.leave();
		expect(voice.guestChannel()).toBeUndefined();
	});

	it("drops the guest channel when the call moves or ends elsewhere", () => {
		const { voice, fake } = setupWithMonitor();

		voice.join({ space: SPACE, channel: LOUNGE });
		fake.move(HIDDEN, { view: hiddenView() });
		fake.move(STANDUP);
		expect(voice.guestChannel()).toBeUndefined();
		fake.move(HIDDEN, { view: hiddenView() });
		fake.end("lost");
		expect(voice.guestChannel()).toBeUndefined();
		voice.join({ space: SPACE, channel: LOUNGE });
		fake.move(HIDDEN, { view: hiddenView() });
		voice.join({ space: SPACE, channel: STANDUP });
		expect(voice.guestChannel()).toBeUndefined();
	});
});
