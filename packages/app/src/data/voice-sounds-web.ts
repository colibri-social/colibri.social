import { classifyThrown, createLogger } from "@colibri-social/lib";
import {
	applyAudioSink,
	DEFAULT_CONTEXT_SINK_ID,
	type SinkableOutput,
} from "./voice/audio-sink";

type WebSoundPlayerOptions<Sound extends string> = {
	sounds: Record<Sound, string>;
	gainFor: (sound: Sound, volume: number | undefined) => number;
	sink: () => string | undefined;
	onSinkChange: (listener: (force: boolean) => void) => () => void;
};

const log = createLogger("voice/sounds");

const UNLOCK_EVENTS = ["pointerdown", "keydown", "touchend"] as const;

export const RESUME_WINDOW_MS = 150;

const DEAD_STATES = new Set<string>(["interrupted", "closed"]);

const resumeInTime = (ctx: AudioContext) => {
	if (ctx.state === "running") return Promise.resolve(true);

	const resumed = ctx.resume().then(
		() => (ctx.state as AudioContextState) === "running",
		() => false,
	);

	const expired = new Promise<boolean>((resolve) => {
		setTimeout(() => resolve(false), RESUME_WINDOW_MS);
	});

	return Promise.race([resumed, expired]);
};

export const createWebSoundPlayer = <Sound extends string>(
	options: WebSoundPlayerOptions<Sound>,
): ((sound: Sound, volume?: number) => void) => {
	let context: AudioContext | undefined;
	let unlockBound = false;
	let routing: Promise<void> = Promise.resolve();
	let stopSinkWatch: (() => void) | undefined;
	let buffers = new Map<Sound, Promise<AudioBuffer | undefined>>();

	const route = (ctx: AudioContext, force: boolean) => {
		routing = routing
			.then(() =>
				applyAudioSink(ctx as AudioContext & SinkableOutput, options.sink(), {
					force,
					defaultId: DEFAULT_CONTEXT_SINK_ID,
				}),
			)
			.then(
				() => undefined,
				(error: unknown) => {
					log.warn("could not route sounds to the selected speaker", {
						code: classifyThrown(error).code,
					});
				},
			);
	};

	const discard = (ctx: AudioContext) => {
		if (context !== ctx) return;

		context = undefined;
		buffers = new Map();
		stopSinkWatch?.();
		stopSinkWatch = undefined;

		if (ctx.state !== "closed") void ctx.close().catch(() => {});
	};

	const ensureContext = () => {
		if (context) return context;
		if (typeof AudioContext === "undefined") return undefined;

		const created = new AudioContext({ latencyHint: "interactive" });

		context = created;
		route(created, true);
		stopSinkWatch = options.onSinkChange((force) => route(created, force));

		created.addEventListener("statechange", () => {
			if (DEAD_STATES.has(created.state)) discard(created);
		});

		return created;
	};

	const bindUnlock = () => {
		if (unlockBound || typeof window === "undefined") return;

		unlockBound = true;

		const unlock = () => {
			if (context && context.state !== "running") {
				void context.resume().catch(() => {});
			}
		};

		for (const name of UNLOCK_EVENTS) {
			window.addEventListener(name, unlock, { capture: true, passive: true });
		}
	};

	const load = (ctx: AudioContext, sound: Sound) => {
		const cached = buffers.get(sound);

		if (cached) return cached;

		const pending = fetch(options.sounds[sound])
			.then((response) => {
				if (!response.ok) throw new Error(`HTTP ${response.status}`);

				return response.arrayBuffer();
			})
			.then((data) => ctx.decodeAudioData(data))
			.catch(() => {
				buffers.delete(sound);

				return undefined;
			});

		buffers.set(sound, pending);

		return pending;
	};

	return (sound, volume) => {
		if (options.gainFor(sound, volume) <= 0) return;

		const ctx = ensureContext();

		if (!ctx) return;

		bindUnlock();

		void (async () => {
			const [resumed, buffer] = await Promise.all([
				resumeInTime(ctx),
				load(ctx, sound),
			]);

			await routing;

			const gain = options.gainFor(sound, volume);

			if (!buffer || !resumed || gain <= 0 || context !== ctx) return;

			const source = ctx.createBufferSource();

			source.buffer = buffer;

			const output = ctx.createGain();

			output.gain.value = gain;
			source.connect(output);
			output.connect(ctx.destination);

			source.addEventListener("ended", () => output.disconnect(), {
				once: true,
			});

			source.start();
		})();
	};
};
