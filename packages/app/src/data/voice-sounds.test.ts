import { afterEach, beforeEach, expect, it, vi } from "vitest";

type SoundsModule = typeof import("./voice-sounds");
type WebModule = typeof import("./voice-sounds-web");

class FakeAudioContext {
	static instances: FakeAudioContext[] = [];
	static missing = new Set<string>();
	static routable = true;
	state: AudioContextState = "running";
	sinkId = "";
	destination = {};
	events: string[] = [];
	gains: number[] = [];
	setSinkId?: (id: string) => Promise<void>;

	constructor() {
		FakeAudioContext.instances.push(this);

		if (FakeAudioContext.routable) {
			this.setSinkId = vi.fn(async (id: string) => {
				if (FakeAudioContext.missing.has(id)) {
					throw new DOMException("gone", "NotFoundError");
				}

				this.sinkId = id;
				this.events.push(`sink:${id}`);
			});
		}
	}

	listeners = new Set<() => void>();
	closed = false;

	addEventListener(_type: string, listener: () => void) {
		this.listeners.add(listener);
	}

	enterState(state: AudioContextState | "interrupted") {
		this.state = state as AudioContextState;

		for (const listener of this.listeners) listener();
	}

	async close() {
		this.closed = true;
	}

	async resume() {}

	async decodeAudioData() {
		return {};
	}

	createBufferSource() {
		return {
			buffer: null,
			connect: () => {},
			addEventListener: () => {},
			start: () => this.events.push(`start:${this.sinkId}`),
		};
	}

	createGain() {
		const node = {
			gain: { value: 1 },
			connect: () => this.gains.push(node.gain.value),
			disconnect: () => {},
		};

		return node;
	}
}

let sounds: SoundsModule;
let web: WebModule;

const context = () => {
	const created = FakeAudioContext.instances[0];

	if (!created) throw new Error("no audio context");

	return created;
};

beforeEach(async () => {
	FakeAudioContext.instances = [];
	FakeAudioContext.missing = new Set();
	FakeAudioContext.routable = true;
	vi.stubGlobal("AudioContext", FakeAudioContext);

	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(new ArrayBuffer(8))),
	);

	vi.resetModules();
	sounds = await import("./voice-sounds");
	web = await import("./voice-sounds-web");
});

afterEach(() => {
	vi.unstubAllGlobals();
});

it("routes call sounds to the saved speaker before playing", async () => {
	sounds.setSoundEffectsSink("speaker-1");
	sounds.createVoiceSoundPlayer()("join");
	await vi.waitFor(() => expect(context().events).toContain("start:speaker-1"));
	expect(context().events).toEqual(["sink:speaker-1", "start:speaker-1"]);
});

it("follows the speaker when the setting changes", async () => {
	const play = sounds.createVoiceSoundPlayer();

	play("mute");
	await vi.waitFor(() => expect(context().events).toContain("start:"));
	sounds.setSoundEffectsSink("speaker-2");
	play("unmute");
	await vi.waitFor(() => expect(context().events).toContain("start:speaker-2"));
	sounds.setSoundEffectsSink(undefined);
	await vi.waitFor(() => expect(context().sinkId).toBe(""));
	expect(context().setSinkId).toHaveBeenLastCalledWith("");
});

it("plays on the default device when the saved speaker is missing", async () => {
	FakeAudioContext.missing.add("unplugged");
	sounds.setSoundEffectsSink("unplugged");
	sounds.createVoiceSoundPlayer()("leave");
	await vi.waitFor(() => expect(context().events).toContain("start:"));
	expect(context().setSinkId).toHaveBeenCalledWith("unplugged");
	expect(context().setSinkId).toHaveBeenLastCalledWith("");
});

it("moves back to the saved speaker once it reappears", async () => {
	FakeAudioContext.missing.add("headset");
	sounds.setSoundEffectsSink("headset");

	const play = sounds.createVoiceSoundPlayer();

	play("join");
	await vi.waitFor(() => expect(context().events).toContain("start:"));
	FakeAudioContext.missing.delete("headset");
	sounds.refreshSoundEffectsSink();
	play("leave");
	await vi.waitFor(() => expect(context().events).toContain("start:headset"));
});

it("plays without routing where audio contexts cannot pick a speaker", async () => {
	FakeAudioContext.routable = false;
	sounds.setSoundEffectsSink("speaker-1");
	sounds.createVoiceSoundPlayer()("join");
	await vi.waitFor(() => expect(context().events).toEqual(["start:"]));
});

it("plays each sound at the volume of its group", async () => {
	sounds.setSoundEffectsVolumes({ ping: 50, presence: 30, mic: 80, video: 0 });

	const play = sounds.createVoiceSoundPlayer();

	play("join");
	await vi.waitFor(() => expect(context().gains).toHaveLength(1));
	play("undeafen");
	await vi.waitFor(() => expect(context().gains).toHaveLength(2));
	play("screenShared");
	await new Promise((resolve) => setTimeout(resolve, 50));
	expect(context().gains).toEqual([0.3, 0.8]);
});

it("plays the notification ping at half volume by default", async () => {
	const play = sounds.createSoundPlayer({ ping: "/ping.wav" });

	play("ping");
	await vi.waitFor(() => expect(context().gains).toEqual([0.5]));
});

it("plays a preview at the given volume even when its group is muted", async () => {
	sounds.setSoundEffectsVolumes({
		ping: 0,
		presence: 100,
		mic: 100,
		video: 100,
	});

	sounds.createSoundPlayer({ ping: "/ping.wav" })("ping", 25);
	await vi.waitFor(() => expect(context().gains).toEqual([0.25]));
});

it("drops a sound when the audio context stays stuck instead of playing it late", async () => {
	const play = sounds.createVoiceSoundPlayer();

	play("join");
	await vi.waitFor(() => expect(context().events).toContain("start:"));

	let release = () => {};

	context().state = "suspended";

	context().resume = () =>
		new Promise<void>((resolve) => {
			release = () => {
				context().state = "running";
				resolve();
			};
		});

	play("mute");
	play("unmute");

	await new Promise((resolve) =>
		setTimeout(resolve, web.RESUME_WINDOW_MS + 50),
	);

	release();
	await new Promise((resolve) => setTimeout(resolve, 20));

	expect(context().events.filter((event) => event.startsWith("start"))).toEqual(
		["start:"],
	);

	play("mute");

	await vi.waitFor(() =>
		expect(
			context().events.filter((event) => event.startsWith("start")),
		).toEqual(["start:", "start:"]),
	);
});

it("replaces an interrupted audio context on the next sound", async () => {
	const play = sounds.createVoiceSoundPlayer();

	play("join");
	await vi.waitFor(() => expect(context().events).toContain("start:"));

	const first = context();

	first.enterState("interrupted");

	expect(first.closed).toBe(true);

	play("mute");

	await vi.waitFor(() => {
		expect(FakeAudioContext.instances).toHaveLength(2);
		expect(FakeAudioContext.instances[1]?.events).toContain("start:");
	});

	expect(first.events.filter((event) => event.startsWith("start"))).toEqual([
		"start:",
	]);
});
