import type { Did, Presence, SpaceRef } from "@colibri-social/sdk";
import { createRoot } from "solid-js";
import { describe, expect, it } from "vitest";
import { createMockSource, setLatency } from "./mock/source";
import { createDataStore } from "./store";

const LOUNGE =
	"at://did:plc:colibrihqspace2a4b6c8d/space/social.colibri.beta.channel.voice/lounge" as SpaceRef;

const STANDUP =
	"at://did:plc:colibrihqspace2a4b6c8d/space/social.colibri.beta.channel.voice/standup" as SpaceRef;

const CALLER = "did:plc:voicecallervoicecaller00" as Did;

const ELSEWHERE =
	"at://did:plc:elsewherespace00000000/space/social.colibri.beta.channel.voice/den" as SpaceRef;

const until = async (check: () => boolean, timeout = 4000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const setup = () => {
	setLatency(0);

	const clock = { now: 0 };
	const source = createMockSource({ live: false });

	const store = createRoot(() =>
		createDataStore(source, { now: () => clock.now }),
	);

	return { source, store, clock };
};

const withHq = async () => {
	const context = setup();
	const { source, store } = context;

	await until(() => !!store.communities.value());

	const hq = store.communities
		.value()
		?.find((entry) => entry.did === "did:plc:colibrihqspace2a4b6c8d");

	if (!hq) throw new Error("hq missing");

	const space = store.space(hq);

	await until(() => !!space.members.value());

	const viewer = store.viewer.did;

	const member = space.members
		.value()
		?.find((entry) => entry.actor.did !== viewer)?.actor.did;

	if (!member) throw new Error("no member");

	await until(() => !!store.presenceOf(member));

	const setRemote = (presence: Presence) => {
		source.world.people.setPresence(member, presence);
	};

	const members = space.members as typeof space.members & {
		refresh: () => Promise<void>;
	};

	const setOwnRemote = (presence: Presence) => {
		source.world.people.setPresence(viewer, presence);
	};

	return {
		...context,
		member,
		viewer,
		setRemote,
		setOwnRemote,
		refresh: members.refresh,
	};
};

describe("voice state live events", () => {
	it("puts a caller into the roster on join and takes them out on leave", () => {
		const { source, store } = setup();

		source.emit({
			$type: "voiceStateEvent",
			did: CALLER,
			channel: LOUNGE,
			voice: { channel: LOUNGE },
		});

		expect(store.inVoice(LOUNGE)).toContain(CALLER);
		expect(store.presenceOf(CALLER)?.onlineState).toBe("online");

		source.emit({ $type: "voiceActivityEvent", did: CALLER, speaking: true });
		expect(store.isSpeaking(CALLER)).toBe(true);

		source.emit({ $type: "voiceStateEvent", did: CALLER, channel: LOUNGE });
		source.emit({ $type: "voiceActivityEvent", did: CALLER, speaking: false });
		expect(store.inVoice(LOUNGE)).not.toContain(CALLER);
		expect(store.presenceOf(CALLER)?.voice).toBeUndefined();
		expect(store.isSpeaking(CALLER)).toBe(false);
	});

	it("updates mute state and keeps the rest of the presence", () => {
		const { source, store } = setup();

		source.emit({
			$type: "presenceEvent",
			did: CALLER,
			presence: { onlineState: "dnd", status: { text: "focus" } },
		});

		source.emit({
			$type: "voiceStateEvent",
			did: CALLER,
			channel: LOUNGE,
			voice: { channel: LOUNGE },
		});

		source.emit({
			$type: "voiceStateEvent",
			did: CALLER,
			channel: LOUNGE,
			voice: { channel: LOUNGE, muted: true },
		});

		expect(store.presenceOf(CALLER)).toEqual({
			onlineState: "dnd",
			status: { text: "focus" },
			voice: { channel: LOUNGE, muted: true },
		});
	});

	it("ignores a late leave for a channel the caller already moved away from", () => {
		const { source, store } = setup();

		source.emit({
			$type: "voiceStateEvent",
			did: CALLER,
			channel: STANDUP,
			voice: { channel: STANDUP },
		});

		source.emit({ $type: "voiceStateEvent", did: CALLER, channel: LOUNGE });
		expect(store.inVoice(STANDUP)).toContain(CALLER);
	});

	it("keeps a join when a presence event without voice follows it", () => {
		const { source, store, clock } = setup();

		clock.now = 1_000;

		source.emit({
			$type: "voiceStateEvent",
			did: CALLER,
			channel: LOUNGE,
			voice: { channel: LOUNGE },
		});

		clock.now = 1_200;

		source.emit({
			$type: "presenceEvent",
			did: CALLER,
			presence: { onlineState: "away" },
		});

		expect(store.inVoice(LOUNGE)).toContain(CALLER);
		expect(store.presenceOf(CALLER)?.onlineState).toBe("away");
	});

	it("keeps a voice state through a later presence event", () => {
		const { source, store, clock } = setup();

		source.emit({
			$type: "voiceStateEvent",
			did: CALLER,
			channel: LOUNGE,
			voice: { channel: LOUNGE },
		});

		clock.now = 60_000;

		source.emit({
			$type: "presenceEvent",
			did: CALLER,
			presence: { onlineState: "online" },
		});

		expect(store.inVoice(LOUNGE)).toContain(CALLER);
	});

	it("takes no voice state from a presence event", () => {
		const { source, store } = setup();

		source.emit({
			$type: "presenceEvent",
			did: CALLER,
			presence: { onlineState: "online", voice: { channel: LOUNGE } },
		});

		expect(store.inVoice(LOUNGE)).not.toContain(CALLER);
		expect(store.presenceOf(CALLER)?.voice).toBeUndefined();
	});

	it("adds a participant the live stream missed on member refresh", async () => {
		const { store, refresh, member, setRemote, clock } = await withHq();

		clock.now = 10_000;
		setRemote({ onlineState: "online", voice: { channel: LOUNGE } });
		await refresh();

		await until(() => store.inVoice(LOUNGE).includes(member));
	});

	it("removes a stale participant on member refresh", async () => {
		const { source, store, refresh, member, setRemote, clock } = await withHq();

		clock.now = 1_000;

		source.emit({
			$type: "voiceStateEvent",
			did: member,
			channel: LOUNGE,
			voice: { channel: LOUNGE },
		});

		clock.now = 10_000;
		setRemote({ onlineState: "online" });
		await refresh();

		await until(() => !store.inVoice(LOUNGE).includes(member));
	});

	it("keeps a voice event that lands while the refresh is in flight", async () => {
		const { source, store, refresh, member, setRemote, clock } = await withHq();

		clock.now = 10_000;
		setRemote({ onlineState: "online", voice: { channel: LOUNGE } });

		const refreshed = refresh();

		source.emit({
			$type: "voiceStateEvent",
			did: member,
			channel: STANDUP,
			voice: { channel: STANDUP },
		});

		await refreshed;

		expect(store.inVoice(STANDUP)).toContain(member);
		expect(store.inVoice(LOUNGE)).not.toContain(member);
	});

	it("leaves a call in another Space alone on member refresh", async () => {
		const { source, store, refresh, member, setRemote, clock } = await withHq();

		clock.now = 1_000;

		source.emit({
			$type: "voiceStateEvent",
			did: member,
			channel: ELSEWHERE,
			voice: { channel: ELSEWHERE },
		});

		clock.now = 10_000;
		setRemote({ onlineState: "online" });
		await refresh();

		expect(store.inVoice(ELSEWHERE)).toContain(member);
	});

	it("shows the viewer in a call held on another device", async () => {
		const { store, refresh, viewer, setOwnRemote, clock } = await withHq();

		await until(() => !!store.presenceOf(viewer));

		clock.now = 10_000;
		setOwnRemote({ onlineState: "online", voice: { channel: LOUNGE } });
		await refresh();

		await until(() => store.inVoice(LOUNGE).includes(viewer));
	});

	it("keeps the viewer's own call through a member refresh", async () => {
		const { store, refresh, viewer, setOwnRemote, clock } = await withHq();

		await until(() => !!store.presenceOf(viewer));

		clock.now = 1_000;
		await store.setVoice({ channel: LOUNGE });

		clock.now = 10_000;
		setOwnRemote({ onlineState: "online" });
		await refresh();

		expect(store.inVoice(LOUNGE)).toContain(viewer);
	});
});
