import "../../app.css";
import type { SpaceRef } from "@colibri-social/sdk";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { skeyOf } from "../../data/ids";
import { createMockSource, setLatency } from "../../data/mock/source";
import { createDataStore, DataContext } from "../../data/store";
import { setVoiceSoundPlayer } from "../../data/voice";
import { Providers } from "../../providers";
import { MobileShell } from "../../shell/MobileShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d";
const OWLS = "did:plc:nightowlsartclub3e5f7g9h";

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

let dispose: (() => void) | undefined;

afterEach(() => {
	dispose?.();
	dispose = undefined;
	document.body.innerHTML = "";
});

const railVoice = () => {
	return document
		.querySelector(`[data-rail-id="${HQ}"] [data-rail-voice]`)
		?.getAttribute("data-rail-voice");
};

it("follows voice activity in a muted Space that isn't open", async () => {
	setLatency(0);
	setVoiceSoundPlayer(() => {});
	history.replaceState(null, "", `/app/c/${OWLS}`);

	const source = createMockSource({ live: false });
	const store = createDataStore(source);
	const host = document.createElement("div");

	host.style.cssText = "position:fixed;inset:0;width:402px;height:874px";
	document.body.append(host);

	dispose = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<MobileShell />
				</Providers>
			</DataContext.Provider>
		),
		host,
	);

	const lounge = source.world.spaces
		.find((space) => space.seed.key === "hq")
		?.channels.find((channel) => skeyOf(channel.view.space) === "lounge")?.view
		.space as SpaceRef;

	await until(() => railVoice() === "voice");
	store.spaceNotifications.setMuted(HQ, true);
	await until(() => store.spaceNotifications.isMuted(HQ));
	expect(railVoice()).toBe("voice");

	const people = [...store.inVoice(lounge)];
	const sharer = people[0];

	if (!sharer) throw new Error("Nobody in the lounge");

	source.emit({
		$type: "voiceStateEvent",
		did: sharer,
		channel: lounge,
		voice: { channel: lounge, screen: true },
	});

	await until(() => railVoice() === "screen");

	for (const did of people) {
		source.emit({ $type: "voiceStateEvent", did, channel: lounge });
	}

	await until(() => railVoice() === undefined);
});
