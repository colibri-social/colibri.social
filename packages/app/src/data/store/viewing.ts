import type { SpaceRef } from "@colibri-social/sdk";
import { createEffect, on, onCleanup } from "solid-js";
import { DEVICE_KEYS, deviceString } from "../device-prefs";
import { readStored, writeStored } from "../persist";
import { createRecordStore } from "../record-store";
import { appVisible, trackActivity } from "../visibility";
import type { StoreCore } from "./core";
import { reportsActivity, watchesChannels } from "./helpers";
import type { RememberedThread } from "./types";

export const createViewing = (core: StoreCore) => {
	const { source, viewing, holds, feedControls } = core;

	const holdChannel = (ref: SpaceRef): (() => void) => {
		const held = holds.get(ref);

		if (held) held.count += 1;
		else {
			const watching = watchesChannels(source);

			holds.set(ref, {
				count: 1,
				release: watching ? source.watchChannel(ref) : () => {},
			});

			if (watching) void feedControls.get(ref)?.refreshIfStale();
		}

		let holding = true;

		return () => {
			if (!holding) return;

			holding = false;

			const entry = holds.get(ref);

			if (!entry) return;

			entry.count -= 1;

			if (entry.count > 0) return;

			holds.delete(ref);
			entry.release();
		};
	};

	if (watchesChannels(source)) {
		createEffect(
			on(viewing, (ref) => {
				if (!ref) return;

				onCleanup(holdChannel(ref));
			}),
		);

		createEffect(
			on(
				() => (appVisible() ? viewing() : undefined),
				(ref) => {
					if (!ref) return;

					source.viewChannel(ref);
					onCleanup(() => source.viewChannel(undefined));
				},
			),
		);
	}

	if (reportsActivity(source)) trackActivity(() => source.markActive());

	const lastChannels = createRecordStore<string>();
	const [lastSpace, setLastSpace] = deviceString(DEVICE_KEYS.lastSpace);
	const rememberedThreads = new Map<string, RememberedThread>();

	return {
		holdChannel,
		lastSpace: () => lastSpace(),
		lastChannel: (space: string) => {
			return (
				lastChannels.state[space] ?? readStored(DEVICE_KEYS.lastChannel(space))
			);
		},
		setLastChannel: (space: string, channel: string) => {
			lastChannels.put(space, channel);
			setLastSpace(space);
			writeStored(DEVICE_KEYS.lastChannel(space), channel);
		},
		rememberedThread: (space: string) => {
			return rememberedThreads.get(space);
		},
		rememberThread: (space: string, thread?: RememberedThread) => {
			if (thread) rememberedThreads.set(space, thread);
			else rememberedThreads.delete(space);
		},
	};
};
