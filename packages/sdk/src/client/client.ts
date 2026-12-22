import type { Agent } from "@atproto/api";
import {
	ColibriError,
	classifyThrown,
	createLogger,
} from "@colibri-social/lib";
import { Emoji } from "../emoji/emoji.js";
import { Federation } from "../federation/federation.js";
import type { WatchScope } from "../live/auto-watch.js";
import { LiveConnection } from "../live/live-connection.js";
import type { MessageEvent, ReactionEvent } from "../live/typed-events.js";
import type { Messages } from "../messages/messages.js";
import type { NodeDirectory } from "../nodes.js";
import type { Outbox } from "../outbox/outbox.js";
import type { RateBudget } from "../outbox/rate-budget.js";
import { PreferencesSpace } from "../preferences/space.js";
import { Records } from "../records/records.js";
import type { Spaces } from "../spaces/spaces.js";
import { type KeyValueStore, MemoryStore } from "../store.js";
import { Transport } from "../transport.js";
import type { Uploads } from "../uploads/uploads.js";
import { markAsBot } from "./bot-label.js";
import { CatchUp } from "./catch-up.js";
import { ChannelViews } from "./channel-views.js";
import type { ClientContext } from "./context.js";
import { Emitter, logUnhandled } from "./emitter.js";
import type { ClientEvents } from "./events.js";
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
import { watchRateLimits } from "./rate-limits.js";
import { createServices } from "./services.js";
import { Channel, Member, Space } from "./space.js";
import { watchSpaceEvents } from "./space-events.js";

/**
 * Options for `new ColibriClient()`.
 */
export type ColibriClientOptions = {
	/**
	 * The signed-in session, such as an `Agent` from an OAuth sign-in.
	 */
	agent: Agent;
	/**
	 * The AppView URL. Defaults to `https://api.colibri.social`.
	 */
	appView?: string;
	/**
	 * Keeps the session, node cache and catch-up cursors.
	 * Defaults to a `MemoryStore`.
	 */
	store?: KeyValueStore;
	/**
	 * The Spaces to receive events from. Defaults to `"all"`.
	 */
	watch?: WatchScope;
	/**
	 * Drops the account's own messages, reactions, hidden messages and
	 * moderation actions. Defaults to `true`.
	 */
	ignoreSelf?: boolean;
	/**
	 * Delivers messages sent while the client was offline. Defaults to `true`.
	 */
	catchUp?: boolean;
	/**
	 * Replaces the global `fetch`.
	 */
	fetch?: typeof fetch;
};

/**
 * Options for `ColibriClient.login()`.
 */
export type LoginOptions = Omit<ColibriClientOptions, "agent"> &
	IdentityOptions & {
		/**
		 * The account's handle or DID.
		 */
		identifier: string;
		/**
		 * An app password for the account.
		 */
		password: string;
		/**
		 * The PDS URL. Resolved from the identifier when left out.
		 */
		service?: string;
		/**
		 * How long `login` waits for the live connection, in milliseconds.
		 * Default is 30 seconds.
		 */
		timeout?: number;
		/**
		 * Labels the account's profile as a bot. Defaults to `true`.
		 */
		bot?: boolean;
	};

const CONNECT_TIMEOUT_MS = 30_000;

const log = createLogger("client");

/**
 * A signed-in Colibri account that receives live events and acts on Spaces,
 * channels and messages.
 *
 * @example
 * ```ts
 * const client = await ColibriClient.login({
 * 	identifier: "bot.example.com",
 * 	password: process.env.APP_PASSWORD,
 * });
 *
 * client.on("message", async (message) => {
 * 	if (message.text === "!ping") await message.reply("Pong!");
 * });
 * ```
 */
export class ColibriClient implements ClientContext {
	private options: ColibriClientOptions;
	private emitter: Emitter<ClientEvents>;
	private spaceHandles = new Map<string, Space>();
	private channelHandles = new Map<string, Channel>();
	private preferencesSpace: PreferencesSpace | undefined;
	private emojiService: Emoji | undefined;
	private connection: LiveConnection | undefined;
	private catchUp: CatchUp | undefined;
	private federation: Federation | undefined;
	private budget: RateBudget;
	private stops: (() => void)[] = [];
	private ordered: Promise<void> = Promise.resolve();

