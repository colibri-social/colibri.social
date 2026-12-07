import type { CommunityView } from "@colibri-social/sdk";
import {
	createEffect,
	createMemo,
	createSignal,
	onCleanup,
	runWithOwner,
	untrack,
} from "solid-js";
import { markStartup } from "../../startup-timing";
import type { StoreCore } from "./core";
import type { MutableLoad, SpaceData } from "./types";

export const BOOT_CAP_MS = 4_000;

export const createBoot = (
	core: StoreCore,
	communities: MutableLoad<CommunityView[]>,
	space: (community: CommunityView) => SpaceData,
) => {
	const { owner, coreReady, channels, viewing, memberStarts } = core;

	createEffect(() => {
		const list = communities.value();

		if (!list) return;

		untrack(() => {
			for (const entry of list) runWithOwner(owner, () => space(entry));
		});
	});

	const bootReady = createMemo(() => {
		const list = communities.value();

		if (!list) return false;

		for (const entry of list) {
			runWithOwner(owner, () => space(entry));

			if (!coreReady.get(entry.did)?.()) return false;
		}

		const ref = viewing();
		const feed = ref ? channels.get(ref) : undefined;

		return !feed || feed.ready();
	});

	createEffect(() => {
		if (bootReady()) markStartup("store-ready");
	});

	const [bootCapped, setBootCapped] = createSignal(false);
	const bootCap = setTimeout(() => setBootCapped(true), BOOT_CAP_MS);

	onCleanup(() => clearTimeout(bootCap));

	createEffect(() => {
		if (!bootReady() && !bootCapped()) return;

		const list = communities.value();

		if (!list) return;

		untrack(() => {
			for (const entry of list) memberStarts.get(entry.did)?.();
		});
	});

	return bootReady;
};
