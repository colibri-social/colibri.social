import { COLLECTIONS, SELF } from "@colibri-social/lexicons";
import { colibri } from "@colibri-social/lib";
import type { Records } from "../records/records.js";
import type { Transport } from "../transport.js";
import type { Did } from "../types.js";
import { isMissingSpace, type PreferencesSpace } from "./space.js";
import {
	type Block,
	type BlockRecord,
	type LeftThread,
	type Mute,
	type MuteRecord,
	type NotificationLevel,
	type PreferenceBackend,
	type Preferences,
	SETTINGS_FIELDS,
	type SettingsChange,
} from "./types.js";
import {
	decodeBlock,
	decodeMute,
	encodeBlock,
	encodeChange,
	encodeComposer,
	encodeLeftThread,
	encodeMute,
	fromWire,
} from "./wire.js";

/**
 * Options for `RemotePreferences`.
 */
export type RemotePreferencesOptions = {
	transport: Transport;
	records: Records;
	space: PreferencesSpace;
};

const stamped = <T extends object>(value: T) => {
	return { ...value, createdAt: new Date().toISOString() };
};

/**
 * Reads preferences from the AppView and writes them to both the
 * preferences space and the AppView. Each `put` method writes the record
 * first, then tells the AppView, and returns the AppView's merged result.
 */
export class RemotePreferences implements PreferenceBackend {
	private transport: Transport;
	private records: Records;
	private space: PreferencesSpace;

	constructor(options: RemotePreferencesOptions) {
		this.transport = options.transport;
		this.records = options.records;
		this.space = options.space;
	}

	/**
	 * Reads the account's preferences from the AppView.
	 */
	load = async (): Promise<Preferences> => {
		const output = await this.transport.query(
			colibri.actor.getPreferences.main,
		);

		return fromWire(output.preferences);
	};

	/**
	 * Saves a settings change. `current` must already include the change,
	 * because each touched record is written whole from it.
	 */
	putSettings = async (
		current: Preferences,
		change: SettingsChange,
	): Promise<Preferences> => {
		if (SETTINGS_FIELDS.some((field) => field in change)) {
			const settings = Object.fromEntries(
				SETTINGS_FIELDS.map((field) => [field, current[field]]),
			);

			await this.putOwn(COLLECTIONS.settings, SELF, settings);
		}

		if (change.client) {
			await this.putOwn(COLLECTIONS.clientPreferences, SELF, current.client);
		}

		if (change.composer) {
			await this.putOwn(
				COLLECTIONS.composerState,
				SELF,
				encodeComposer(current.composer),
			);
		}

		const result = await this.transport.procedure(
			colibri.actor.putSettings.main,
			{ body: encodeChange(change) },
		);

		return fromWire(result.preferences);
	};

	/**
	 * Sets the notification level for one Space. `undefined` removes the
	 * override so the account-wide level applies.
	 */
	putSpaceLevel = async (
		community: Did,
		level: NotificationLevel | undefined,
	): Promise<Preferences> => {
		if (level) {
			await this.putOwn(
				COLLECTIONS.spaceNotification,
				community,
				stamped({ level }),
			);
		} else {
			await this.records.space.delete(
				this.target(COLLECTIONS.spaceNotification, community),
			);
		}

		const result = await this.transport.procedure(
			colibri.actor.putSpaceNotification.main,
			{
				body: level ? { community, level } : { community, removeLevel: true },
			},
		);

		return fromWire(result.preferences);
	};

	/**
	 * Sets whether moderated messages stay hidden in one Space. `undefined`
	 * removes the override.
	 */
	putSpaceModeration = async (
		community: Did,
		hideModeratedMessages: boolean | undefined,
	): Promise<Preferences> => {
		if (hideModeratedMessages === undefined) {
			await this.records.space.delete(
				this.target(COLLECTIONS.spaceModeration, community),
			);
		} else {
			await this.putOwn(
				COLLECTIONS.spaceModeration,
				community,
				stamped({ hideModeratedMessages }),
			);
		}

		const result = await this.transport.procedure(
			colibri.actor.putSpaceModeration.main,
			{
				body:
					hideModeratedMessages === undefined
						? { community, remove: true }
						: { community, hideModeratedMessages },
			},
		);

		return fromWire(result.preferences);
	};