	/**
	 * The session the client signs its requests with.
	 */
	readonly agent: Agent;
	/**
	 * XRPC calls to the AppView and the PDS.
	 */
	readonly transport: Transport;
	/**
	 * Record writes into Spaces and the account's repository.
	 */
	readonly records: Records;
	/**
	 * The store passed in the options, or the default `MemoryStore`.
	 */
	readonly store: KeyValueStore;
	/**
	 * The signed-in account's DID.
	 */
	readonly did: string;
	/**
	 * Message reads and writes. Writes here skip the outbox.
	 */
	readonly messages: Messages;
	/**
	 * Attachment uploads.
	 */
	readonly uploads: Uploads;
	/**
	 * Space management and moderation calls.
	 */
	readonly spaces: Spaces;
	/**
	 * The queue that sends and retries the writes of `Channel`, `MessageRef` and
	 * `Reaction`.
	 */
	readonly outbox: Outbox;
	/**
	 * The channel views behind `channel.name`, `channel.view` and
	 * `channel.can()`.
	 */
	readonly channelViews: ChannelViews;

	/**
	 * Signs in with an app password and resolves once the live connection is
	 * open.
	 *
	 * The session is kept in `options.store`, so a later login with the same
	 * store reuses it. Unless `bot` is `false`, the account's profile gets the
	 * `bot` label.
	 *
	 * @throws `ColibriError` with code `Timeout` when the connection doesn't open
	 * in time.
	 */
	static login = async (options: LoginOptions): Promise<ColibriClient> => {
		const { identifier, password, service, plc, timeout, bot, ...rest } =
			options;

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

		if (bot ?? true) {
			const label = () => {
				return markAsBot(client.records);
			};

			await label()
				.catch(label)
				.catch((error: unknown) => {
					log.warn("couldn't label the profile as a bot", {
						code: classifyThrown(error).code,
					});
				});
		}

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

		const services = createServices(this.transport, this.records);

		this.messages = services.messages;
		this.uploads = services.uploads;
		this.spaces = services.spaces;
		this.outbox = services.outbox;
		this.budget = services.budget;
		this.channelViews = new ChannelViews(this.spaces.channels);
	}

	/**
	 * The AppView's nodes, or `null` before discovery has started.
	 */
	get nodes(): NodeDirectory | null {
		return this.transport.nodes;
	}

	/**
	 * Custom emoji of the account and its Spaces.
	 */
	get emoji(): Emoji {
		this.emojiService ??= new Emoji({
			transport: this.transport,
			records: this.records,
			space: this.preferences(),
		});

		return this.emojiService;
	}

	/**
	 * The event socket.
	 */
	get live(): LiveConnection {
		this.connection ??= this.start();

		return this.connection;
	}

	/**
	 * Adds an event handler and opens the live connection if it isn't open yet.
	 *
	 * @returns A function that removes the handler.
	 */
	on = <K extends keyof ClientEvents>(
		event: K,
		handler: (value: ClientEvents[K]) => unknown,
	): (() => void) => {
		const stop = this.emitter.on(event, handler);

		void this.live;

		return stop;
	};

	/**
	 * Opens the live connection and resolves once it's open.
	 *
	 * @param timeout Milliseconds to wait. Default is 30 seconds.
	 * @throws `ColibriError` with code `Timeout` when the connection doesn't open
	 * in time.
	 */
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

	/**
	 * Returns the Space with this DID. The client doesn't check that the Space
	 * exists.
	 */
	space = (did: string): Space => {
		let space = this.spaceHandles.get(did);

		if (!space) {
			space = new Space(this, did);
			this.spaceHandles.set(did, space);
		}

		return space;
	};

	/**
	 * Returns the channel with this `at:space/...` reference.
	 *
	 * @throws `TypeError` when `ref` isn't a channel reference.
	 */
	channel = (ref: string): Channel => {
		let channel = this.channelHandles.get(ref);

		if (!channel) {
			channel = new Channel(this, ref);
			this.channelHandles.set(ref, channel);
		}

		return channel;
	};

