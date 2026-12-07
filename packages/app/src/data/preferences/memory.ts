import {
	type Block,
	DEFAULT_PREFERENCES,
	type Mute,
	muteKey,
	type PreferenceBackend,
	type Preferences,
} from "@colibri-social/sdk/preferences";

export const createMemoryPreferenceBackend = (
	initial: Partial<Preferences> = {},
) => {
	let state: Preferences = { ...DEFAULT_PREFERENCES, ...initial };

	const records = new Map<string, Mute>(
		state.mutes.map((mute, index) => [`seed${index}`, mute]),
	);

	const blockRecords = new Map<string, Block>(
		state.blocks.map((block, index) => [`seed${index}`, block]),
	);

	const backend: PreferenceBackend = {
		load: async () => state,
		putSettings: async (_current, change) => {
			state = { ...state, ...change };

			return state;
		},
		putSpaceLevel: async (community, level) => {
			const { [community]: _, ...rest } = state.spaceLevels;

			state = {
				...state,
				spaceLevels: level ? { ...rest, [community]: level } : rest,
			};

			return state;
		},
		putSpaceModeration: async (community, hideModeratedMessages) => {
			const { [community]: _, ...rest } = state.spaceModeration;

			state = {
				...state,
				spaceModeration:
					hideModeratedMessages === undefined
						? rest
						: { ...rest, [community]: hideModeratedMessages },
			};

			return state;
		},
		listMutes: async () => [...records].map(([rkey, mute]) => ({ rkey, mute })),
		createMute: async (rkey, mute) => {
			records.set(rkey, mute);
		},
		deleteMute: async (rkey) => {
			records.delete(rkey);
		},
		putMutes: async (mutes) => {
			state = { ...state, mutes: [...mutes] };

			return state;
		},
		listBlocks: async () =>
			[...blockRecords].map(([rkey, block]) => ({ rkey, block })),
		createBlock: async (rkey, block) => {
			blockRecords.set(rkey, block);
		},
		deleteBlock: async (rkey) => {
			blockRecords.delete(rkey);
		},
		putBlocks: async (blocks) => {
			state = { ...state, blocks: [...blocks] };

			return state;
		},
		putLeftThreads: async (leftThreads) => {
			state = { ...state, leftThreads: [...leftThreads] };

			return state;
		},
	};

	return {
		backend,
		state: () => state,
		records: () =>
			[...records].map(([rkey, mute]) => ({
				rkey,
				key: muteKey(mute.subject),
			})),
		blockRecords: () =>
			[...blockRecords].map(([rkey, block]) => ({
				rkey,
				subject: block.subject,
			})),
	};
};
