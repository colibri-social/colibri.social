import {
	AUTH_SUBPROTOCOL,
	type ClientVoiceFrame,
	ColibriError,
	classifyThrown,
	closeProducerFrame,
	connectTransportFrame,
	consumeFrame,
	createLogger,
	createTransportFrame,
	decodeMediaSource,
	decodeVoiceFrame,
	encodeVoiceFrame,
	getRtpCapabilitiesFrame,
	isAppViewErrorCode,
	isColibriError,
	isServerVoiceFrame,
	isVerboseLogging,
	joinFrame,
	movedAfter,
	movedChannelView,
	produceFrame,
	resumeConsumerFrame,
	type ServerVoiceFrame,
	setConsumerPreferenceFrame,
	setSelfStateFrame,
	setSpeakingFrame,
	type TransportOptionsFrame,
	VOICE_SIGNAL_LXM,
	type VoiceMediaSource,
	type VoicePermission,
	voiceFramePermissions,
	voiceHeartbeatFrame,
} from "@colibri-social/lib";
import { Device, type types } from "mediasoup-client";
import {
	createEffect,
	createMemo,
	createRoot,
	createSignal,
	on,
} from "solid-js";
import { sameChannel } from "../channel-layout";
import {
	CAMERA_CONTENT_HINT,
	cameraEncodings,
	openCamera,
	openMicrophone,
} from "../media-devices";
import {
	SCREEN_DEGRADATION_PREFERENCE,
	type ScreenShareQuality,
	screenCodecOptions,
	screenContentHint,
	screenEncodings,
	screenEncodingTarget,
	screenSourceSize,
	screenVideoConstraints,
} from "../screen-share";
import { emitSignal } from "../signals";
import { DEFAULT_VOICE_SETTINGS, type VoiceSettings } from "../voice-settings";
import { applyAudioSink, type SinkableMediaElement } from "./audio-sink";
import {
	type CallProblem,
	type CallReporter,
	createCallHealth,
} from "./call-health";
import {
	audioAheadMs,
	readAudioDebug,
	readCandidateGathering,
	readInboundAudioLevel,
	readPlayoutTimestamp,
	readTransportDebug,
	type VoiceDebugAudio,
	type VoiceDebugScreenPlayout,
	type VoiceDebugSnapshot,
	type VoiceDebugTransport,
} from "./debug-stats";
import { pickVoiceHandler, supportsWebRtc } from "./device";
import {
	type AudioBoost,
	type BoostAudioContext,
	browserAudioContext,
	createAudioBoost,
	playAudio,
} from "./gain";
import {
	asRouterProfiles,
	browserSendCodecs,
	NO_PROFILE_SWAPS,
	type ProfileSwaps,
	profileSwapsFor,
	sendsPlainBaseline,
	withHardwareProfiles,
} from "./h264-profile";
import {
	heldLayerOf,
	INITIAL_LAYER_HOLD,
	type LayerHold,
	stepLayerHold,
} from "./layer-hold";
import {
	type ConsumerPreference,
	PREFERENCE_DEBOUNCE_MS,
	preferredLayers,
	samePreference,
	spatialLayersOf,
	type TileView,
	tileKeyFor,
} from "./layers";
import {
	INITIAL_MOTION_MODE,
	type MotionMode,
	motionMaxLevelFor,
	motionScaleFor,
	stepMotionMode,
} from "./motion-mode";
import {
	captureConstraints,
	createNoiseSuppressor,
	type NoiseSuppressor,
	type NoiseSuppressorOptions,
} from "./noise-suppressor";
import {
	applyPlayoutDelay,
	INITIAL_PLAYOUT_SYNC,
	isAudible,
	type PlayoutSync,
	stepPlayoutSync,
} from "./playout-sync";
import { createProducerRegistry } from "./producer-registry";
import {
	answerMigrationProposal,
	createVoiceRecovery,
	hostKey,
	probeRoundTrip,
	type VoiceServer,
	voiceSocketUrl,
} from "./recovery";
import {
	ENCODER_STALL_POLLS,
	framerateCapOf,
	INITIAL_SENDER_LOAD,
	NO_DEMAND,
	type SenderLoad,
	type SenderTuning,
	stepEncoderStall,
	stepSenderLoad,
	tunedEncodings,
	tuningFor,
} from "./sender-load";
import {
	ALL_VOICE_PERMISSIONS,
	DISCONNECTED,
	qualityFor,
	type ScreenCapture,
	type ServiceAuthAgent,
	type VoiceConnection,
	type VoiceConnectionMonitor,
	type VoiceEndReason,
	type VoiceModeration,
	type VoiceMovedListener,
	type VoiceMoveNotice,
	type VoiceNotice,
	type VoicePermissions,
	type VoiceSession,
	type VoiceVideo,
} from "./types";
import {
	browserEncodingProbe,
	type CodecProbe,
	forcedScreenCodec,
	pickScreenCodec,
	SCREEN_CODEC_CANDIDATES,
	SCREEN_SCALABILITY_MODE,
	SCREEN_SVC_SCALABILITY_MODE,
	type ScreenCodecChoice,
	screenBitrateCodec,
	screenCandidatesAfter,
	screenHintFor,
	sendableVideoCodecs,
	supportsSimulcast,
	type VideoEncodingProbe,
} from "./video-codec";
import {
	type ByteMark,
	latestVideoStats,
	publishVideoStats,
	readVideoStats,
	type StatsLike,
	VIDEO_STATS_INTERVAL_MS,
	type VideoStatsSample,
	type VideoStatsSource,
	withTransportStats,
} from "./video-stats";
import {
	loudnessGain,
	type ParticipantVolumes,
	playbackGain,
	playbackVolumeOf,
	type VolumeChannel,
} from "./volumes";

const log = createLogger("voice");

const STATS_INTERVAL_MS = 3_000;
const STATS_FAST_MS = 400;
const HEARTBEAT_INTERVAL_MS = 20_000;
const ICE_WATCHDOG_MS = 8_000;
const REPLY_TIMEOUT_MS = 15_000;
const VIDEO_SETTLE_MS = 300;
const TOKEN_TTL_S = 60;

const MIC_CODEC_OPTIONS = {
	opusStereo: false,
	opusFec: true,
	opusDtx: false,
	opusMaxAverageBitrate: 64_000,
	opusPtime: 10,
} as const;

const SCREEN_AUDIO_CODEC_OPTIONS = {
	opusStereo: true,
	opusFec: true,
	opusDtx: false,
	opusMaxAverageBitrate: 128_000,
} as const;

const OPEN = 1;

const DEFS = "social.colibri.beta.voice.defs#";

const QUIET_FRAMES: ReadonlySet<string> = new Set([`${DEFS}setSpeaking`]);

const NODE_FAILURE_CODES: ReadonlySet<string> = new Set([
	"InternalError",
	"VoiceUnavailable",
	"UpstreamFailure",
]);

export type VoiceSocket = {
	readonly readyState: number;
	send(data: string): void;
	close(): void;
	onopen: ((event: unknown) => void) | null;
	onmessage: ((event: { data: unknown }) => void) | null;
	onclose: ((event: { code: number; reason: string }) => void) | null;
	onerror: ((event: unknown) => void) | null;
};

export type AudioOutput = SinkableMediaElement & {
	autoplay: boolean;
	srcObject: MediaProvider | null;
	volume: number;
	muted: boolean;
	play(): Promise<void>;
	pause(): void;
};

type VoiceMedia = {
	getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
	onDeviceChange?(listener: () => void): () => void;
};

export type VoiceEngineOptions = VoiceServer & {
	agent: ServiceAuthAgent;
	viewerDid: string;
	serverFor?: (channel: string) => VoiceServer | undefined;
	settings?: () => VoiceSettings;
	volumes?: () => ParticipantVolumes;
	createSocket?: (url: string, protocols: string[]) => VoiceSocket;
	createDevice?: (handlerName?: types.BuiltinHandlerName) => types.Device;
	createAudio?: () => AudioOutput;
	createAudioContext?: () => BoostAudioContext | undefined;
	createSuppressor?: (
		track: MediaStreamTrack,
		options: NoiseSuppressorOptions,
	) => Promise<NoiseSuppressor>;
	media?: VoiceMedia;
	webRtc?: () => boolean;
	handlerName?: () => types.BuiltinHandlerName | undefined;
	probeVideoEncoding?: VideoEncodingProbe;
	screenCodec?: () => string | undefined;
	probe?: (url: string) => Promise<number | null>;
	forceRelay?: () => boolean;
	report?: CallReporter;
};

export type VoiceMove = VoiceMoveNotice;

export type VoiceEngine = {
	camera: () => boolean;
	onCameraOff: (listener: () => void) => () => void;
	onMove: (listener: (move: VoiceMove | null) => void) => () => void;
	host: () => string;
} & Required<
	Pick<
		VoiceConnectionMonitor,
		| "connection"
		| "start"
		| "stop"
		| "setMuted"
		| "setDeafened"
		| "setCamera"
		| "shareScreen"
		| "stopScreen"
		| "applyScreenQuality"
		| "reportTileView"
		| "replayAudio"
		| "screenSharing"
		| "micAvailable"
		| "onMicAvailable"
		| "onScreenShare"
		| "speakers"
		| "videos"
		| "moderation"
		| "permissions"
		| "onEnded"
		| "onMoved"
		| "onNotice"
		| "debugSnapshot"
		| "dispose"
	>
>;

type ProducerOwner = {
	did: string;
	kind: types.MediaKind;
	source: VoiceMediaSource;
};

type TunedSender = {
	source: VideoStatsSource;
	base: RTCRtpEncodingParameters[];
	scalabilityMode?: string;
	bitrateCodec?: string;
	degradation?: RTCDegradationPreference;
	load: SenderLoad;
	motion?: MotionMode;
	motionMaxLevel?: number;
	demandLayer?: number;
	stallStreak: number;
	stalled: boolean;
};

type AudioEntry = {
	el: AudioOutput;
	did: string;
	channel: VolumeChannel;
	boost: AudioBoost;
};

type Waiter = {
	resolve: (frame: ServerVoiceFrame) => void;
	reject: (reason: unknown) => void;
};

type FrameOf<T extends string> = Extract<
	ServerVoiceFrame,
	{ $type: `${typeof DEFS}${T}` }
>;

export const endReasonOf = (reason: string | undefined): VoiceEndReason => {
	if (
		reason === "moderator" ||
		reason === "superseded" ||
		reason === "channelGone" ||
		reason === "forbidden"
	) {
		return reason;
	}

	return "closed";
};

const candidateIdOf = (choice: ScreenCodecChoice): string => {
	return choice.candidate ?? choice.mimeType.toLowerCase();
};

const syncGroupFor = (owner: {
	did: string;
	source: VoiceMediaSource;
}): string => {
	return `${owner.did}|${owner.source === "screen" ? "screen" : "live"}`;
};

const browserMedia = (): VoiceMedia | undefined => {
	if (typeof navigator === "undefined" || !navigator.mediaDevices) {
		return undefined;
	}

	const devices = navigator.mediaDevices;

	return {
		getUserMedia: (constraints) => devices.getUserMedia(constraints),
		onDeviceChange: (listener) => {
			devices.addEventListener("devicechange", listener);

			return () => devices.removeEventListener("devicechange", listener);
		},
	};
};

const documentHidden = () => {
	return typeof document !== "undefined" && document.hidden;
};

const pixelRatio = () => {
	return typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
};

const isMissingDevice = (error: unknown): boolean => {
	return error instanceof DOMException && error.name === "NotFoundError";
};

const trackSettings = (
	track: MediaStreamTrack | null | undefined,
): MediaTrackSettings => {
	try {
		return track?.getSettings() ?? {};
	} catch {
		return {};
	}
};