	/**
	 * Looks up an invite without joining.
	 *
	 * @param invite A code, an invite link, a `did/code` pair, or a parsed
	 * `InviteRef`.
	 */
	previewInvite = (invite: string | InviteRef): Promise<InvitePreview> => {
		return previewInvite(this, invite);
	};

	/**
	 * Joins a Space with an invite and starts watching it.
	 *
	 * @param invite A code, an invite link, a `did/code` pair, or a parsed
	 * `InviteRef`.
	 * @returns The Space, and a status of `pending` when the Space reviews new
	 * members first.
	 */
	join = async (invite: string | InviteRef): Promise<JoinResult> => {
		this.federation ??= new Federation({
			transport: this.transport,
			records: this.records,
			space: this.preferences(),
			host: this.records.host,
			store: this.store,
		});

		const result = await joinWithInvite(this, this.federation, invite);

		if (result.status === "joined") this.connection?.refreshSpaces();

		return result;
	};

	/**
	 * Closes the live connection and stops the outbox. Writes still queued are
	 * dropped.
	 */
	close = () => {
		for (const stop of this.stops) stop();

		this.stops = [];
		this.catchUp?.stop();
		this.connection?.close();
		this.outbox.dispose();
	};

	private preferences = (): PreferencesSpace => {
		this.preferencesSpace ??= new PreferencesSpace(
			this.transport,
			this.records.host,
		);

		return this.preferencesSpace;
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

				this.queue(event.channel, () => {
					this.emitter.emit("message", this.message(event, caughtUp));
				});
			},
		});

		this.stops.push(
			...watchRateLimits({
				did: this.did,
				live,
				budget: this.budget,
				transport: this.transport,
			}),
			live.subscribe((event) => {
				this.messages.index.observe(event);
				this.emojiService?.observe(event);
			}),
			live.on("messageUpdate", (event) => {
				if (this.ignored(event.message.author.did)) return;

				this.queue(event.channel, () => {
					this.emitter.emit("messageUpdate", this.message(event, false));
				});
			}),
			live.on("messageDelete", ({ channel, rkey }) => {
				this.queue(channel, () => {
					this.emitter.emit("messageDelete", {
						channel: this.channel(channel),
						rkey,
					});
				});
			}),
			live.on("reactionAdd", (event) => {
				if (this.ignored(event.actor)) return;

				this.queue(event.channel, () => {
					this.emitter.emit("reactionAdd", this.reaction(event));
				});
			}),
			live.on("reactionRemove", (event) => {
				if (this.ignored(event.actor)) return;

				this.queue(event.channel, () => {
					this.emitter.emit("reactionRemove", this.reaction(event));
				});
			}),
			live.on("memberJoin", ({ community, member }) => {
				this.queue(undefined, () => {
					this.emitter.emit(
						"memberJoin",
						new Member(this.space(community), member),
					);
				});
			}),
			live.on("memberUpdate", ({ community, member }) => {
				this.queue(undefined, () => {
					this.emitter.emit(
						"memberUpdate",
						new Member(this.space(community), member),
					);
				});
			}),
			live.on("memberLeave", ({ community, subject }) => {
				this.queue(undefined, () => {
					this.emitter.emit("memberLeave", {
						space: this.space(community),
						did: subject,
					});
				});
			}),
			watchSpaceEvents({
				did: this.did,
				live,
				views: this.channelViews,
				emitter: this.emitter,
				space: this.space,
				channel: this.channel,
				queue: this.queue,
				ignored: this.ignored,
			}),
		);

		return live;
	};

	private queue = (channel: string | undefined, emit: () => void) => {
		const ready = channel ? this.channelViews.resolve(channel) : undefined;

		this.ordered = this.ordered
			.then(() => ready)
			.then(emit)
			.catch(this.handlerFailed);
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
			bridged: event.bridged,
		});
	};

	private handlerFailed = (error: unknown) => {
		if (this.emitter.has("error")) this.emitter.emit("error", error);
		else logUnhandled(error);
	};
}
