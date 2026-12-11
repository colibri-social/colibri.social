import type { CommunityView } from "@colibri-social/sdk";
import {
	createEffect,
	createMemo,
	createSignal,
	onCleanup,
	runWithOwner,
} from "solid-js";
import { watchMediaExpiry } from "../media-expiry";
import { keepUnchanged } from "../merge";
import { orderCommunities } from "../preferences/order";
import type { StoreCore } from "./core";
import { appViewHost, unavailableRetryDelay } from "./helpers";
import { createLoad } from "./load";
import type { MutableLoad, UnavailableSpace } from "./types";

export const createCommunities = (core: StoreCore) => {
	const { source, snapshot, owner, persist, spaceCache } = core;

	const loadedCommunities = createLoad(
		() => source.listCommunities(),
		"community.list",
		snapshot?.communities,
	);

	const orderedCommunities = createMemo(() =>
		orderCommunities(
			loadedCommunities.value(),
			source.preferences.communityOrder(),
		),
	);

	const communities: MutableLoad<CommunityView[]> = {
		...loadedCommunities,
		value: orderedCommunities,
		update: (change) =>
			loadedCommunities.update((current) =>
				keepUnchanged(current, change(current)),
			),
	};

	const knownCommunities = new Map<string, CommunityView>(
		(snapshot?.communities ?? []).map((view) => [view.did, view]),
	);

	const unavailableSpaces = createMemo<UnavailableSpace[]>(() => {
		for (const view of loadedCommunities.value() ?? []) {
			knownCommunities.set(view.did, view);
		}

		return source.unavailableCommunities().map((entry) => {
			const known = knownCommunities.get(entry.did);

			return {
				did: entry.did,
				managingApp: entry.managingApp,
				host: appViewHost(entry.managingApp),
				name: known?.name,
				picture: known?.picture,
			};
		});
	});

	const [retryAttempt, setRetryAttempt] = createSignal(0);

	runWithOwner(owner, () => {
		const waiting = createMemo(() => unavailableSpaces().length > 0);

		createEffect(() => {
			if (!waiting()) {
				setRetryAttempt(0);

				return;
			}

			const attempt = retryAttempt();

			const timer = setTimeout(() => {
				setRetryAttempt(attempt + 1);
				void communities.refresh();
			}, unavailableRetryDelay(attempt));

			const restart = () => {
				return setRetryAttempt(0);
			};

			if (typeof window !== "undefined") {
				window.addEventListener("focus", restart);
			}

			onCleanup(() => {
				clearTimeout(timer);

				if (typeof window !== "undefined") {
					window.removeEventListener("focus", restart);
				}
			});
		});
	});

	persist(() => {
		const list = loadedCommunities.value();

		if (!list) return;

		const kept = unavailableSpaces().flatMap((entry) => {
			const known = knownCommunities.get(entry.did);

			return known ? [known] : [];
		});

		spaceCache?.offerCommunities([...list, ...kept]);
	});

	runWithOwner(owner, () => {
		const mediaExpiry = watchMediaExpiry({
			refresh: () => void communities.refresh(),
			window: typeof window === "undefined" ? undefined : window,
			document: typeof document === "undefined" ? undefined : document,
		});

		createEffect(() => {
			const views = loadedCommunities.value() ?? [];

			mediaExpiry.track(views.flatMap((view) => [view.picture, view.banner]));
		});

		onCleanup(() => mediaExpiry.dispose());
	});

	return {
		loadedCommunities,
		communities,
		unavailableSpaces,
		retryUnavailable: () => {
			setRetryAttempt(0);

			return communities.refresh();
		},
	};
};

export type Communities = ReturnType<typeof createCommunities>;
