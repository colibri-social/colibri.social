import type { Agent } from "@atproto/api";
import { ColibriError } from "@colibri-social/lib";
import { Federation } from "../federation/federation.js";
import type { WatchScope } from "../live/auto-watch.js";
import { LiveConnection } from "../live/live-connection.js";
import type { MessageEvent, ReactionEvent } from "../live/typed-events.js";
import type { NodeDirectory } from "../nodes.js";
import { PreferencesSpace } from "../preferences/space.js";
import { Records } from "../records/records.js";
import { type KeyValueStore, MemoryStore } from "../store.js";
import { Transport } from "../transport.js";
import { CatchUp } from "./catch-up.js";
import type { ClientContext } from "./context.js";
import { Emitter, logUnhandled } from "./emitter.js";
import type { IdentityOptions } from "./identity.js";
import {
	type InvitePreview,
	type InviteRef,
	type JoinResult,
	joinWithInvite,
	previewInvite,
} from "./invite.js";
import { Message, Reaction } from "./message.js";
import { passwordAgent } from "./password-session.js";
import { Channel, Member, Space } from "./space.js";

export type ClientEvents = {
	message: Message;
	messageUpdate: Message;
	messageDelete: { channel: Channel; rkey: string };
	reactionAdd: Reaction;
	reactionRemove: Reaction;
	memberJoin: Member;
	memberUpdate: Member;
	memberLeave: { space: Space; did: string };
	error: unknown;
};

export type ColibriClientOptions = {
	agent: Agent;
	appView?: string;
	store?: KeyValueStore;
	watch?: WatchScope;
	ignoreSelf?: boolean;
	catchUp?: boolean;
	fetch?: typeof fetch;
};

export type LoginOptions = Omit<ColibriClientOptions, "agent"> &
	IdentityOptions & {
		identifier: string;
		password: string;
		service?: string;
		timeout?: number;
	};

const CONNECT_TIMEOUT_MS = 30_000;

export class ColibriClient implements ClientContext {
	private options: ColibriClientOptions;
	private emitter: Emitter<ClientEvents>;
	private spaces = new Map<string, Space>();
	private channels = new Map<string, Channel>();
	private connection: LiveConnection | undefined;
	private catchUp: CatchUp | undefined;
	private federation: Federation | undefined;
	private stops: (() => void)[] = [];

	readonly agent: Agent;
	readonly transport: Transport;
	readonly records: Records;
	readonly store: KeyValueStore;
	readonly did: string;

	static login = async (options: LoginOptions): Promise<ColibriClient> => {
		const { identifier, password, service, plc, timeout, ...rest } = options;
		const store = rest.store ?? new MemoryStore();

		const agent = await passwordAgent({
			identifier,
			password,
			service,
			plc,
			appView: rest.appView,
			fetch: rest.fetch,
			store,
		});

		const client = new ColibriClient({ ...rest, agent, store });

		await client.connect(timeout);

		return client;
	};

	constructor(options: ColibriClientOptions) {
		this.options = options;
		this.agent = options.agent;
		this.store = options.store ?? new MemoryStore();
		this.emitter = new Emitter(this.handlerFailed);

		this.transport = new Transport({
			session: options.agent,
			appView: options.appView,
			fetch: options.fetch,
			store: this.store,
		});

		this.did = this.transport.did;
		this.records = new Records({ transport: this.transport });
	}

	get nodes(): NodeDirectory | null {
		return this.transport.nodes;
	}

	get live(): LiveConnection {
		this.connection ??= this.start();

		return this.connection;
	}

	on = <K extends keyof ClientEvents>(
		event: K,
		handler: (value: ClientEvents[K]) => unknown,
	): (() => void) => {
		const stop = this.emitter.on(event, handler);

		void this.live;

		return stop;
	};