const readRtt = async (
	transport: types.Transport | null,
): Promise<number | undefined> => {
	if (!transport) return undefined;

	try {
		const stats = await transport.getStats();
		let rtt: number | undefined;

		stats.forEach((report: { type?: string } & Record<string, unknown>) => {
			if (
				report.type === "candidate-pair" &&
				(report.nominated === true || report.selected === true) &&
				typeof report.currentRoundTripTime === "number"
			) {
				rtt = report.currentRoundTripTime;
			}
		});

		return rtt;
	} catch {
		return undefined;
	}
};

const MAX_ELSEWHERE_HOPS = 2;

const reportCallSignal: CallReporter = (signal) => {
	emitSignal(signal.name, {
		level: signal.level,
		tags: signal.tags,
		details: signal.details,
	});
};

const errorName = (error: unknown): string => {
	if (error instanceof Error && error.name) return error.name;

	return classifyThrown(error).code;
};

const toTransportOptions = (
	frame: TransportOptionsFrame,
	relayOnly = false,
): types.TransportOptions => {
	const iceServers = frame.iceServers ?? [];

	return {
		...(relayOnly ? { iceTransportPolicy: "relay" as const } : {}),
		id: frame.id,
		iceParameters: frame.iceParameters as unknown as types.IceParameters,
		iceCandidates: frame.iceCandidates as unknown as types.IceCandidate[],
		dtlsParameters: frame.dtlsParameters as unknown as types.DtlsParameters,
		...(iceServers.length > 0
			? { iceServers: iceServers as unknown as RTCIceServer[] }
			: {}),
	};
};

