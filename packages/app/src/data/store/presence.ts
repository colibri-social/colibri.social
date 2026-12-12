import type {
	Did,
	MemberView,
	Presence,
	SpaceRef,
	VoiceState,
} from "@colibri-social/sdk";
import { batch, createMemo, untrack } from "solid-js";
import { createStore } from "solid-js/store";
import { createRecordStore } from "../record-store";
import type { StoreCore } from "./core";
import { communityOfRef } from "./helpers";

export const withVoice = (
	current: Presence,
	voice: VoiceState | undefined,
): Presence => {
	const { voice: _previous, ...rest } = current;

	return voice ? { ...rest, voice } : rest;
};

export const createPresence = (core: StoreCore) => {
	const { snapshot, persist, spaceCache, clock, viewer } = core;

	const presences = createRecordStore<Presence>(
		snapshot?.presence ? { ...snapshot.presence } : {},
	);

	const presence = presences.state;
	const seededPresence = new Set(Object.keys(snapshot?.presence ?? {}));
	const voiceTouchedAt = new Map<string, number>();

	let ownCall = false;

	const setOwnCall = (active: boolean) => {
		ownCall = active;
	};

	persist(() => {
		const known: Record<string, Presence> = {};

		for (const did of Object.keys(presence)) {
			const entry = presence[did];

			if (entry) known[did] = entry;
		}

		spaceCache?.offerPresence(known);
	});

	const [speaking, setSpeaking] = createStore<Record<string, boolean>>({});

	const voiceRoster = createMemo(() => {
		const roster = new Map<string, Did[]>();

		for (const did of Object.keys(presence)) {
			const channel = presence[did]?.voice?.channel;

			if (!channel) continue;

			const entry = roster.get(channel);

			if (entry) entry.push(did as Did);
			else roster.set(channel, [did as Did]);
		}

		return roster;
	});

	const applyVoiceState = (
		did: Did,
		channel: SpaceRef,
		voice: VoiceState | undefined,
	) => {
		voiceTouchedAt.set(did, clock());

		presences.update(did, (current) => {
			if (voice) return { onlineState: "online", ...current, voice };
			if (current?.voice?.channel !== channel) return current;

			const { voice: _left, ...rest } = current;

			return rest;
		});
	};

	const reconcileVoice = (
		community: Did,
		members: readonly MemberView[],
		startedAt: number,
	) => {
		const inCommunity = (voice: VoiceState | undefined) => {
			return !!voice && communityOfRef(voice.channel) === community;
		};

		batch(() => {
			for (const member of members) {
				const did = member.actor.did;
				const current = untrack(() => presence[did]);
				const fetched = member.actor.presence?.voice;
				const touched = voiceTouchedAt.get(did);

				if (!current || (did === viewer.did && ownCall)) continue;
				if (touched !== undefined && touched >= startedAt) continue;
				if (!inCommunity(fetched) && !inCommunity(current.voice)) continue;
				if (current.voice?.channel === fetched?.channel) continue;

				presences.put(did, withVoice(current, fetched));

				if (!fetched) setSpeaking(did, false);
			}
		});
	};

	return {
		presences,
		presence,
		seededPresence,
		voiceTouchedAt,
		speaking,
		setSpeaking,
		voiceRoster,
		applyVoiceState,
		reconcileVoice,
		setOwnCall,
	};
};

export type PresenceState = ReturnType<typeof createPresence>;
