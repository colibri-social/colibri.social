import type { Records } from "../records/records.js";
import type { Transport } from "../transport.js";
import { Access } from "./access.js";
import { Bridges } from "./bridges.js";
import { Categories, Channels } from "./channels.js";
import { Communities } from "./communities.js";
import { Members } from "./members.js";
import { Roles } from "./roles.js";
import { Threads } from "./threads.js";

/**
 * Options for `new Spaces()`.
 */
export type SpacesOptions = {
	transport: Transport;
	records: Records;
};

/**
 * Groups the AppView calls that manage Spaces. Each call checks the
 * account's permissions on the AppView and throws `ColibriError` with code
 * `Forbidden` when they fall short.
 *
 * @example
 * ```ts
 * const spaces = new Spaces({ transport, records });
 *
 * await spaces.members.kick({ community, subject, reason: "Spam" });
 * ```
 */
export class Spaces {
	/**
	 * Creating, changing and leaving Spaces.
	 */
	readonly communities: Communities;
	/**
	 * A Space's channels.
	 */
	readonly channels: Channels;
	/**
	 * The categories channels are grouped in.
	 */
	readonly categories: Categories;
	/**
	 * A Space's roles and their permissions.
	 */
	readonly roles: Roles;
	/**
	 * Member lists, roles, kicks and bans.
	 */
	readonly members: Members;
	/**
	 * Join applications and invitations.
	 */
	readonly access: Access;
	/**
	 * Threads in channels.
	 */
	readonly threads: Threads;
	/**
	 * Bridges to chats on other platforms.
	 */
	readonly bridges: Bridges;

	constructor(options: SpacesOptions) {
		const { transport, records } = options;

		this.communities = new Communities(transport);
		this.channels = new Channels(transport);
		this.categories = new Categories(transport);
		this.roles = new Roles(transport);
		this.members = new Members(transport);
		this.access = new Access(transport);
		this.threads = new Threads(transport, records);
		this.bridges = new Bridges(transport);
	}
}
