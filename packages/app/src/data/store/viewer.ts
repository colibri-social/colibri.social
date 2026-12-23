import type { Presence, ProfileView, VoiceState } from "@colibri-social/sdk";
import { untrack } from "solid-js";
import { reconcile } from "solid-js/store";
import type { StatusInput } from "../source";
import type { StoreCore } from "./core";
import { type PresenceState, withVoice } from "./presence";
import type { ProfileDraft, ProfileSaveProgress } from "./types";

export const persistViewer = (core: StoreCore) => {
	const { viewer } = core;

	core.persist(() => {
		const profile: Record<string, unknown> = {};

		for (const key of Object.keys(viewer)) {
			if (key !== "presence") profile[key] = viewer[key as keyof ProfileView];
		}

		if (viewer.did) core.spaceCache?.offerViewer(profile as ProfileView);
	});
};

export const createViewerActions = (core: StoreCore, state: PresenceState) => {
	const { source, viewer, setViewer, memberLoads } = core;
	const { presences, presence, seededPresence, setOwnCall } = state;

	const applyViewer = (next: ProfileView) => {
		const { presence: nextPresence, ...profile } = next;

		setViewer(reconcile({ ...profile, presence: viewer.presence }));

		const known = untrack(() => presence[next.did]);

		if (nextPresence && (!known || seededPresence.has(next.did))) {
			seededPresence.delete(next.did);
			presences.put(next.did, nextPresence);
		}

		for (const load of memberLoads.values()) {
			load.update((list) =>
				list.map((member) =>
					member.actor.did === next.did
						? {
								...member,
								actor: {
									...member.actor,
									preferredBadge: undefined,
									...profile,
								},
							}
						: member,
				),
			);
		}
	};

	const uploadImage = async (
		file: File | null | undefined,
		onProgress: (fraction: number) => void,
	) => {
		if (!file) return file;

		return source.uploadBlob(file, { onProgress, destination: "repo" });
	};

	const saveProfile = async (
		draft: ProfileDraft,
		options: { onProgress?: (progress: ProfileSaveProgress) => void } = {},
	) => {
		const progress: ProfileSaveProgress = {};

		const report = (part: keyof ProfileSaveProgress) => {
			return (fraction: number) => {
				progress[part] = fraction;
				options.onProgress?.({ ...progress });
			};
		};

		const synced = draft.syncBluesky;
		const pronouns = draft.pronouns?.trim();

		const [avatar, banner] = await Promise.all([
			synced ? undefined : uploadImage(draft.avatar, report("avatar")),
			synced ? undefined : uploadImage(draft.banner, report("banner")),
		]);

		const next = await source.putProfile({
			syncBluesky: synced,
			displayName: synced ? undefined : draft.displayName.trim(),
			description: synced ? undefined : draft.description.trim(),
			pronouns: synced && pronouns === "" ? null : pronouns,
			avatar,
			banner,
			theme: draft.theme,
			...(draft.preferredBadge !== undefined
				? { preferredBadge: draft.preferredBadge }
				: {}),
		});

		applyViewer(next);
	};

	const setStatus = async (input: StatusInput) => {
		const next = await source.setStatus(input);

		presences.put(viewer.did, withVoice(next, presence[viewer.did]?.voice));
	};

	const setVoice = async (voice: VoiceState | undefined) => {
		const current = presence[viewer.did];
		const previous = current ? { ...current } : undefined;

		const optimistic: Presence = {
			...(previous ?? { onlineState: "online" }),
		};

		if (voice) optimistic.voice = voice;
		else delete optimistic.voice;

		setOwnCall(!!voice);
		presences.put(viewer.did, optimistic);

		try {
			const next = await source.setVoice(voice);

			presences.put(viewer.did, next);
		} catch (error) {
			setOwnCall(!!previous?.voice);
			presences.put(viewer.did, previous ?? { onlineState: "online" });

			throw error;
		}
	};

	const setOnlineState = async (onlineState: Presence["onlineState"]) => {
		const current = presence[viewer.did];
		const previous = current ? { ...current } : undefined;

		presences.put(viewer.did, { ...(current ?? {}), onlineState });

		try {
			const next = await source.setStatus({ onlineState });

			presences.put(viewer.did, withVoice(next, presence[viewer.did]?.voice));
		} catch (error) {
			if (previous) {
				presences.put(
					viewer.did,
					withVoice(previous, presence[viewer.did]?.voice),
				);
			}

			throw error;
		}
	};

	return { applyViewer, saveProfile, setStatus, setVoice, setOnlineState };
};