	/**
	 * Lists the mute records in the preferences space. Returns an empty list
	 * when the space doesn't exist yet.
	 */
	listMutes = async (): Promise<MuteRecord[]> => {
		const found = await this.listOwn(COLLECTIONS.mute);

		return found.flatMap((record) => {
			const mute = decodeMute(
				(record.value ?? {}) as Parameters<typeof decodeMute>[0],
			);

			return mute ? [{ rkey: record.rkey, mute }] : [];
		});
	};

	/**
	 * Writes a mute record. Doesn't tell the AppView. Follow up with
	 * `putMutes`.
	 */
	createMute = async (rkey: string, mute: Mute): Promise<void> => {
		await this.space.write(() =>
			this.records.space.create(
				this.target(COLLECTIONS.mute, rkey),
				encodeMute(mute),
			),
		);
	};

	/**
	 * Deletes a mute record. Doesn't tell the AppView. Follow up with
	 * `putMutes`.
	 */
	deleteMute = (rkey: string): Promise<void> => {
		return this.records.space.delete(this.target(COLLECTIONS.mute, rkey));
	};

	/**
	 * Sends the complete list of mutes to the AppView.
	 */
	putMutes = async (mutes: Mute[]): Promise<Preferences> => {
		const result = await this.transport.procedure(colibri.actor.putMutes.main, {
			body: { mutes: mutes.map(encodeMute) },
		});

		return fromWire(result.preferences);
	};

	/**
	 * Lists the block records in the preferences space. Returns an empty list
	 * when the space doesn't exist yet.
	 */
	listBlocks = async (): Promise<BlockRecord[]> => {
		const found = await this.listOwn(COLLECTIONS.block);

		return found.flatMap((record) => {
			const block = decodeBlock(record.value);

			return block ? [{ rkey: record.rkey, block }] : [];
		});
	};

	/**
	 * Writes a block record. Doesn't tell the AppView. Follow up with
	 * `putBlocks`.
	 */
	createBlock = async (rkey: string, block: Block): Promise<void> => {
		await this.space.write(() =>
			this.records.space.create(
				this.target(COLLECTIONS.block, rkey),
				encodeBlock(block),
			),
		);
	};

	/**
	 * Deletes a block record. Doesn't tell the AppView. Follow up with
	 * `putBlocks`.
	 */
	deleteBlock = (rkey: string): Promise<void> => {
		return this.records.space.delete(this.target(COLLECTIONS.block, rkey));
	};

	/**
	 * Sends the complete list of blocks to the AppView.
	 */
	putBlocks = async (blocks: Block[]): Promise<Preferences> => {
		const result = await this.transport.procedure(
			colibri.actor.putBlocks.main,
			{ body: { blocks: blocks.map(encodeBlock) } },
		);

		return fromWire(result.preferences);
	};

	/**
	 * Sends the complete list of threads the account left to the AppView.
	 */
	putLeftThreads = async (leftThreads: LeftThread[]): Promise<Preferences> => {
		const result = await this.transport.procedure(colibri.actor.putMutes.main, {
			body: { leftThreads: leftThreads.map(encodeLeftThread) },
		});

		return fromWire(result.preferences);
	};

	private target = (collection: string, rkey: string) => {
		return { space: this.space.space, collection, rkey };
	};

	private putOwn = async (
		collection: string,
		rkey: string,
		record: Record<string, unknown>,
	) => {
		await this.space.write(() =>
			this.records.space.put(this.target(collection, rkey), record),
		);
	};

	private listOwn = async (collection: string) => {
		try {
			return await this.records.space.list({
				space: this.space.space,
				collection,
			});
		} catch (error) {
			if (isMissingSpace(error)) return [];

			throw error;
		}
	};
}