export const createVoiceEngine = (options: VoiceEngineOptions): VoiceEngine => {
	return createRoot((disposeRoot) => {
		const settings = options.settings ?? (() => DEFAULT_VOICE_SETTINGS);
		const volumes = options.volumes ?? (() => ({}));

		const createSocket =
			options.createSocket ??
			((url: string, protocols: string[]) =>
				new WebSocket(url, protocols) as unknown as VoiceSocket);

		const createDevice =
			options.createDevice ??
			((handlerName?: types.BuiltinHandlerName) => new Device({ handlerName }));

		const createAudio =
			options.createAudio ?? (() => new Audio() as unknown as AudioOutput);

		const createSuppressor = options.createSuppressor ?? createNoiseSuppressor;

		const createAudioContext =
			options.createAudioContext ?? browserAudioContext;

		let boostContext: BoostAudioContext | null | undefined;

		const sharedBoostContext = () => {
			if (boostContext === undefined) {
				boostContext = createAudioContext() ?? null;
			}

			return boostContext ?? undefined;
		};

		const media = options.media ?? browserMedia();
		const webRtc = options.webRtc ?? supportsWebRtc;
		const handlerName = options.handlerName ?? (() => pickVoiceHandler());

		const probeVideoEncoding =
			options.probeVideoEncoding ?? browserEncodingProbe;

		const viewer = options.viewerDid;

		const [connection, setConnection] =
			createSignal<VoiceConnection>(DISCONNECTED);

		const [speakers, setSpeakers] = createSignal<ReadonlySet<string>>(
			new Set(),
		);

		const [videoMap, setVideoMap] = createSignal<Record<string, VoiceVideo>>(
			{},
		);

		const [moderation, setModeration] = createSignal<
			Record<string, VoiceModeration>
		>({});

		const [permissions, setPermissions] = createSignal<VoicePermissions>(
			ALL_VOICE_PERMISSIONS,
		);

		const granted = (key: VoicePermission) => {
			return permissions().has(key);
		};

		const [screenSharing, setScreenSharing] = createSignal(false);
		const [camera, setCameraOn] = createSignal(false);
		const cameraOffListeners = new Set<() => void>();
		const [micAvailable, setMicAvailableSignal] = createSignal(true);
		const micListeners = new Set<(available: boolean) => void>();

		const setMicAvailable = (available: boolean) => {
			if (micAvailable() === available) return;

			setMicAvailableSignal(available);

			for (const listener of [...micListeners]) listener(available);
		};

		const endedListeners = new Set<(reason: VoiceEndReason) => void>();
		const movedListeners = new Set<VoiceMovedListener>();
		const noticeListeners = new Set<(notice: VoiceNotice) => void>();
		const screenShareListeners = new Set<(sharing: boolean) => void>();

		let session: VoiceSession | null = null;
		let ws: VoiceSocket | null = null;
		let wsHost: string | null = null;
		let server: VoiceServer = options;
		let elsewhereHops = 0;
		let joinedHops = 0;
		let switching = false;
		const moveListeners = new Set<(move: VoiceMove | null) => void>();
		const probe = options.probe ?? probeRoundTrip;

		const relayOnly = () => {
			return options.forceRelay?.() ?? false;
		};

		const emitMove = (move: VoiceMove | null) => {
			for (const listener of [...moveListeners]) listener(move);
		};

		let device: types.Device | null = null;
		let profileSwaps: ProfileSwaps = NO_PROFILE_SWAPS;
		let sendTransport: types.Transport | null = null;
		let recvTransport: types.Transport | null = null;
		let sendConnected = false;
		let transportRttAt = 0;
		let recvConnected = false;
		let sendWatchdog: ReturnType<typeof setTimeout> | null = null;
		let recvWatchdog: ReturnType<typeof setTimeout> | null = null;
		let micProducer: types.Producer | null = null;
		let camProducer: types.Producer | null = null;
		let camEndedListener: (() => void) | null = null;
		let cameraGeneration = 0;
		let pendingCameraStart: Promise<boolean> | null = null;
		let cameraIntent = 0;
		let screenProducer: types.Producer | null = null;
		let screenAudioProducer: types.Producer | null = null;
		let screenCapture: ScreenCapture | null = null;
		let screenQuality: ScreenShareQuality | null = null;
		let screenCodecProbes: readonly CodecProbe[] = [];
		let screenCandidates: readonly string[] = SCREEN_CODEC_CANDIDATES;
		let screenCandidate: string | null = null;
		let screenForced: string | null = null;
		let screenEndedListener: (() => void) | null = null;
		let micStream: MediaStream | null = null;
		let suppressor: NoiseSuppressor | null = null;
		let localSpeaking = false;
		let serverSpeakers: string[] = [];
		let ready = false;
		let mediaEpoch = 0;
		let sessionId = 0;
		let intentionalClose = false;
		let statsTimer: ReturnType<typeof setTimeout> | null = null;
		let statsGen = 0;
		let videoStatsTimer: ReturnType<typeof setTimeout> | null = null;
		const playoutSync = new Map<string, PlayoutSync>();
		const layerHolds = new Map<string, LayerHold>();
		const sentHolds = new Map<string, number | undefined>();
		let videoStatsGen = 0;
		const videoByteMarks = new Map<string, ByteMark>();
		const audioByteMarks = new Map<string, ByteMark>();
		let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
		let sendChain: Promise<void> = Promise.resolve();
		let pendingReplies: Waiter[] = [];
		let pendingVideoTeardown: Promise<void> | null = null;

		const callHealth = createCallHealth({
			report: options.report ?? reportCallSignal,
			context: () => {
				return {
					"voice.node": wsHost ? hostKey(wsHost) : "none",
					"voice.relay_only": String(relayOnly()),
					"voice.handler": handlerName() ?? "default",
				};
			},
		});

		const transportEvidence = async (
			label: "sendTransport" | "recvTransport",
			transport: types.Transport,
		) => {
			const state = transport.connectionState;

			const gathering = await transport
				.getStats()
				.then(readCandidateGathering)
				.catch(() => undefined);

			return {
				details: { transport: label, connectionState: state, ...gathering },
				tags: {
					"voice.transport": label,
					"voice.local_candidates": gathering?.local.join(",") || "none",
				},
			};
		};

		const reportTransportProblem = (
			name: CallProblem,
			label: "sendTransport" | "recvTransport",
			transport: types.Transport,
		) => {
			callHealth.problem(name, transportEvidence(label, transport));
		};

		const consumers = new Map<string, types.Consumer>();
		const audioEls = new Map<string, AudioEntry>();
		const producers = createProducerRegistry<ProducerOwner>();
		const consumersByProducer = new Map<string, string | null>();
		const ownProducers = new Set<string>();
		const tunedSenders = new Map<string, TunedSender>();
		const tileViews = new Map<string, TileView>();
		const sentPreferences = new Map<string, ConsumerPreference>();
		const receivedHeights = new Map<string, number>();
		let preferenceTimer: ReturnType<typeof setTimeout> | null = null;
		let preferencesSupported = true;

		const patchConnection = (patch: Partial<VoiceConnection>) => {
			return setConnection((current) => ({ ...current, ...patch }));
		};

		const emitEnded = (reason: VoiceEndReason) => {
			for (const listener of [...endedListeners]) listener(reason);
		};

		const notice = (value: VoiceNotice) => {
			for (const listener of [...noticeListeners]) listener(value);
		};

		const emitScreenShare = (sharing: boolean) => {
			for (const listener of [...screenShareListeners]) listener(sharing);
		};

		const recomputeSpeakers = () => {
			const others = serverSpeakers.filter((did) => did !== viewer);

			setSpeakers(new Set(localSpeaking ? [...others, viewer] : others));
		};

		const setVideo = (key: string, video: VoiceVideo | undefined) => {
			return setVideoMap((current) => {
				const next = { ...current };

				if (video) next[key] = video;
				else delete next[key];

				return next;
			});
		};

		const send = (frame: ClientVoiceFrame) => {
			if (ws?.readyState === OPEN) {
				if (!QUIET_FRAMES.has(frame.$type)) log.debug(`send ${frame.$type}`);

				ws.send(encodeVoiceFrame(frame));

				return;
			}

			log.debug(`dropped ${frame.$type}, the socket is not open`);
		};

		const sendAndWait = (
			frame: ClientVoiceFrame,
		): Promise<ServerVoiceFrame> => {
			const run = sendChain.then(
				() =>
					new Promise<ServerVoiceFrame>((resolve, reject) => {
						const timer = setTimeout(() => {
							const at = pendingReplies.indexOf(waiter);

							if (at !== -1) pendingReplies.splice(at, 1);

							reject(new ColibriError({ code: "VoiceConnectionLost" }));

							if (!session || intentionalClose) return;

							if (!ready) {
								recovery.failNode(wsHost, "timeout");

								return;
							}

							recovery.shun(wsHost);
							teardownMedia();
							recovery.scheduleReconnect();
						}, REPLY_TIMEOUT_MS);

						const waiter: Waiter = {
							resolve: (value) => {
								clearTimeout(timer);
								resolve(value);
							},
							reject: (reason) => {
								clearTimeout(timer);
								reject(reason);
							},
						};

						pendingReplies.push(waiter);
						send(frame);
					}),
			);

			sendChain = run.then(
				() => undefined,
				() => undefined,
			);

			return run;
		};

		const expectFrame = <T extends string>(
			frame: ServerVoiceFrame,
			type: T,
		): FrameOf<T> => {
			if (frame.$type !== `${DEFS}${type}`) {
				throw new ColibriError({
					code: "MalformedResponse",
					message: `expected ${type}, got ${frame.$type}`,
				});
			}

			return frame as FrameOf<T>;
		};

		const rejectAllPending = () => {
			const pending = pendingReplies;

			pendingReplies = [];
			sendChain = Promise.resolve();

			for (const waiter of pending) {
				waiter.reject(new ColibriError({ code: "VoiceConnectionLost" }));
			}
		};

		const noteSignalingLatency = (sentAt: number) => {
			if (!ready || connection().state !== "connected") return;
			if (Date.now() - transportRttAt < STATS_INTERVAL_MS * 2) return;

			const latency = Math.max(1, Math.round(performance.now() - sentAt));

			patchConnection({ quality: qualityFor(latency), latency });
		};

		const setLocalSpeaking = (speaking: boolean) => {
			if (speaking === localSpeaking) return;

			localSpeaking = speaking;
			recomputeSpeakers();

			if (ready) send(setSpeakingFrame(speaking));
		};

		const sendSelfState = () => {
			if (!ready || !session) return;

			const sentAt = performance.now();

			void sendAndWait(
				setSelfStateFrame({
					muted: session.muted || !micAvailable(),
					deafened: session.deafened,
				}),
			).then(
				() => noteSignalingLatency(sentAt),
				(error: unknown) => {
					log.debug("setSelfState failed", {
						code: classifyThrown(error).code,
					});
				},
			);
		};

		const applyAudioSettings = (entry: AudioEntry, force = false) => {
			const current = settings();

			entry.boost.apply(
				playbackGain(
					current.outputVolume,
					playbackVolumeOf(volumes(), entry.did, entry.channel),
				),
			);

			void applyAudioSink(entry.el, current.speaker, { force }).catch(
				(error: unknown) => {
					log.warn("could not route voice audio to the selected speaker", {
						code: classifyThrown(error).code,
					});
				},
			);
		};

		const reapplyAudioSettings = (force = false) => {
			for (const entry of audioEls.values()) applyAudioSettings(entry, force);
		};

		const replayAudio = () => {
			for (const { el } of audioEls.values()) {
				const source = el.srcObject;

				el.srcObject = null;
				el.srcObject = source;
				playAudio(el);
			}
		};

		const armIceWatchdog = (
			label: string,
			transport: types.Transport,
			isConnected: () => boolean,
		) => {
			return setTimeout(() => {
				if (isConnected() || transport.closed) return;

				log.warn(`${label} not connected after ${ICE_WATCHDOG_MS}ms`, {
					connectionState: transport.connectionState,
				});

				reportTransportProblem(
					"voice ice not connected",
					label === "sendTransport" ? "sendTransport" : "recvTransport",
					transport,
				);
			}, ICE_WATCHDOG_MS);
		};

		const pollQuality = async (): Promise<boolean> => {
			const rtts = (
				await Promise.all([readRtt(sendTransport), readRtt(recvTransport)])
			).filter((value): value is number => typeof value === "number");

			if (rtts.length === 0) return false;

			transportRttAt = Date.now();

			const latency = Math.round(Math.min(...rtts) * 1_000);

			patchConnection({ quality: qualityFor(latency), latency });

			return true;
		};

		const readVideoSample = async (
			read: () => Promise<StatsLike>,
			base: {
				id: string;
				direction: "send" | "recv";
				source: VideoStatsSource;
				did?: string;
				trackFps?: number;
			},
		): Promise<VideoStatsSample | undefined> => {
			try {
				const report = await read();

				const { sample, mark } = readVideoStats(
					report,
					base,
					videoByteMarks.get(base.id),
				);

				if (mark) videoByteMarks.set(base.id, mark);

				return sample;
			} catch (error) {
				log.debug("video stats unavailable", {
					code: classifyThrown(error).code,
				});

				return undefined;
			}
		};

		const withScreenDetails = (
			sample: VideoStatsSample | undefined,
		): VideoStatsSample | undefined => {
			if (!sample) return sample;

			return {
				...sample,
				...(screenQuality ? { targetFps: screenQuality.framerate } : {}),
				...(screenCodecProbes.length > 0
					? { codecProbes: screenCodecProbes }
					: {}),
				...(screenForced ? { forcedCodec: screenForced } : {}),
			};
		};

		const sampleVideo = async (): Promise<VideoStatsSample[]> => {
			const jobs: Promise<VideoStatsSample | undefined>[] = [];
			const transport = sendTransport;

			const own: [types.Producer | null, VideoStatsSource][] = [
				[camProducer, "cam"],
				[screenProducer, "screen"],
			];

			for (const [producer, source] of own) {
				if (!producer || producer.closed) continue;

				const sample = readVideoSample(
					async () =>
						withTransportStats(
							await producer.getStats(),
							transport ? () => transport.getStats() : undefined,
						),
					{
						id: producer.id,
						direction: "send",
						source,
						did: viewer,
						trackFps: trackSettings(producer.track).frameRate,
					},
				);

				jobs.push(
					source === "screen" ? sample.then(withScreenDetails) : sample,
				);
			}

			for (const consumer of consumers.values()) {
				if (consumer.kind !== "video" || consumer.closed) continue;

				const owner = producers.owner(consumer.producerId);

				jobs.push(
					readVideoSample(() => consumer.getStats(), {
						id: consumer.id,
						direction: "recv",
						source: owner?.source === "screen" ? "screen" : "cam",
						did: owner?.did,
					}),
				);
			}

			const samples = (await Promise.all(jobs)).filter(
				(sample): sample is VideoStatsSample => !!sample,
			);

			const live = new Set(samples.map((sample) => sample.id));

			for (const id of videoByteMarks.keys()) {
				if (!live.has(id)) videoByteMarks.delete(id);
			}

			return samples;
		};

		const tuningOf = (tuned: TunedSender): SenderTuning => {
			return {
				...tuningFor(tuned.load.level, tuned.base.length),
				resolutionScale: motionScaleFor(tuned.motion),
				...(tuned.demandLayer === undefined
					? {}
					: { demandLayer: tuned.demandLayer }),
			};
		};

		const applySenderTuning = (producer: types.Producer) => {
			const tuned = tunedSenders.get(producer.id);
			const sender = producer.rtpSender;

			if (!tuned || !sender) return;

			const target = tunedEncodings(tuned.base, tuningOf(tuned));

			try {
				const params = sender.getParameters() as RTCRtpSendParameters & {
					degradationPreference?: RTCDegradationPreference;
				};

				if (tuned.degradation) {
					params.degradationPreference = tuned.degradation;
				}

				params.encodings = (params.encodings ?? []).map((encoding, index) => {
					const wanted = target[index] ?? target.at(-1);

					return wanted
						? {
								...encoding,
								maxBitrate: wanted.maxBitrate,
								maxFramerate: wanted.maxFramerate,
								...(wanted.scaleResolutionDownBy === undefined
									? {}
									: {
											scaleResolutionDownBy: wanted.scaleResolutionDownBy,
										}),
								active: wanted.active,
							}
						: encoding;
				});

				void sender.setParameters(params).catch((error: unknown) => {
					log.debug("video parameters rejected", {
						source: tuned.source,
						code: classifyThrown(error).code,
					});
				});
			} catch (error) {
				log.debug("video parameters unavailable", {
					source: tuned.source,
					code: classifyThrown(error).code,
				});
			}
		};

		const tuneSenders = (samples: readonly VideoStatsSample[]) => {
			const live = new Map<string, types.Producer>();

			for (const producer of [camProducer, screenProducer]) {
				if (producer && !producer.closed) live.set(producer.id, producer);
			}

			for (const [id, tuned] of tunedSenders) {
				const producer = live.get(id);

				if (!producer) {
					tunedSenders.delete(id);

					continue;
				}

				const sample = samples.find(
					(entry) => entry.id === id && entry.direction === "send",
				);

				if (tuned.demandLayer === NO_DEMAND) {
					tuned.stallStreak = 0;

					continue;
				}

				if (tuned.source === "screen" && !tuned.stalled) {
					tuned.stallStreak = stepEncoderStall(tuned.stallStreak, sample);

					if (tuned.stallStreak >= ENCODER_STALL_POLLS) {
						tuned.stalled = true;

						log.warn("the screen encoder sent no frames", {
							codec: sample?.codec,
							layers: tuned.scalabilityMode ?? "none",
							hint: producer.track?.contentHint,
						});

						callHealth.problem("screen encoder no frames", {
							details: {
								codec: sample?.codec,
								layers: tuned.scalabilityMode ?? "none",
								implementation: sample?.implementation,
							},
							tags: { "screen.capture": screenCapture?.origin ?? "browser" },
						});

						void fallBackScreenCodec(id);
					}
				}

				const applied = tunedEncodings(tuned.base, tuningOf(tuned));

				const next = stepSenderLoad(
					tuned.load,
					sample,
					tuned.base.length,
					framerateCapOf(applied),
				);

				const moved = next.level !== tuned.load.level;

				const motion = tuned.motion
					? stepMotionMode(tuned.motion, sample, tuned.motionMaxLevel)
					: undefined;

				const rescaled = motion?.level !== tuned.motion?.level;

				tuned.load = next;
				tuned.motion = motion;

				if (moved) {
					log.info("adjusted the video for the encoder load", {
						source: tuned.source,
						level: next.level,
					});
				}

				if (rescaled) {
					log.info("adjusted the screen resolution for motion", {
						level: motion?.level,
						disabled: motion?.disabled,
						qp: sample?.qp,
					});
				}

				if (moved || rescaled) applySenderTuning(producer);
			}
		};

		const applyProducerDemand = (producerId: string, demandLayer: number) => {
			const tuned = tunedSenders.get(producerId);

			const producer = [camProducer, screenProducer].find(
				(entry) => entry?.id === producerId && !entry.closed,
			);

			if (!tuned || !producer || tuned.demandLayer === demandLayer) return;

			tuned.demandLayer = demandLayer;

			log.debug("viewers changed the layers they watch", {
				source: tuned.source,
				layer: demandLayer,
			});

			applySenderTuning(producer);
		};

		const trackSender = (
			producer: types.Producer,
			sender: Omit<TunedSender, "load" | "stallStreak" | "stalled">,
		) => {
			tunedSenders.set(producer.id, {
				...sender,
				load: { ...INITIAL_SENDER_LOAD },
				stallStreak: 0,
				stalled: false,
			});
		};

		const produceLayered = async (
			transport: types.Transport,
			produce: Omit<types.ProducerOptions, "encodings">,
			layered: RTCRtpEncodingParameters[],
			single: RTCRtpEncodingParameters[],
		): Promise<{
			producer: types.Producer;
			encodings: RTCRtpEncodingParameters[];
		}> => {
			try {
				const producer = await transport.produce({
					...produce,
					encodings: layered,
				});

				return { producer, encodings: layered };
			} catch (error) {
				const code = classifyThrown(error).code;
				const sameLayers = JSON.stringify(layered) === JSON.stringify(single);

				if (sameLayers || code === "VoiceConnectionLost") throw error;

				log.info("layered video was rejected, sending one layer", {
					code,
				});

				const producer = await transport.produce({
					...produce,
					encodings: single,
				});

				return { producer, encodings: single };
			}
		};

		const sendPreference = (
			consumerId: string,
			preference: ConsumerPreference,
		) => {
			const epoch = mediaEpoch;

			sentPreferences.set(consumerId, preference);

			void sendAndWait(
				setConsumerPreferenceFrame({ consumerId, ...preference }),
			).catch((error: unknown) => {
				const code = classifyThrown(error).code;

				if (mediaEpoch !== epoch) return;

				if (sentPreferences.get(consumerId) === preference) {
					sentPreferences.delete(consumerId);
				}

				if (code === "InvalidFrame" || code === "InvalidRequest") {
					if (!preferencesSupported) return;

					preferencesSupported = false;

					log.info("the voice server does not take layer preferences", {
						code,
					});

					return;
				}

				log.debug("setConsumerPreference failed", { code });
			});
		};

		const flushPreferences = () => {
			if (!ready || !preferencesSupported || tileViews.size === 0) return;

			const hidden = documentHidden();
			const ratio = pixelRatio();

			for (const consumer of consumers.values()) {
				if (consumer.kind !== "video" || consumer.closed) continue;

				const owner = producers.owner(consumer.producerId);

				if (!owner) continue;

				const source = owner.source === "screen" ? "screen" : "cam";
				const view = tileViews.get(tileKeyFor({ did: owner.did, source }));

				if (!view) continue;

				const sent = sentPreferences.get(consumer.id);
				const height = receivedHeights.get(consumer.id);
				const fresh = !sent?.paused;

				const preference = preferredLayers(view, {
					source,
					spatialLayers: spatialLayersOf(
						consumer.rtpParameters?.encodings?.[0]?.scalabilityMode,
						source,
					),
					documentHidden: hidden,
					pixelRatio: ratio,
					...(fresh && height ? { receivedHeight: height } : {}),
					...(sent && fresh ? { receivedLayer: sent.spatialLayer } : {}),
				});

				const held = heldLayerOf(layerHolds.get(consumer.id), Date.now());

				const capped =
					held === undefined || preference.paused
						? preference
						: {
								...preference,
								spatialLayer: Math.min(preference.spatialLayer, held),
							};

				if (samePreference(sent, capped)) {
					continue;
				}

				sendPreference(consumer.id, capped);
			}
		};

		const schedulePreferences = () => {
			if (tileViews.size === 0) return;
			if (preferenceTimer) clearTimeout(preferenceTimer);

			preferenceTimer = setTimeout(() => {
				preferenceTimer = null;
				flushPreferences();
			}, PREFERENCE_DEBOUNCE_MS);
		};

		const cancelPreferences = () => {
			if (preferenceTimer) clearTimeout(preferenceTimer);

			preferenceTimer = null;
			sentPreferences.clear();
		};

		const reportTileView = (key: string, view: TileView) => {
			const previous = tileViews.get(key);

			if (
				previous?.height === view.height &&
				previous.visible === view.visible
			) {
				return;
			}

			tileViews.set(key, { height: view.height, visible: view.visible });

			if (previous?.visible !== false || !view.visible) {
				schedulePreferences();

				return;
			}

			if (preferenceTimer) clearTimeout(preferenceTimer);

			preferenceTimer = null;
			flushPreferences();
		};

		const holdLayer = (consumerId: string, height: number): boolean => {
			const sent = sentPreferences.get(consumerId);

			if (!sent || sent.paused) return false;

			const now = Date.now();
			const previous = layerHolds.get(consumerId) ?? INITIAL_LAYER_HOLD;
			const wasHeld = heldLayerOf(previous, now);
			const requested = wasHeld === undefined ? sent.spatialLayer : wasHeld + 1;

			const next = stepLayerHold(previous, {
				height,
				preferredLayer: requested,
				now,
			});

			const held = heldLayerOf(next, now);

			layerHolds.set(consumerId, next);

			if (held !== undefined && wasHeld === undefined) {
				log.info("holding a lower video layer on an unsteady connection", {
					layer: held,
					holdMs: next.heldUntil - now,
				});
			}

			if (held === sentHolds.get(consumerId)) return false;

			sentHolds.set(consumerId, held);

			return true;
		};

		const adoptReceivedHeights = (samples: readonly VideoStatsSample[]) => {
			let changed = false;

			for (const id of receivedHeights.keys()) {
				if (!consumers.has(id)) receivedHeights.delete(id);
			}

			for (const id of layerHolds.keys()) {
				if (consumers.has(id)) continue;

				layerHolds.delete(id);
				sentHolds.delete(id);
			}

			for (const sample of samples) {
				if (sample.direction !== "recv" || !sample.height) continue;
				if (holdLayer(sample.id, sample.height)) changed = true;
				if (receivedHeights.get(sample.id) === sample.height) continue;

				receivedHeights.set(sample.id, sample.height);
				changed = true;
			}

			if (changed) schedulePreferences();
		};

		const watchedConsumer = (id: string) => {
			const sent = sentPreferences.get(id);

			return !!sent && !sent.paused;
		};

		const stopVideoStats = () => {
			videoStatsGen += 1;

			if (videoStatsTimer) clearTimeout(videoStatsTimer);

			videoStatsTimer = null;
			videoByteMarks.clear();
			receivedHeights.clear();
			publishVideoStats([]);
		};

		const startVideoStats = () => {
			stopVideoStats();

			const gen = videoStatsGen;

			const loop = async () => {
				if (gen !== videoStatsGen) return;

				const samples = await sampleVideo();

				if (gen !== videoStatsGen) return;

				publishVideoStats(samples);
				callHealth.video(samples, watchedConsumer);
				tuneSenders(samples);
				adoptReceivedHeights(samples);
				void alignScreenPlayout();

				if (isVerboseLogging()) {
					for (const sample of samples) log.debug("video stats", sample);
				}

				videoStatsTimer = setTimeout(
					() => void loop(),
					VIDEO_STATS_INTERVAL_MS,
				);
			};

			videoStatsTimer = setTimeout(() => void loop(), VIDEO_STATS_INTERVAL_MS);
		};

		const stopStatsMonitor = () => {
			statsGen += 1;

			if (statsTimer) clearTimeout(statsTimer);

			statsTimer = null;
			stopVideoStats();
		};

		const startStatsMonitor = () => {
			stopStatsMonitor();
			startVideoStats();

			const gen = statsGen;

			const loop = async () => {
				if (gen !== statsGen) return;

				const ok = await pollQuality();

				if (gen !== statsGen) return;

				statsTimer = setTimeout(
					() => void loop(),
					ok ? STATS_INTERVAL_MS : STATS_FAST_MS,
				);
			};

			void loop();
		};

		const stopHeartbeat = () => {
			if (heartbeatTimer) clearInterval(heartbeatTimer);

			heartbeatTimer = null;
		};

		const startHeartbeat = () => {
			stopHeartbeat();

			heartbeatTimer = setInterval(() => {
				const sentAt = performance.now();

				void sendAndWait(voiceHeartbeatFrame()).then(
					() => noteSignalingLatency(sentAt),
					(error: unknown) => {
						log.debug("heartbeat failed", {
							code: classifyThrown(error).code,
						});
					},
				);
			}, HEARTBEAT_INTERVAL_MS);
		};

		const releaseCameraListener = () => {
			if (camEndedListener) {
				camProducer?.track?.removeEventListener("ended", camEndedListener);
			}

			camEndedListener = null;
		};

		const releaseScreenCapture = () => {
			const capture = screenCapture;

			screenCapture = null;
			screenQuality = null;
			screenCodecProbes = [];
			screenForced = null;

			if (capture && screenEndedListener) {
				capture.video.removeEventListener("ended", screenEndedListener);
			}

			screenEndedListener = null;
			setVideo("self:screen", undefined);
			setScreenSharing(false);

			if (!capture) return;

			capture.video.stop();
			capture.audio?.stop();
			capture.release();
		};

		const teardownMedia = () => {
			mediaEpoch += 1;
			rejectAllPending();
			stopStatsMonitor();
			stopHeartbeat();
			localSpeaking = false;
			serverSpeakers = [];
			setSpeakers(new Set<string>());

			cameraGeneration += 1;
			pendingCameraStart = null;
			releaseCameraListener();

			for (const producer of [micProducer, camProducer]) {
				producer?.track?.stop();
			}

			micProducer = null;
			camProducer = null;
			screenProducer = null;
			screenAudioProducer = null;
			releaseScreenCapture();

			tunedSenders.clear();
			cancelPreferences();

			for (const consumer of consumers.values()) consumer.close();

			consumers.clear();

			for (const { el, boost } of audioEls.values()) {
				boost.dispose();
				el.pause();
				el.srcObject = null;
			}

			audioEls.clear();
			producers.clear();
			consumersByProducer.clear();
			ownProducers.clear();
			setVideoMap({});

			if (sendWatchdog) clearTimeout(sendWatchdog);
			if (recvWatchdog) clearTimeout(recvWatchdog);

			sendWatchdog = null;
			recvWatchdog = null;
			sendConnected = false;
			recvConnected = false;

			sendTransport?.close();
			recvTransport?.close();
			sendTransport = null;
			recvTransport = null;
			device = null;

			suppressor?.destroy();
			suppressor = null;

			for (const track of micStream?.getTracks() ?? []) track.stop();

			micStream = null;
			ready = false;
		};

		const abandonSignaling = () => {
			if (!ws) return;

			const stale = ws;

			ws = null;
			wsHost = null;
			stale.onclose = null;
			stale.onerror = null;
			stale.onmessage = null;
			stale.onopen = null;
			stale.close();
		};

		const teardown = () => {
			recovery.cancelReconnect();
			cameraIntent += 1;
			setCameraOn(false);
			screenCandidates = SCREEN_CODEC_CANDIDATES;
			teardownMedia();
			tileViews.clear();
			abandonSignaling();
		};

		const finish = (reason: VoiceEndReason) => {
			callHealth.end();
			intentionalClose = true;
			session = null;
			recovery.clearOverride();
			emitMove(null);
			teardown();
			setModeration({});
			setPermissions(ALL_VOICE_PERMISSIONS);
			setConnection(DISCONNECTED);
			emitEnded(reason);
		};

		const buildMicGraph = async (stream: MediaStream) => {
			const input = settings();

			return createSuppressor(stream.getAudioTracks()[0], {
				suppression: input.noiseSuppression,
				gate: input.voiceGate,
				inputGain: loudnessGain(input.inputVolume),
				onSpeaking: (speaking) => {
					setLocalSpeaking(speaking && !!session && !session.muted);
				},
			});
		};

		const openSavedMicrophone = (devices: VoiceMedia) => {
			return openMicrophone(
				(constraints) => devices.getUserMedia(constraints),
				captureConstraints(),
				settings().microphone,
			);
		};

		const startMic = async () => {
			const transport = sendTransport;

			if (!transport || !media) {
				throw new ColibriError({ code: "DeviceUnavailable" });
			}

			const epoch = mediaEpoch;

			const stale = () => {
				return mediaEpoch !== epoch;
			};

			const stream = await openSavedMicrophone(media);
			let graph: NoiseSuppressor | null = null;
			let adopted = false;

			try {
				if (stale()) return;

				graph = await buildMicGraph(stream);

				if (stale()) return;

				const producer = await transport.produce({
					track: graph.outputTrack,
					appData: { source: "mic" },
					codecOptions: MIC_CODEC_OPTIONS,
				});

				if (stale()) {
					producer.close();

					return;
				}

				micStream = stream;
				suppressor = graph;
				micProducer = producer;
				adopted = true;

				if (session?.muted) producer.pause();
			} finally {
				if (!adopted) {
					graph?.destroy();

					for (const track of stream.getTracks()) track.stop();
				}
			}
		};

		let recoveringMic = false;

		const recoverMicrophone = async () => {
			if (
				!ready ||
				!session ||
				micProducer ||
				!granted("voice.speak") ||
				recoveringMic
			) {
				return;
			}

			recoveringMic = true;

			const epoch = mediaEpoch;

			try {
				await startMic();

				if (mediaEpoch !== epoch || !micProducer) return;

				setMicAvailable(true);
				sendSelfState();
			} catch (error) {
				if (mediaEpoch !== epoch) return;

				log.warn("the chosen microphone is still unavailable", {
					code: classifyThrown(error).code,
				});
			} finally {
				recoveringMic = false;
			}
		};

		const switchMicrophone = async () => {
			const producer = micProducer;

			if (!producer) return recoverMicrophone();
			if (!media) return;

			const epoch = mediaEpoch;
			let stream: MediaStream | undefined;
			let graph: NoiseSuppressor | undefined;

			try {
				stream = await openSavedMicrophone(media);

				if (mediaEpoch !== epoch || micProducer !== producer) {
					throw new ColibriError({ code: "VoiceConnectionLost" });
				}

				graph = await buildMicGraph(stream);

				if (mediaEpoch !== epoch || micProducer !== producer) {
					throw new ColibriError({ code: "VoiceConnectionLost" });
				}

				await producer.replaceTrack({ track: graph.outputTrack });
				suppressor?.destroy();

				for (const track of micStream?.getTracks() ?? []) track.stop();

				suppressor = graph;
				micStream = stream;
			} catch (error) {
				graph?.destroy();

				for (const track of stream?.getTracks() ?? []) track.stop();

				if (mediaEpoch !== epoch) return;

				log.warn("could not switch the microphone", {
					code: classifyThrown(error).code,
				});
			}
		};

		const consumeProducer = async (producerId: string) => {
			const transport = recvTransport;
			const loaded = device;

			if (!transport || !loaded) return;
			if (consumersByProducer.has(producerId)) return;

			const owner = producers.owner(producerId);

			if (!owner || ownProducers.has(producerId)) return;

			recvWatchdog ??= armIceWatchdog(
				"recvTransport",
				transport,
				() => recvConnected,
			);

			const epoch = mediaEpoch;

			const stale = () => {
				return mediaEpoch !== epoch;
			};

			consumersByProducer.set(producerId, null);

			let reply: FrameOf<"consumerOptions">;

			try {
				reply = expectFrame(
					await sendAndWait(
						consumeFrame(
							transport.id,
							producerId,
							asRouterProfiles(loaded.rtpCapabilities, profileSwaps),
						),
					),
					"consumerOptions",
				);
			} catch (error) {
				consumersByProducer.delete(producerId);

				if (stale()) return;

				if (
					!producers.has(producerId) ||
					(isColibriError(error) && error.code === "NotFound")
				) {
					return;
				}

				log.warn("could not receive a participant's stream", {
					code: classifyThrown(error).code,
				});

				notice("streamFailed");

				return;
			}

			let consumer: types.Consumer;

			try {
				consumer = await transport.consume({
					id: reply.id,
					producerId: reply.producerId,
					kind: reply.kind as types.MediaKind,
					rtpParameters: withHardwareProfiles(
						reply.rtpParameters as unknown as types.RtpParameters,
						profileSwaps,
					),
					streamId: syncGroupFor(owner),
				});
			} catch (error) {
				consumersByProducer.delete(producerId);

				if (stale() || !producers.has(producerId)) return;

				log.warn("could not receive a participant's stream", {
					code: classifyThrown(error).code,
				});

				notice("streamFailed");

				return;
			}

			if (stale() || !producers.has(producerId)) {
				consumer.close();
				consumersByProducer.delete(producerId);

				return;
			}

			consumers.set(consumer.id, consumer);
			consumersByProducer.set(producerId, consumer.id);

			try {
				await sendAndWait(resumeConsumerFrame(consumer.id));
			} catch (error) {
				log.debug("resumeConsumer failed", {
					code: classifyThrown(error).code,
				});
			}

			if (stale()) {
				consumer.close();
				consumers.delete(consumer.id);
				consumersByProducer.delete(producerId);

				return;
			}

			if (consumer.kind === "audio") {
				const el = createAudio();
				const stream = new MediaStream([consumer.track]);

				el.autoplay = true;
				el.srcObject = stream;

				const entry: AudioEntry = {
					el,
					did: owner.did,
					channel: owner.source === "screen" ? "stream" : "voice",
					boost: createAudioBoost({
						el,
						stream,
						context: sharedBoostContext,
						createHolder: createAudio,
					}),
				};

				applyAudioSettings(entry);
				audioEls.set(consumer.id, entry);

				if (session?.deafened) consumer.pause();

				playAudio(el);

				return;
			}

			setVideo(producerId, {
				did: owner.did,
				source: owner.source === "screen" ? "screen" : "cam",
				stream: new MediaStream([consumer.track]),
			});

			schedulePreferences();
		};

		const removeProducer = (producerId: string) => {
			producers.remove(producerId);
			consumersByProducer.delete(producerId);

			for (const [id, consumer] of consumers) {
				if (consumer.producerId !== producerId) continue;

				consumer.close();
				consumers.delete(id);
				sentPreferences.delete(id);

				const entry = audioEls.get(id);

				if (!entry) continue;

				entry.boost.dispose();
				entry.el.pause();
				entry.el.srcObject = null;
				audioEls.delete(id);
			}

			setVideo(producerId, undefined);
		};

		const iceFailed = (
			label: "sendTransport" | "recvTransport",
			transport: types.Transport,
		) => {
			if (transport !== sendTransport && transport !== recvTransport) return;
			if (!session || intentionalClose) return;

			const wasConnected =
				label === "sendTransport" ? sendConnected : recvConnected;

			if (!wasConnected) {
				reportTransportProblem("voice ice failed", label, transport);
				recovery.failNode(wsHost, "ice");

				return;
			}

			log.warn(`${label} lost its media connection`);
			reportTransportProblem("voice media lost", label, transport);
			recovery.shun(wsHost);
			teardownMedia();
			recovery.scheduleReconnect();
		};

		const wireTransport = (
			label: "sendTransport" | "recvTransport",
			transport: types.Transport,
		) => {
			transport.on("connect", ({ dtlsParameters }, callback, errback) => {
				sendAndWait(connectTransportFrame(transport.id, dtlsParameters))
					.then((frame) => {
						expectFrame(frame, "ack");
						callback();
					})
					.catch((error: unknown) => errback(error as Error));
			});

			transport.on("connectionstatechange", (state) => {
				log.debug(`${label} ${state}`);

				if (state === "failed") {
					iceFailed(label, transport);

					return;
				}

				if (state !== "connected") return;

				callHealth.connected(label === "sendTransport" ? "send" : "recv");

				if (label === "sendTransport") sendConnected = true;
				else recvConnected = true;
			});
		};

		const wireSendTransport = (transport: types.Transport) => {
			wireTransport("sendTransport", transport);

			transport.on(
				"produce",
				({ kind, rtpParameters, appData }, callback, errback) => {
					const source =
						(appData as { source?: VoiceMediaSource }).source ?? "mic";

					sendWatchdog ??= armIceWatchdog(
						"sendTransport",
						transport,
						() => sendConnected,
					);

					sendAndWait(
						produceFrame(
							transport.id,
							kind,
							asRouterProfiles(rtpParameters, profileSwaps),
							source,
						),
					)
						.then((frame) => {
							const id = expectFrame(frame, "producerInfo").producerId;

							ownProducers.add(id);
							callback({ id });
						})
						.catch((error: unknown) => errback(error as Error));
				},
			);
		};

		const performHandshake = async () => {
			const epoch = mediaEpoch;

			const stale = () => {
				return mediaEpoch !== epoch;
			};

			const caps = expectFrame(
				await sendAndWait(getRtpCapabilitiesFrame()),
				"rtpCapabilities",
			);

			if (stale()) return;

			const loaded = createDevice(handlerName());
			const router = caps.payload as unknown as types.RtpCapabilities;

			const swaps = sendsPlainBaseline(handlerName(), browserSendCodecs())
				? profileSwapsFor(router)
				: NO_PROFILE_SWAPS;

			await loaded.load({
				routerRtpCapabilities: withHardwareProfiles(router, swaps),
			});

			if (stale()) return;

			device = loaded;
			profileSwaps = swaps;

			const sendOptions = expectFrame(
				await sendAndWait(createTransportFrame("send")),
				"transportOptions",
			);

			if (stale()) return;

			sendTransport = loaded.createSendTransport(
				toTransportOptions(sendOptions, relayOnly()),
			);

			wireSendTransport(sendTransport);

			const recvOptions = expectFrame(
				await sendAndWait(createTransportFrame("recv")),
				"transportOptions",
			);

			if (stale()) return;

			recvTransport = loaded.createRecvTransport(
				toTransportOptions(recvOptions, relayOnly()),
			);

			wireTransport("recvTransport", recvTransport);

			if (granted("voice.speak")) {
				try {
					await startMic();

					if (stale()) return;

					setMicAvailable(true);
				} catch (error) {
					if (stale()) return;

					setMicAvailable(false);

					log.warn("microphone unavailable, joining listen-only", {
						code: classifyThrown(error).code,
					});

					callHealth.problem("voice mic unavailable", {
						details: { code: classifyThrown(error).code },
						tags: { "voice.mic_error": errorName(error) },
					});

					if (!isMissingDevice(error)) notice("noMicrophone");
				}

				if (stale()) return;
			}

			ready = true;
			recovery.recovered();
			patchConnection({ state: "connected" });
			sendSelfState();
			send(setSpeakingFrame(localSpeaking));
			startStatsMonitor();
			startHeartbeat();

			for (const producerId of producers.drain()) {
				void consumeProducer(producerId);
			}

			if (camera() && granted("voice.camera")) void resumeCamera();
			else if (camera()) loseCamera();
		};

		const failSetup = (error: unknown, host: string) => {
			if (!session) return;

			const code = classifyThrown(error).code;

			if (NODE_FAILURE_CODES.has(code)) {
				recovery.failNode(host, "server", code);

				return;
			}

			if (connection().state === "reconnecting") {
				log.warn("voice setup failed while reconnecting", { code });
				teardownMedia();
				recovery.scheduleReconnect();

				return;
			}

			log.error("voice setup failed", { code });

			finish(
				error instanceof Error && error.name === "UnsupportedError"
					? "unsupported"
					: "failed",
			);
		};

		const handlePeerProducer = (frame: FrameOf<"producerInfo">) => {
			if (ownProducers.has(frame.producerId)) {
				log.debug("skipped an own producer");

				return;
			}

			const source =
				decodeMediaSource(frame.source) ??
				(frame.kind === "audio" ? "mic" : "cam");

			producers.track(frame.producerId, {
				did: frame.did,
				kind: frame.kind as types.MediaKind,
				source,
			});

			if (ready) {
				void consumeProducer(frame.producerId);

				if (frame.kind === "video" && source === "screen") {
					emitScreenShare(true);
				}
			} else {
				producers.queue(frame.producerId);
			}
		};

		const dropPeer = (did: string) => {
			for (const [producerId, owner] of producers.entries()) {
				if (owner.did === did) removeProducer(producerId);
			}

			serverSpeakers = serverSpeakers.filter((entry) => entry !== did);
			recomputeSpeakers();

			setModeration((current) => {
				if (!current[did]) return current;

				const next = { ...current };

				delete next[did];

				return next;
			});
		};

		const handleServerFrame = (frame: ServerVoiceFrame) => {
			switch (frame.$type) {
				case `${DEFS}joined`:
				case `${DEFS}rtpCapabilities`:
				case `${DEFS}transportOptions`:
				case `${DEFS}ack`:
				case `${DEFS}consumerOptions`:
					pendingReplies.shift()?.resolve(frame);

					return;
				case `${DEFS}producerInfo`:
					if (frame.did === viewer) pendingReplies.shift()?.resolve(frame);
					else handlePeerProducer(frame);

					return;
				case `${DEFS}error`: {
					const error = new ColibriError({
						code: isAppViewErrorCode(frame.error)
							? frame.error
							: frame.error === "InternalError"
								? "InternalError"
								: "InvalidRequest",
						serverMessage: frame.message,
					});

					const next = pendingReplies.shift();

					if (next) next.reject(error);
					else log.error("unsolicited voice error", { code: error.code });

					return;
				}
				case `${DEFS}peerJoined`:
					return;
				case `${DEFS}peerLeft`:
					dropPeer(frame.did);

					return;
				case `${DEFS}codecUnsupported`:
					void fallBackScreenCodec(frame.producerId);

					return;
				case `${DEFS}producerDemand`:
					applyProducerDemand(frame.producerId, frame.maxSpatialLayer);

					return;
				case `${DEFS}producerRemoved`: {
					const owner = producers.owner(frame.producerId);

					removeProducer(frame.producerId);

					if (
						ready &&
						owner?.did !== viewer &&
						owner?.kind === "video" &&
						owner.source === "screen"
					) {
						emitScreenShare(false);
					}

					return;
				}
				case `${DEFS}speakingUpdate`:
					serverSpeakers = frame.speaking
						? serverSpeakers.includes(frame.did)
							? serverSpeakers
							: [...serverSpeakers, frame.did]
						: serverSpeakers.filter((did) => did !== frame.did);

					recomputeSpeakers();

					return;
				case `${DEFS}moderationChanged`: {
					const state: VoiceModeration = {
						serverMuted: frame.serverMuted ?? false,
						serverDeafened: frame.serverDeafened ?? false,
					};

					setModeration((current) => ({ ...current, [frame.did]: state }));

					if (frame.did === viewer && state.serverMuted) {
						setLocalSpeaking(false);
					}

					return;
				}
				case `${DEFS}disconnected`:
					if (frame.reason === "nodeClosed" || frame.reason === "migrated") {
						leaveNode(
							frame.reason === "nodeClosed" ? "nodeClosed" : "migrated",
						);

						return;
					}

					log.info("the server ended the call", { reason: frame.reason });
					finish(endReasonOf(frame.reason));

					return;
				case `${DEFS}callElsewhere`:
					pendingReplies.shift()?.resolve(frame);

					return;
				case `${DEFS}migrationProposal`: {
					const socket = ws;

					void answerMigrationProposal(frame, {
						probe,
						stillCurrent: () => ws === socket && !!session,
						send,
						emitMove,
					});

					return;
				}
				case `${DEFS}migrateTo`:
					emitMove(null);

					log.info("the call moves to another node", {
						now: frame.now === true,
					});

					void openSignaling({ host: frame.signalingUrl, keepCurrent: true });

					return;
				case `${DEFS}moved`: {
					log.info("a moderator moved this client to another channel");

					const view = movedChannelView(frame);
					const after = movedAfter(frame);

					const destination = view
						? { view, ...(after ? { after } : {}) }
						: undefined;

					for (const listener of [...movedListeners]) {
						listener(frame.channel, destination);
					}

					return;
				}
				case `${DEFS}permissionsChanged`:
					if (!session || !sameChannel(frame.channel, session.channel)) return;

					log.info("the voice permissions for this call changed");
					applyPermissions(voiceFramePermissions(frame));

					return;
			}
		};

		const enterReconnecting = () => {
			patchConnection({
				state: "reconnecting",
				quality: "lost",
				latency: null,
			});

			setVideoMap({});
			serverSpeakers = [];
			localSpeaking = false;
			setSpeakers(new Set<string>());
		};

		const leaveNode = (reason: "nodeClosed" | "migrated") => {
			log.info("the voice node let go of this connection", { reason });

			if (reason === "nodeClosed") recovery.markFailed(wsHost);
			else recovery.shun(wsHost);

			teardownMedia();
			recovery.scheduleReconnect();
		};

		const recovery = createVoiceRecovery({
			server: () => server,
			hasSession: () => !!session,
			connected: () => connection().state === "connected",
			teardownMedia: () => teardownMedia(),
			abandonSignaling: () => abandonSignaling(),
			enterReconnecting,
			retry: () => void openSignaling(),
			giveUp: (reason) => finish(reason),
		});

		const openSignaling = async (
			move: { host: string; keepCurrent: boolean } | null = null,
		) => {
			const current = session;

			if (!current) return;

			if (move) {
				if (switching) return;

				switching = move.keepCurrent;
				recovery.overrideWith(move.host);
			} else if (switching) {
				log.debug("skipped a reconnect while the call moves");

				return;
			}

			const id = sessionId;
			let token: string;

			try {
				const { data } = await options.agent.com.atproto.server.getServiceAuth({
					aud: server.serviceRef,
					lxm: VOICE_SIGNAL_LXM,
					exp: Math.floor(Date.now() / 1_000) + TOKEN_TTL_S,
				});

				token = data.token;
			} catch (error) {
				switching = false;

				if (id !== sessionId) return;

				log.warn("could not authorize the voice connection", {
					code: classifyThrown(error).code,
				});

				recovery.scheduleReconnect();

				return;
			}

			if (id !== sessionId || !session) {
				switching = false;

				return;
			}

			const keepCurrent = move?.keepCurrent === true && ws !== null;
			const host = keepCurrent && move ? move.host : recovery.resolveHost();

			if (!host) {
				switching = false;
				recovery.noHostLeft();

				return;
			}

			if (!keepCurrent) {
				intentionalClose = false;
				preferencesSupported = true;
				pendingReplies = [];
				sendChain = Promise.resolve();
				abandonSignaling();
			}

			const socket = createSocket(voiceSocketUrl(host), [
				AUTH_SUBPROTOCOL,
				token,
			]);

			let opened = false;

			if (!keepCurrent) {
				ws = socket;
				wsHost = host;
			}

			const adopt = () => {
				if (ws === socket) return;

				if (screenProducer) {
					notice("screenStoppedByMove");
					emitScreenShare(false);
				}

				recovery.cancelReconnect();
				abandonSignaling();
				teardownMedia();
				patchConnection({ state: "connecting" });
				intentionalClose = false;
				preferencesSupported = true;
				pendingReplies = [];
				sendChain = Promise.resolve();
				ws = socket;
				wsHost = host;
			};

			socket.onopen = () => {
				opened = true;

				if (id !== sessionId || !session) {
					socket.close();

					return;
				}

				if (keepCurrent) adopt();

				switching = false;

				sendAndWait(joinFrame(current.channel))
					.then((frame) => {
						if (frame.$type === `${DEFS}callElsewhere`) {
							const elsewhere = frame as FrameOf<"callElsewhere">;

							if (recovery.hasFailed(elsewhere.signalingUrl)) {
								log.info("the call still points at a failed node", {
									node: elsewhere.nodeId,
								});

								teardownMedia();
								recovery.scheduleReconnect();

								return;
							}

							if (elsewhereHops >= MAX_ELSEWHERE_HOPS) {
								log.warn("the call kept pointing at other nodes");
								finish("failed");

								return;
							}

							elsewhereHops += 1;

							log.info("the call runs on another node", {
								node: elsewhere.nodeId,
							});

							void openSignaling({
								host: elsewhere.signalingUrl,
								keepCurrent: false,
							});

							return;
						}

						applyPermissions(
							voiceFramePermissions(expectFrame(frame, "joined")),
						);

						joinedHops = elsewhereHops;
						elsewhereHops = 0;

						return performHandshake();
					})
					.catch((error: unknown) => {
						if (ws !== socket) return;

						failSetup(error, host);
					});
			};

			socket.onmessage = (event) => {
				if (ws !== socket || typeof event.data !== "string") return;

				const frame = decodeVoiceFrame(event.data);

				if (!frame || !isServerVoiceFrame(frame)) {
					log.debug("ignored an unreadable voice frame");

					return;
				}

				handleServerFrame(frame);
			};

			socket.onerror = () => {
				log.warn("voice signaling socket errored");
			};

			socket.onclose = (event) => {
				if (ws !== socket) {
					if (keepCurrent && switching) {
						switching = false;

						if (!opened) recovery.markFailed(host);

						log.warn("couldn't reach the node the call moves to", {
							code: event.code,
						});

						if (!ws) recovery.scheduleReconnect();
					}

					return;
				}

				if (intentionalClose) return;

				if (!opened) {
					recovery.failNode(host, "socket");

					return;
				}

				log.info("voice signaling socket closed", { code: event.code });
				recovery.shun(host);
				teardownMedia();
				recovery.scheduleReconnect();
			};
		};

		const start = (next?: VoiceSession) => {
			if (!next) return;

			if (session?.channel === next.channel) {
				setMuted(next.muted);
				setDeafened(next.deafened);

				return;
			}

			if (session) stop();

			sessionId += 1;
			session = { ...next };
			callHealth.start();
			server = options.serverFor?.(next.channel) ?? options;
			recovery.reset();
			elsewhereHops = 0;
			joinedHops = 0;
			switching = false;
			setModeration({});
			setPermissions(ALL_VOICE_PERMISSIONS);
			setConnection({ state: "connecting", quality: "unknown", latency: null });

			if (!webRtc()) {
				log.warn("this system has no WebRTC");
				finish("unsupported");

				return;
			}

			void openSignaling();
		};

		const stop = () => {
			callHealth.end();
			intentionalClose = true;
			session = null;
			recovery.clearOverride();
			emitMove(null);
			sessionId += 1;
			cameraIntent += 1;
			setCameraOn(false);

			const close = () => {
				teardown();
				setModeration({});
				setPermissions(ALL_VOICE_PERMISSIONS);
				setConnection(DISCONNECTED);
			};

			const wait = pendingVideoTeardown;

			pendingVideoTeardown = null;

			if (!wait) {
				close();

				return;
			}

			const id = sessionId;

			setConnection(DISCONNECTED);

			void wait.then(() => {
				if (id === sessionId) close();
			});
		};

		const setMuted = (muted: boolean) => {
			if (!session || session.muted === muted) return;

			session = { ...session, muted };

			if (micProducer) {
				if (muted) micProducer.pause();
				else micProducer.resume();
			}

			if (muted) {
				const wasSpeaking = localSpeaking;

				setLocalSpeaking(false);

				if (!wasSpeaking && ready) send(setSpeakingFrame(false));
			}

			sendSelfState();
		};

		const setDeafened = (deafened: boolean) => {
			if (!session || session.deafened === deafened) return;

			session = { ...session, deafened };

			for (const consumer of consumers.values()) {
				if (consumer.kind !== "audio") continue;

				if (deafened) consumer.pause();
				else consumer.resume();
			}

			sendSelfState();
		};

		const closeProducer = (producer: types.Producer, tellServer = true) => {
			if (tellServer) {
				void sendAndWait(closeProducerFrame(producer.id)).catch(
					(error: unknown) => {
						log.debug("closeProducer failed", {
							code: classifyThrown(error).code,
						});
					},
				);
			}

			producer.track?.stop();
			producer.close();
		};

		const settleVideoTeardown = () => {
			const settling = new Promise<void>((resolve) =>
				setTimeout(resolve, VIDEO_SETTLE_MS),
			);

			pendingVideoTeardown = settling;

			void settling.then(() => {
				if (pendingVideoTeardown === settling) pendingVideoTeardown = null;
			});
		};

		const stopCamera = (tellServer = true) => {
			cameraGeneration += 1;
			pendingCameraStart = null;
			setVideo("self:cam", undefined);

			const producer = camProducer;

			if (!producer) return;

			releaseCameraListener();
			closeProducer(producer, tellServer);
			camProducer = null;
			settleVideoTeardown();
		};

		const stopScreen = (tellServer = true) => {
			const video = screenProducer;
			const audio = screenAudioProducer;

			screenProducer = null;
			screenAudioProducer = null;

			if (audio) closeProducer(audio, tellServer);
			if (video) closeProducer(video, tellServer);

			const sharing = screenSharing();

			releaseScreenCapture();

			if (video) settleVideoTeardown();
			if (sharing) emitScreenShare(false);
		};

		const applyDegradation = (
			producer: types.Producer,
			quality: ScreenShareQuality,
		) => {
			const tuned = tunedSenders.get(producer.id);

			if (tuned) {
				tuned.base = screenEncodings(
					quality,
					tuned.scalabilityMode,
					tuned.base.length > 1,
					tuned.bitrateCodec,
				);

				tuned.degradation = SCREEN_DEGRADATION_PREFERENCE;

				const motion =
					screenContentHint(quality) === "detail" || tuned.base.length > 1
						? (tuned.motion ?? { ...INITIAL_MOTION_MODE })
						: undefined;

				tuned.motionMaxLevel = motionMaxLevelFor(quality.framerate);

				tuned.motion = motion && {
					...motion,
					level: Math.min(motion.level, tuned.motionMaxLevel),
				};
			}

			applySenderTuning(producer);
		};

		const presetDegradation = (sender: RTCRtpSender) => {
			try {
				const params = sender.getParameters() as RTCRtpSendParameters & {
					degradationPreference?: RTCDegradationPreference;
				};

				params.degradationPreference = SCREEN_DEGRADATION_PREFERENCE;

				void sender.setParameters(params).catch((error: unknown) => {
					log.debug("screen degradation preset rejected", {
						code: classifyThrown(error).code,
					});
				});
			} catch (error) {
				log.debug("screen degradation preset unavailable", {
					code: classifyThrown(error).code,
				});
			}
		};

		const forceScreenCodec = (
			quality: ScreenShareQuality,
		): ScreenCodecChoice | null | undefined => {
			const candidate = options.screenCodec?.();

			if (!candidate) return undefined;

			const loaded = device;

			if (!loaded) return null;

			screenCodecProbes = [];

			return (
				forcedScreenCodec({
					codecs: sendableVideoCodecs(loaded),
					handlerName: loaded.handlerName,
					candidate,
					detail: screenContentHint(quality) === "detail",
				}) ?? null
			);
		};

		const chooseScreenCodec = async (
			track: MediaStreamTrack,
			quality: ScreenShareQuality,
		): Promise<ScreenCodecChoice> => {
			const loaded = device;

			if (!loaded) return { mimeType: "video/vp8" };

			const settings = trackSettings(track);

			const choice = await pickScreenCodec({
				codecs: sendableVideoCodecs(loaded),
				handlerName: loaded.handlerName,
				target: screenEncodingTarget(quality, settings),
				probe: probeVideoEncoding,
				detail: screenContentHint(quality) === "detail",
				candidates: screenCandidates,
			});

			screenCodecProbes = choice.probes ?? [];

			return choice;
		};

		const produceScreen = (
			transport: types.Transport,
			capture: ScreenCapture,
			quality: ScreenShareQuality,
			choice: ScreenCodecChoice,
		) => {
			const bitrateCodec = screenBitrateCodec(choice);

			return produceLayered(
				transport,
				{
					track: capture.video,
					appData: { source: "screen" },
					codecOptions: screenCodecOptions(quality, bitrateCodec),
					stopTracks: false,
					...(choice.codec ? { codec: choice.codec } : {}),
					onRtpSender: (sender) => presetDegradation(sender),
				},
				screenEncodings(
					quality,
					choice.scalabilityMode,
					supportsSimulcast(choice.mimeType),
					bitrateCodec,
				),
				screenEncodings(
					quality,
					choice.scalabilityMode === SCREEN_SVC_SCALABILITY_MODE
						? SCREEN_SCALABILITY_MODE
						: choice.scalabilityMode,
					false,
					bitrateCodec,
				),
			);
		};

		const discardCapture = (capture: ScreenCapture) => {
			capture.video.stop();
			capture.audio?.stop();
			capture.release();
		};

		const constrainScreen = (
			track: MediaStreamTrack,
			quality: ScreenShareQuality,
		) => {
			const constraints = screenVideoConstraints(
				quality,
				screenSourceSize(track),
			);

			void track.applyConstraints(constraints).catch((error: unknown) => {
				log.debug("screen constraints rejected", {
					code: classifyThrown(error).code,
				});
			});
		};

		const shareScreen = async (
			capture: ScreenCapture,
			quality: ScreenShareQuality,
		): Promise<boolean> => {
			const transport = sendTransport;

			if (!transport || !ready || !granted("voice.screenshare")) {
				discardCapture(capture);

				return false;
			}

			if (screenCapture) stopScreen();

			const epoch = mediaEpoch;

			const live = () => {
				return mediaEpoch === epoch && screenCapture === capture;
			};

			screenCapture = capture;
			screenQuality = quality;
			setScreenSharing(true);
			constrainScreen(capture.video, quality);
			capture.video.contentHint = screenContentHint(quality);

			setVideo("self:screen", {
				did: viewer,
				source: "screen",
				stream: new MediaStream([capture.video]),
				local: true,
			});

			const forced = forceScreenCodec(quality);

			if (forced === null) {
				releaseScreenCapture();

				log.warn("the forced screen codec is unavailable", {
					codec: options.screenCodec?.(),
				});

				notice("screenCodecFailed");

				return false;
			}

			const choice =
				forced ?? (await chooseScreenCodec(capture.video, quality));

			if (!live()) return false;

			screenForced = forced ? candidateIdOf(forced) : null;

			log.info("sending the screen", {
				codec: choice.mimeType,
				layers: choice.scalabilityMode ?? "none",
				powerEfficient: choice.powerEfficient,
			});

			let producer: types.Producer;
			let encodings: RTCRtpEncodingParameters[];

			try {
				({ producer, encodings } = await produceScreen(
					transport,
					capture,
					quality,
					choice,
				));
			} catch (error) {
				if (screenCapture === capture) releaseScreenCapture();
				else discardCapture(capture);

				log.warn("could not send the screen", {
					code: classifyThrown(error).code,
					forced: !!forced,
				});

				notice(forced ? "screenCodecFailed" : "screenFailed");

				return false;
			}

			if (!live()) {
				if (mediaEpoch === epoch) closeProducer(producer);
				else producer.close();

				return false;
			}

			screenProducer = producer;
			screenCandidate = candidateIdOf(choice);

			trackSender(producer, {
				source: "screen",
				base: encodings,
				scalabilityMode: choice.scalabilityMode,
				bitrateCodec: screenBitrateCodec(choice),
			});

			applyDegradation(producer, quality);
			screenEndedListener = () => stopScreen();
			capture.video.addEventListener("ended", screenEndedListener);
			emitScreenShare(true);

			if (!capture.audio) return true;

			try {
				const audio = await transport.produce({
					track: capture.audio,
					appData: { source: "screen" },
					codecOptions: SCREEN_AUDIO_CODEC_OPTIONS,
				});

				if (!live()) {
					if (mediaEpoch === epoch) closeProducer(audio);
					else audio.close();

					return screenCapture !== null;
				}

				screenAudioProducer = audio;
			} catch (error) {
				log.warn("could not send the screen sound", {
					code: classifyThrown(error).code,
				});
			}

			return true;
		};

		const fallBackScreenCodec = async (producerId: string) => {
			const previous = screenProducer;
			const capture = screenCapture;
			const quality = screenQuality;
			const transport = sendTransport;

			const current = screenCandidate;

			if (
				!previous ||
				previous.id !== producerId ||
				!capture ||
				!quality ||
				!transport ||
				!current
			) {
				return;
			}

			if (screenForced) {
				log.warn("the forced screen codec failed", { codec: screenForced });
				stopScreen();
				notice("screenCodecFailed");

				return;
			}

			const remaining = screenCandidatesAfter(current, screenCandidates);

			if (remaining.length >= screenCandidates.length) return;

			screenCandidates = remaining;

			const choice = await chooseScreenCodec(capture.video, quality);

			if (screenProducer !== previous) return;
			if (candidateIdOf(choice) === screenCandidate) return;

			const epoch = mediaEpoch;

			log.info("sending the screen again in another codec", {
				codec: choice.mimeType,
				layers: choice.scalabilityMode ?? "none",
			});

			let producer: types.Producer;
			let encodings: RTCRtpEncodingParameters[];

			try {
				({ producer, encodings } = await produceScreen(
					transport,
					capture,
					quality,
					choice,
				));
			} catch (error) {
				log.warn("could not send the screen again", {
					code: classifyThrown(error).code,
				});

				return;
			}

			if (mediaEpoch !== epoch || screenProducer !== previous) {
				producer.close();

				return;
			}

			screenProducer = producer;
			screenCandidate = candidateIdOf(choice);
			tunedSenders.delete(previous.id);

			trackSender(producer, {
				source: "screen",
				base: encodings,
				scalabilityMode: choice.scalabilityMode,
				bitrateCodec: screenBitrateCodec(choice),
			});

			applyDegradation(producer, quality);

			void sendAndWait(closeProducerFrame(previous.id)).catch(
				(error: unknown) => {
					log.debug("closeProducer failed", {
						code: classifyThrown(error).code,
					});
				},
			);

			previous.close();
		};

		const applyScreenQuality = (quality: ScreenShareQuality) => {
			screenQuality = quality;

			const producer = screenProducer;
			const track = producer?.track;

			if (!producer || !track) return;

			track.contentHint = screenHintFor(
				screenContentHint(quality),
				tunedSenders.get(producer.id)?.scalabilityMode,
			);

			constrainScreen(track, quality);
			applyDegradation(producer, quality);
		};

		const startCamera = async (): Promise<boolean> => {
			const transport = sendTransport;

			if (!transport || !media || !ready) return false;

			const epoch = mediaEpoch;
			const generation = cameraGeneration;

			const stale = () => {
				return mediaEpoch !== epoch || cameraGeneration !== generation;
			};

			let stream: MediaStream;

			try {
				stream = await openCamera(
					(constraints) => media.getUserMedia(constraints),
					settings().camera,
				);
			} catch (error) {
				if (stale()) return false;

				log.warn("camera unavailable", { code: classifyThrown(error).code });
				notice("cameraFailed");

				return false;
			}

			const track = stream.getVideoTracks()[0];

			const release = () => {
				for (const entry of stream.getTracks()) entry.stop();
			};

			if (stale() || !track || camProducer) {
				release();

				return !stale() && !!camProducer;
			}

			const preview = new MediaStream([track]);

			track.contentHint = CAMERA_CONTENT_HINT;

			setVideo("self:cam", {
				did: viewer,
				source: "cam",
				stream: preview,
				local: true,
			});

			let producer: types.Producer;
			let encodings: RTCRtpEncodingParameters[];

			try {
				({ producer, encodings } = await produceLayered(
					transport,
					{ track, appData: { source: "cam" } },
					cameraEncodings(true),
					cameraEncodings(false),
				));
			} catch (error) {
				release();

				if (stale()) return false;

				setVideo("self:cam", undefined);

				log.warn("could not send the camera", {
					code: classifyThrown(error).code,
				});

				notice("cameraFailed");

				return false;
			}

			if (mediaEpoch !== epoch) {
				producer.close();
				release();
				setVideo("self:cam", undefined);

				return false;
			}

			if (cameraGeneration !== generation) {
				closeProducer(producer);
				release();

				return false;
			}

			camProducer = producer;
			trackSender(producer, { source: "cam", base: encodings });
			camEndedListener = () => loseCamera();
			track.addEventListener("ended", camEndedListener);

			return true;
		};

		const switchCamera = async () => {
			const producer = camProducer;

			if (!producer || !media) return;

			const epoch = mediaEpoch;

			try {
				const stream = await openCamera(
					(constraints) => media.getUserMedia(constraints),
					settings().camera,
				);

				const track = stream.getVideoTracks()[0];

				if (!track || mediaEpoch !== epoch || camProducer !== producer) {
					for (const entry of stream.getTracks()) entry.stop();

					return;
				}

				const previous = producer.track;

				releaseCameraListener();
				track.contentHint = CAMERA_CONTENT_HINT;
				await producer.replaceTrack({ track });
				previous?.stop();
				camEndedListener = () => loseCamera();
				track.addEventListener("ended", camEndedListener);

				setVideo("self:cam", {
					did: viewer,
					source: "cam",
					stream: new MediaStream([track]),
					local: true,
				});
			} catch (error) {
				log.warn("could not switch the camera", {
					code: classifyThrown(error).code,
				});
			}
		};

		const ensureCamera = (): Promise<boolean> => {
			if (camProducer) return Promise.resolve(true);
			if (pendingCameraStart) return pendingCameraStart;

			const starting = startCamera();

			pendingCameraStart = starting;

			void starting.finally(() => {
				if (pendingCameraStart === starting) pendingCameraStart = null;
			});

			return starting;
		};

		const loseCamera = (tellServer = true) => {
			cameraIntent += 1;
			stopCamera(tellServer);

			if (!camera()) return;

			setCameraOn(false);

			for (const listener of [...cameraOffListeners]) listener();
		};

		const releaseMic = () => {
			const producer = micProducer;

			micProducer = null;

			if (producer) closeProducer(producer, false);

			suppressor?.destroy();
			suppressor = null;

			for (const track of micStream?.getTracks() ?? []) track.stop();

			micStream = null;
			setLocalSpeaking(false);
		};

		const applyPermissions = (keys: readonly VoicePermission[] | undefined) => {
			const next: VoicePermissions = keys
				? new Set(keys)
				: ALL_VOICE_PERMISSIONS;

			setPermissions(next);

			if (!ready) return;

			if (!next.has("voice.speak")) releaseMic();
			else void recoverMicrophone();

			if (!next.has("voice.camera") && camera()) loseCamera(false);

			if (!next.has("voice.screenshare") && screenSharing()) {
				stopScreen(false);
			}
		};

		const resumeCamera = async () => {
			const intent = cameraIntent;
			const epoch = mediaEpoch;
			const live = await ensureCamera();

			if (live || intent !== cameraIntent || epoch !== mediaEpoch) return;

			loseCamera();
		};

		const setCamera = async (on: boolean): Promise<boolean> => {
			if (!on) {
				cameraIntent += 1;
				setCameraOn(false);
				stopCamera();

				return false;
			}

			if (!granted("voice.camera")) {
				cameraIntent += 1;
				setCameraOn(false);

				return false;
			}

			setCameraOn(true);

			const intent = cameraIntent;
			const live = await ensureCamera();

			if (!live && intent === cameraIntent) setCameraOn(false);

			return live;
		};

		const readTransport = async (
			transport: types.Transport | null,
			direction: VoiceDebugTransport["direction"],
		): Promise<VoiceDebugTransport | undefined> => {
			if (!transport || transport.closed) return undefined;

			try {
				return readTransportDebug(
					await transport.getStats(),
					direction,
					transport.connectionState,
				);
			} catch (error) {
				log.debug("transport stats unavailable", {
					code: classifyThrown(error).code,
				});

				return undefined;
			}
		};

		const readAudio = async (
			read: () => Promise<RTCStatsReport>,
			base: Parameters<typeof readAudioDebug>[1],
		): Promise<VoiceDebugAudio | undefined> => {
			try {
				const { sample, mark } = readAudioDebug(
					await read(),
					base,
					audioByteMarks.get(base.id),
				);

				if (mark) audioByteMarks.set(base.id, mark);

				return sample;
			} catch (error) {
				log.debug("audio stats unavailable", {
					code: classifyThrown(error).code,
				});

				return undefined;
			}
		};

		const readPlayout = async (
			consumer: types.Consumer,
		): Promise<number | undefined> => {
			try {
				return readPlayoutTimestamp(await consumer.getStats());
			} catch (error) {
				log.debug("playout stats unavailable", {
					code: classifyThrown(error).code,
				});

				return undefined;
			}
		};

		const screenConsumers = () => {
			const byDid = new Map<
				string,
				{ audio?: types.Consumer; video?: types.Consumer }
			>();

			for (const consumer of consumers.values()) {
				if (consumer.closed) continue;

				const owner = producers.owner(consumer.producerId);

				if (owner?.source !== "screen") continue;

				const pair = byDid.get(owner.did) ?? {};

				pair[consumer.kind] = consumer;
				byDid.set(owner.did, pair);
			}

			return byDid;
		};

		const readScreenPlayout = (): Promise<VoiceDebugScreenPlayout[]> => {
			const jobs: Promise<VoiceDebugScreenPlayout>[] = [];

			for (const [did, pair] of screenConsumers()) {
				const { audio, video } = pair;

				if (!audio || !video) continue;

				jobs.push(
					Promise.all([readPlayout(audio), readPlayout(video)]).then(
						([audioPlayout, videoPlayout]) => ({
							did,
							audioAheadMs: audioAheadMs(audioPlayout, videoPlayout),
						}),
					),
				);
			}

			return Promise.all(jobs);
		};

		const audibleScreenPlayout = async (): Promise<
			VoiceDebugScreenPlayout[]
		> => {
			const readings = await readScreenPlayout();
			const pairs = screenConsumers();

			const levels = await Promise.all(
				readings.map(async ({ did }) => {
					try {
						const stats = await pairs.get(did)?.audio?.getStats();

						return stats ? readInboundAudioLevel(stats) : undefined;
					} catch {
						return undefined;
					}
				}),
			);

			return readings.map((reading, index) =>
				isAudible(levels[index]) ? reading : { did: reading.did },
			);
		};

		const alignScreenPlayout = async () => {
			const readings = await audibleScreenPlayout();
			const pairs = screenConsumers();

			for (const did of [...playoutSync.keys()]) {
				if (!readings.some((reading) => reading.did === did)) {
					playoutSync.delete(did);
				}
			}

			for (const { did, audioAheadMs: ahead } of readings) {
				const previous = playoutSync.get(did) ?? INITIAL_PLAYOUT_SYNC;
				const next = stepPlayoutSync(previous, ahead);
				const pair = pairs.get(did);

				playoutSync.set(did, next);

				if (!pair || next === previous) continue;

				applyPlayoutDelay(pair.audio?.rtpReceiver, next.audioDelayMs);
				applyPlayoutDelay(pair.video?.rtpReceiver, next.videoDelayMs);

				if (
					next.audioDelayMs !== previous.audioDelayMs ||
					next.videoDelayMs !== previous.videoDelayMs
				) {
					log.info("aligned screen sound with the picture", {
						audioAheadMs: ahead,
						audioDelayMs: next.audioDelayMs,
						videoDelayMs: next.videoDelayMs,
					});
				}
			}
		};

		const debugSnapshot = async (): Promise<VoiceDebugSnapshot> => {
			const host = wsHost;
			const described = host ? server.describeNode?.(hostKey(host)) : undefined;
			const audioJobs: Promise<VoiceDebugAudio | undefined>[] = [];

			const own: [types.Producer | null, string][] = [
				[micProducer, "mic"],
				[screenAudioProducer, "screen"],
			];

			for (const [producer, source] of own) {
				if (!producer || producer.closed) continue;

				audioJobs.push(
					readAudio(() => producer.getStats(), {
						id: producer.id,
						direction: "send",
						did: viewer,
						source,
						paused: producer.paused,
					}),
				);
			}

			for (const consumer of consumers.values()) {
				if (consumer.kind !== "audio" || consumer.closed) continue;

				const owner = producers.owner(consumer.producerId);

				audioJobs.push(
					readAudio(() => consumer.getStats(), {
						id: consumer.id,
						direction: "recv",
						did: owner?.did,
						source: owner?.source,
						paused: consumer.paused,
					}),
				);
			}

			const [transports, audio, screenPlayout] = await Promise.all([
				Promise.all([
					readTransport(sendTransport, "send"),
					readTransport(recvTransport, "recv"),
				]),
				Promise.all(audioJobs),
				readScreenPlayout(),
			]);

			const samples = audio.filter(
				(sample): sample is VoiceDebugAudio => !!sample,
			);

			const live = new Set(samples.map((sample) => sample.id));

			for (const id of audioByteMarks.keys()) {
				if (!live.has(id)) audioByteMarks.delete(id);
			}

			return {
				node: host
					? {
							host: hostKey(host),
							id: described?.id,
							region: described?.region,
							relayOnly: relayOnly(),
							hops: joinedHops,
						}
					: null,
				failedHosts: recovery.failedHosts(),
				transports: transports.filter(
					(entry): entry is VoiceDebugTransport => !!entry,
				),
				audio: samples,
				video: latestVideoStats(),
				screenSync: screenCapture?.sync?.() ?? null,
				screenPlayout,
			};
		};

		createEffect(
			on(
				() => {
					const current = settings();

					return [current.outputVolume, current.speaker, volumes()] as const;
				},
				() => reapplyAudioSettings(),
				{ defer: true },
			),
		);

		createEffect(
			on(
				() => settings().noiseSuppression,
				(enabled) => suppressor?.setSuppression(enabled),
				{ defer: true },
			),
		);

		createEffect(
			on(
				() => settings().voiceGate,
				(enabled) => suppressor?.setGate(enabled),
				{ defer: true },
			),
		);

		createEffect(
			on(
				() => settings().inputVolume,
				(volume) => suppressor?.setInputGain(loudnessGain(volume)),
				{ defer: true },
			),
		);

		const savedMicrophone = createMemo(() => settings().microphone);
		const savedCamera = createMemo(() => settings().camera);

		createEffect(
			on(savedMicrophone, () => void switchMicrophone(), { defer: true }),
		);

		createEffect(on(savedCamera, () => void switchCamera(), { defer: true }));

		const stopDeviceWatch = media?.onDeviceChange?.(() =>
			reapplyAudioSettings(true),
		);

		const onVisibilityChange = () => {
			return schedulePreferences();
		};

		if (typeof document !== "undefined") {
			document.addEventListener("visibilitychange", onVisibilityChange);
		}

		const dispose = () => {
			stop();
			stopDeviceWatch?.();

			if (typeof document !== "undefined") {
				document.removeEventListener("visibilitychange", onVisibilityChange);
			}

			endedListeners.clear();
			movedListeners.clear();
			noticeListeners.clear();
			moveListeners.clear();
			screenShareListeners.clear();
			micListeners.clear();
			cameraOffListeners.clear();
			disposeRoot();
		};

		return {
			connection,
			start,
			stop,
			setMuted,
			setDeafened,
			setCamera,
			camera,
			onCameraOff: (listener) => {
				cameraOffListeners.add(listener);

				return () => cameraOffListeners.delete(listener);
			},
			shareScreen,
			stopScreen,
			applyScreenQuality,
			reportTileView,
			replayAudio,
			screenSharing,
			micAvailable,
			speakers,
			videos: () => Object.values(videoMap()),
			moderation,
			permissions,
			onEnded: (listener) => {
				endedListeners.add(listener);

				return () => endedListeners.delete(listener);
			},
			onMoved: (listener) => {
				movedListeners.add(listener);

				return () => movedListeners.delete(listener);
			},
			onNotice: (listener) => {
				noticeListeners.add(listener);

				return () => noticeListeners.delete(listener);
			},
			onMove: (listener) => {
				moveListeners.add(listener);

				return () => moveListeners.delete(listener);
			},
			host: () => wsHost ?? recovery.override() ?? server.appViewHost,
			debugSnapshot,
			onScreenShare: (listener) => {
				screenShareListeners.add(listener);

				return () => screenShareListeners.delete(listener);
			},
			onMicAvailable: (listener) => {
				micListeners.add(listener);

				return () => micListeners.delete(listener);
			},
			dispose,
		};
	});
};
