import type { VideoStatsSample } from "./video-stats";

export type CallProblem =
	| "voice ice not connected"
	| "voice ice failed"
	| "voice media lost"
	| "voice mic unavailable"
	| "screen encoder no frames"
	| "screen received no frames";

export type CallSignal = {
	name: CallProblem | "voice call summary";
	level: "info" | "warning";
	tags: Record<string, string>;
	details: Record<string, unknown>;
};

export type CallReporter = (signal: CallSignal) => void;

type ProblemEvidence = {
	details?: Record<string, unknown>;
	tags?: Record<string, string>;
};

export type CallHealthOptions = {
	report: CallReporter;
	context: () => Record<string, string>;
	now?: () => number;
};

export type CallHealth = {
	start: () => void;
	problem: (
		name: CallProblem,
		evidence?: ProblemEvidence | Promise<ProblemEvidence>,
	) => void;
	connected: (direction: "send" | "recv") => void;
	video: (
		samples: readonly VideoStatsSample[],
		watched: (id: string) => boolean,
	) => void;
	end: () => void;
};

type VideoPeak = {
	fps: number;
	bitrate: number;
};

type Receiver = {
	since: number;
	framed: boolean;
	bytesArrived: boolean;
};

export const SCREEN_RECEIVE_GRACE_MS = 8_000;

const emptyPeak = (): VideoPeak => {
	return { fps: 0, bitrate: 0 };
};

const raise = (peak: VideoPeak, sample: VideoStatsSample) => {
	peak.fps = Math.max(peak.fps, sample.fps ?? 0);
	peak.bitrate = Math.max(peak.bitrate, sample.bitrate ?? 0);
};

export const createCallHealth = (options: CallHealthOptions): CallHealth => {
	const now = options.now ?? Date.now;
	const fired = new Set<CallProblem>();
	const receivers = new Map<string, Receiver>();

	let startedAt: number | null = null;
	let sendConnected = false;
	let recvConnected = false;
	let screenSent = emptyPeak();
	let screenReceived = emptyPeak();

	const reset = () => {
		fired.clear();
		receivers.clear();
		sendConnected = false;
		recvConnected = false;
		screenSent = emptyPeak();
		screenReceived = emptyPeak();
	};

	const start = () => {
		reset();
		startedAt = now();
	};

	const problem: CallHealth["problem"] = (name, evidence = {}) => {
		if (startedAt === null || fired.has(name)) return;

		const context = options.context();
		const callSeconds = Math.round((now() - startedAt) / 1_000);

		fired.add(name);

		void Promise.resolve(evidence)
			.catch((): ProblemEvidence => ({}))
			.then(({ details, tags }) => {
				options.report({
					name,
					level: "warning",
					tags: { ...context, ...tags },
					details: { ...details, callSeconds },
				});
			});
	};

	const connected = (direction: "send" | "recv") => {
		if (direction === "send") sendConnected = true;
		else recvConnected = true;
	};

	const watchReceiver = (sample: VideoStatsSample) => {
		const at = now();

		const receiver = receivers.get(sample.id) ?? {
			since: at,
			framed: false,
			bytesArrived: false,
		};

		receivers.set(sample.id, receiver);

		if ((sample.fps ?? 0) > 0) receiver.framed = true;
		if ((sample.bitrate ?? 0) > 0) receiver.bytesArrived = true;

		if (receiver.framed || at - receiver.since < SCREEN_RECEIVE_GRACE_MS) {
			return;
		}

		problem("screen received no frames", {
			details: {
				bytesArrived: receiver.bytesArrived,
				...(sample.codec ? { codec: sample.codec } : {}),
				...(sample.candidateType
					? { candidateType: sample.candidateType }
					: {}),
			},
			tags: { "screen.bytes_arrived": String(receiver.bytesArrived) },
		});
	};

	const video: CallHealth["video"] = (samples, watched) => {
		if (startedAt === null) return;

		const live = new Set<string>();

		for (const sample of samples) {
			if (sample.source !== "screen") continue;

			if (sample.direction === "send") {
				raise(screenSent, sample);

				continue;
			}

			raise(screenReceived, sample);

			if (!watched(sample.id)) continue;

			live.add(sample.id);
			watchReceiver(sample);
		}

		for (const id of receivers.keys()) {
			if (!live.has(id)) receivers.delete(id);
		}
	};

	const end = () => {
		if (startedAt === null) return;

		const problems = [...fired].sort();

		if (problems.length > 0) {
			options.report({
				name: "voice call summary",
				level: "info",
				tags: {
					...options.context(),
					"call.send_connected": String(sendConnected),
					"call.recv_connected": String(recvConnected),
				},
				details: {
					problems,
					callSeconds: Math.round((now() - startedAt) / 1_000),
					sendConnected,
					recvConnected,
					screenSentPeakFps: screenSent.fps,
					screenSentPeakBitrate: screenSent.bitrate,
					screenReceivedPeakFps: screenReceived.fps,
					screenReceivedPeakBitrate: screenReceived.bitrate,
				},
			});
		}

		startedAt = null;
		reset();
	};

	return { start, problem, connected, video, end };
};
