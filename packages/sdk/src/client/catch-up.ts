import {
	classifyThrown,
	colibri,
	createLogger,
	tidAt,
} from "@colibri-social/lib";
import type { LiveConnection } from "../live/live-connection.js";
import type { MessageEvent } from "../live/typed-events.js";
import type { LiveStatus } from "../live/types.js";
import { byPlacement, placementOf } from "../messages/order.js";
import type { KeyValueStore } from "../store.js";
import type { Transport } from "../transport.js";
import { type ChannelView, type MessageView, TEXT_CHANNEL } from "../types.js";

export type CatchUpOptions = {
	did: string;
	store: KeyValueStore;
	transport: Transport;
	live: LiveConnection;
	enabled: boolean;
	deliver: (event: MessageEvent, caughtUp: boolean) => void;
	now?: () => number;
};

type CatchUpState = {
	seenAt?: number;
	channels: Record<string, string>;
};

const log = createLogger("client/catch-up");

const STORAGE_KEY = "colibri.catchup.v1";
const HEARTBEAT_MS = 30_000;
const SLACK_MS = 60_000;
const PAGE_SIZE = 100;
const MAX_PAGES = 10;
const RECENT_LIMIT = 2000;

const parseState = (raw: string | undefined): CatchUpState => {
	if (!raw) return { channels: {} };

	try {
		const parsed = JSON.parse(raw) as Partial<CatchUpState>;

		return {
			seenAt: typeof parsed.seenAt === "number" ? parsed.seenAt : undefined,
			channels: parsed.channels ?? {},
		};
	} catch {
		return { channels: {} };
	}
};

export class CatchUp {
	private options: CatchUpOptions;
	private key: string;
	private state: CatchUpState;
	private recent = new Set<string>();
	private stops: (() => void)[] = [];
	private heartbeat: ReturnType<typeof setInterval> | undefined;
	private now: () => number;
	private dirty = false;
	private closed = false;
	private running: Promise<void> | undefined;

	constructor(options: CatchUpOptions) {
		this.options = options;
		this.now = options.now ?? Date.now;
		this.key = `${STORAGE_KEY}:${options.did}`;
		this.state = parseState(options.store.get(this.key));

		this.stops.push(
			options.live.on("message", (event) => this.accept(event, false)),
			options.live.on("status", this.onStatus),
		);

		if (options.live.status() === "open") this.onStatus("open");
	}

	stop = () => {
		this.closed = true;
		this.stopHeartbeat();

		for (const stop of this.stops) stop();

		this.flush();
	};

	private onStatus = (status: LiveStatus) => {
		if (this.closed) return;

		if (status !== "open") {
			this.stopHeartbeat();

			return;
		}

		if (this.heartbeat || this.running) return;

		const seenAt = this.state.seenAt;

		if (!this.options.enabled || seenAt === undefined) {
			this.startHeartbeat();

			return;
		}

		const since = { ...this.state.channels };

		this.running = this.run(seenAt - SLACK_MS, since).finally(() => {
			this.running = undefined;

			if (!this.closed && this.options.live.status() === "open") {
				this.startHeartbeat();
			}
		});
	};

	private run = async (floorMs: number, since: Record<string, string>) => {
		const { live } = this.options;
		const floor = tidAt(floorMs);

		await live.spacesListed();

		for (const community of live.watchedSpaces()) {
			if (this.closed) return;

			const channels = await this.channels(community);

			for (const channel of channels) {
				if (this.closed) return;

				const last = since[channel] ?? "";

				await this.channel(channel, last > floor ? last : floor);
			}
		}
	};

	private channels = async (community: string): Promise<string[]> => {
		try {
			const output = await this.options.transport.query(
				colibri.community.listChannels.main,
				{
					params: { community },
				},
			);

			return (output.channels as ChannelView[])
				.filter((view) => view.type === TEXT_CHANNEL)
				.map((view) => view.space);
		} catch (err) {
			log.warn("couldn't list channels to catch up", {
				code: classifyThrown(err).code,
			});

			return [];
		}
	};

	private channel = async (channel: string, after: string) => {
		const missed: MessageView[] = [];
		let cursor: string | undefined;

		try {
			for (let page = 0; page < MAX_PAGES; page++) {
				const output = await this.options.transport.query(
					colibri.channel.listMessages.main,
					{
						params: { channel, limit: PAGE_SIZE, cursor },
					},
				);

				const views = output.messages as MessageView[];
				const newer = views.filter((view) => placementOf(view) > after);

				missed.push(...newer);
				cursor = output.cursor;

				if (!cursor || newer.length < views.length) break;
			}
		} catch (err) {
			log.warn("couldn't fetch missed messages", {
				code: classifyThrown(err).code,
			});
		}

		missed.sort(byPlacement);

		for (const message of missed) {
			if (this.closed) return;

			this.accept({ channel: message.channel, message }, true);
		}
	};

	private accept = (event: MessageEvent, caughtUp: boolean) => {
		const { channel, message } = event;
		const id = `${channel}/${message.rkey}`;

		if (this.recent.has(id)) return;

		this.remember(id);

		const order = placementOf(message);

		if (order > (this.state.channels[channel] ?? "")) {
			this.state.channels[channel] = order;
			this.dirty = true;
		}

		this.options.deliver(event, caughtUp);
	};

	private remember = (id: string) => {
		this.recent.add(id);

		if (this.recent.size <= RECENT_LIMIT) return;

		const oldest = this.recent.values().next().value;

		if (oldest !== undefined) this.recent.delete(oldest);
	};

	private startHeartbeat = () => {
		this.beat();
		this.heartbeat = setInterval(this.beat, HEARTBEAT_MS);
	};

	private stopHeartbeat = () => {
		if (this.heartbeat) clearInterval(this.heartbeat);

		this.heartbeat = undefined;
	};

	private beat = () => {
		this.state.seenAt = this.now();
		this.dirty = true;
		this.flush();
	};

	private flush = () => {
		if (!this.dirty) return;

		this.dirty = false;
		this.options.store.set(this.key, JSON.stringify(this.state));
	};
}
