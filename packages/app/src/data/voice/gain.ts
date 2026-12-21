import { classifyThrown, createLogger } from "@colibri-social/lib";

const log = createLogger("voice");

type BoostNode = {
	connect: (target: never) => unknown;
	disconnect: () => void;
};

type BoostGainNode = BoostNode & { gain: { value: number } };

type BoostDestinationNode = BoostNode & { stream: MediaStream };

export type BoostAudioContext = {
	state?: string;
	createMediaStreamSource: (stream: MediaStream) => BoostNode;
	createGain: () => BoostGainNode;
	createMediaStreamDestination: () => BoostDestinationNode;
	resume?: () => Promise<void>;
	addEventListener?: (type: "statechange", listener: () => void) => void;
	removeEventListener?: (type: "statechange", listener: () => void) => void;
};

export type BoostableElement = {
	srcObject: MediaProvider | null;
	volume: number;
	muted: boolean;
	autoplay: boolean;
	play(): Promise<void>;
	pause(): void;
};

export type AudioBoost = {
	apply: (gain: number) => void;
	dispose: () => void;
};

type Graph = {
	context: BoostAudioContext;
	source: BoostNode;
	gain: BoostGainNode;
	destination: BoostDestinationNode;
	holder: BoostableElement;
};

const reportedFailures = new WeakSet<object>();

export const playAudio = (el: Pick<BoostableElement, "play">) => {
	el.play().catch((thrown: unknown) => {
		if (reportedFailures.has(el)) return;

		reportedFailures.add(el);

		log.warn("could not play a participant's audio", {
			code: classifyThrown(thrown, { method: "voice.play" }).code,
		});
	});
};

export const browserAudioContext = (): BoostAudioContext | undefined => {
	return typeof AudioContext === "undefined"
		? undefined
		: (new AudioContext() as unknown as BoostAudioContext);
};

export const createAudioBoost = (options: {
	el: BoostableElement;
	stream: MediaStream;
	context: () => BoostAudioContext | undefined;
	createHolder: () => BoostableElement;
}): AudioBoost => {
	let graph: Graph | undefined;
	let unavailable = false;

	const plain = () => {
		options.el.srcObject = options.stream;
		options.el.volume = 1;
		playAudio(options.el);
	};

	const teardown = () => {
		if (!graph) return;

		const current = graph;

		graph = undefined;
		current.context.removeEventListener?.("statechange", onStateChange);
		current.source.disconnect();
		current.gain.disconnect();
		current.holder.pause();
		current.holder.srcObject = null;
	};

	const onStateChange = () => {
		if (graph?.context.state !== "interrupted") return;

		teardown();
		plain();
	};

	const build = (): Graph | undefined => {
		if (graph || unavailable) return graph;

		try {
			const context = options.context();

			if (!context) {
				unavailable = true;

				return undefined;
			}

			if (context.state === "interrupted") return undefined;

			const source = context.createMediaStreamSource(options.stream);
			const gain = context.createGain();
			const destination = context.createMediaStreamDestination();

			source.connect(gain as never);
			gain.connect(destination as never);

			if (context.state === "suspended") {
				void context.resume?.().catch(() => undefined);
			}

			const holder = options.createHolder();

			holder.muted = true;
			holder.autoplay = true;
			holder.srcObject = options.stream;
			holder.play().catch(() => undefined);
			graph = { context, source, gain, destination, holder };
			context.addEventListener?.("statechange", onStateChange);
			options.el.srcObject = destination.stream;
			playAudio(options.el);

			return graph;
		} catch (thrown) {
			unavailable = true;

			log.warn("louder than 100% isn't available here", {
				code: classifyThrown(thrown, { method: "voice.boost" }).code,
			});

			return undefined;
		}
	};

	return {
		apply: (value) => {
			const level = Math.max(0, value);

			if (level <= 1) {
				if (graph) {
					teardown();
					plain();
				}

				options.el.volume = level;

				return;
			}

			const active = build();

			if (!active) {
				options.el.volume = 1;

				return;
			}

			options.el.volume = 1;
			active.gain.gain.value = level;
		},
		dispose: teardown,
	};
};