	connect = (timeout = CONNECT_TIMEOUT_MS): Promise<void> => {
		const live = this.live;

		if (live.status() === "open") return Promise.resolve();

		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				stop();

				reject(
					new ColibriError({
						code: "Timeout",
						message: "the live connection didn't open in time",
					}),
				);
			}, timeout);

			const stop = live.on("status", (status) => {
				if (status !== "open") return;

				clearTimeout(timer);
				stop();
				resolve();
			});
		});
	};

	space = (did: string): Space => {
		let space = this.spaces.get(did);

		if (!space) {
			space = new Space(this, did);
			this.spaces.set(did, space);
		}

		return space;
	};

	channel = (ref: string): Channel => {
		let channel = this.channels.get(ref);

		if (!channel) {
			channel = new Channel(this, ref);
			this.channels.set(ref, channel);
		}

		return channel;
	};

	previewInvite = (invite: string | InviteRef): Promise<InvitePreview> => {
		return previewInvite(this, invite);
	};

	join = async (invite: string | InviteRef): Promise<JoinResult> => {
		this.federation ??= new Federation({
			transport: this.transport,
			records: this.records,
			space: new PreferencesSpace(this.transport, this.records.host),
			host: this.records.host,
			store: this.store,
		});

		const result = await joinWithInvite(this, this.federation, invite);

		if (result.status === "joined") this.connection?.refreshSpaces();

		return result;
	};

	close = () => {
		for (const stop of this.stops) stop();

		this.stops = [];
		this.catchUp?.stop();
		this.connection?.close();
	};

	private start = (): LiveConnection => {
		const live = new LiveConnection({
			transport: this.transport,
			watch: this.options.watch,
			environment: null,
		});

		this.catchUp = new CatchUp({
			did: this.did,
			store: this.store,
			transport: this.transport,
			live,
			enabled: this.options.catchUp ?? true,
			deliver: (event, caughtUp) => {
				if (this.ignored(event.message.author.did)) return;

				this.emitter.emit("message", this.message(event, caughtUp));
			},
		});

		this.stops.push(
			live.on("messageUpdate", (event) => {
				if (this.ignored(event.message.author.did)) return;

				this.emitter.emit("messageUpdate", this.message(event, false));
			}),
			live.on("messageDelete", ({ channel, rkey }) => {
				this.emitter.emit("messageDelete", {
					channel: this.channel(channel),
					rkey,
				});
			}),
			live.on("reactionAdd", (event) => {
				if (this.ignored(event.actor)) return;

				this.emitter.emit("reactionAdd", this.reaction(event));
			}),
			live.on("reactionRemove", (event) => {
				if (this.ignored(event.actor)) return;

				this.emitter.emit("reactionRemove", this.reaction(event));
			}),
			live.on("memberJoin", ({ community, member }) => {
				this.emitter.emit(
					"memberJoin",
					new Member(this.space(community), member),
				);
			}),
			live.on("memberUpdate", ({ community, member }) => {
				this.emitter.emit(
					"memberUpdate",
					new Member(this.space(community), member),
				);
			}),
			live.on("memberLeave", ({ community, subject }) => {
				this.emitter.emit("memberLeave", {
					space: this.space(community),
					did: subject,
				});
			}),
		);

		return live;
	};

	private ignored = (author: string) => {
		return (this.options.ignoreSelf ?? true) && author === this.did;
	};

	private message = (event: MessageEvent, caughtUp: boolean) => {
		return new Message(
			this,
			this.channel(event.channel),
			event.message,
			caughtUp,
		);
	};

	private reaction = (event: ReactionEvent) => {
		const channel = this.channel(event.channel);

		return new Reaction(this, {
			message: channel.message(event.target.rkey, event.target.did),
			emoji: event.emoji,
			customEmoji: event.customEmoji,
			actor: event.actor,
		});
	};

	private handlerFailed = (error: unknown) => {
		if (this.emitter.has("error")) this.emitter.emit("error", error);
		else logUnhandled(error);
	};
}
