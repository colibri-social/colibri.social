import { ColibriError, colibri, spaceAuthority } from "@colibri-social/lib";
import type { Records } from "../records/records.js";
import type { Transport } from "../transport.js";
import type { Did, SpaceRef, ThreadView } from "../types.js";
import type {
	CreateThreadInput,
	FollowThreadInput,
	MoveMessagesInput,
	MoveMessagesResult,
	RepointInput,
	ThreadTarget,
	UpdateThreadInput,
} from "./types.js";

type ThreadListing = { threads: ThreadView[]; complete: boolean };

const THREAD_PAGE_SIZE = 100;
const THREAD_PAGES = 5;
const THREAD_FOLLOW_COLLECTION = "social.colibri.beta.thread.follow";

/**
 * Threads in channels. Get it from `spaces.threads`.
 */
export class Threads {
	private transport: Transport;
	private records: Records;
	private spaceLoads = new Map<string, Promise<ThreadListing>>();

	constructor(transport: Transport, records: Records) {
		this.transport = transport;
		this.records = records;
	}

	/**
	 * Lists a channel's threads, reading at most 5 pages of 100.
	 *
	 * @throws `ColibriError` with code `ChannelNotFound` when `channel` isn't a
	 * channel reference.
	 */
	list = async (channel: SpaceRef): Promise<ThreadView[]> => {
		const community = spaceAuthority(channel);

		if (!community) {
			throw new ColibriError({
				code: "ChannelNotFound",
				method: colibri.thread.listThreads.main.nsid,
			});
		}

		const shared = await this.inSpace(community).catch(() => undefined);

		if (shared?.complete) {
			return shared.threads.filter((entry) => entry.channel === channel);
		}

		return (await this.paged(community, channel)).threads;
	};

	/**
	 * Lists every thread in a Space, reading at most 5 pages of 100.
	 * Concurrent calls for the same Space share one request.
	 *
	 * @returns The threads, and `complete: false` when more were left unread.
	 */
	inSpace = (community: Did | string): Promise<ThreadListing> => {
		const pending = this.spaceLoads.get(community);

		if (pending) return pending;

		const started = this.paged(community);

		this.spaceLoads.set(community, started);

		void started
			.catch(() => undefined)
			.finally(() => this.spaceLoads.delete(community));

		return started;
	};

	/**
	 * Fetches a thread.
	 */
	get = async (thread: SpaceRef): Promise<ThreadView> => {
		const result = await this.transport.query(colibri.thread.getThread.main, {
			params: { thread },
		});

		return result.thread;
	};

	/**
	 * Lists the DIDs of a thread's members.
	 */
	members = async (thread: SpaceRef): Promise<Did[]> => {
		const result = await this.transport.query(colibri.thread.listMembers.main, {
			params: { thread },
		});

		return result.members as Did[];
	};

	/**
	 * Opens a thread, optionally from a message. Needs the `thread.create`
	 * permission.
	 */
	create = async (input: CreateThreadInput): Promise<ThreadView> => {
		const result = await this.transport.procedure(colibri.thread.create.main, {
			body: input,
		});

		return result.thread;
	};

	/**
	 * Renames, closes, locks or restricts a thread. Changing who can see it
	 * needs the `thread.manage` permission.
	 */
	update = async (input: UpdateThreadInput): Promise<ThreadView> => {
		const result = await this.transport.procedure(colibri.thread.update.main, {
			body: input,
		});

		return result.thread;
	};

	/**
	 * Deletes a thread and its messages.
	 */
	delete = async (input: ThreadTarget): Promise<void> => {
		await this.transport.procedure(colibri.thread.delete.main, { body: input });
	};

	/**
	 * Moves a thread to another channel or anchor message. Needs the
	 * `thread.manage` permission.
	 */
	repoint = async (input: RepointInput): Promise<ThreadView> => {
		const result = await this.transport.procedure(colibri.thread.repoint.main, {
			body: input,
		});

		return result.thread;
	};

	/**
	 * Moves messages between a channel and a thread. Needs the `thread.move`
	 * permission.
	 */
	moveMessages = async (
		input: MoveMessagesInput,
	): Promise<MoveMessagesResult> => {
		return this.transport.procedure(colibri.thread.moveMessages.main, {
			body: input,
		});
	};

	/**
	 * Follows or unfollows a thread, by writing or deleting the account's follow
	 * record in it.
	 */
	follow = async (input: FollowThreadInput): Promise<void> => {
		const target = {
			space: input.thread,
			collection: THREAD_FOLLOW_COLLECTION,
			rkey: "self",
		};

		if (input.follow) {
			await this.records.space.put(target, {
				createdAt: new Date().toISOString(),
			});

			return;
		}

		await this.records.space.delete(target);
	};

	private paged = async (
		community: string,
		channel?: string,
	): Promise<ThreadListing> => {
		const threads: ThreadView[] = [];
		let cursor: string | undefined;

		for (let page = 0; page < THREAD_PAGES; page++) {
			const result = await this.transport.query(
				colibri.thread.listThreads.main,
				{
					params: {
						community,
						...(channel ? { channel } : {}),
						limit: THREAD_PAGE_SIZE,
						...(cursor ? { cursor } : {}),
					},
				},
			);

			threads.push(...result.threads);
			cursor = result.cursor;

			if (!cursor) break;
		}

		return { threads, complete: !cursor };
	};
}
