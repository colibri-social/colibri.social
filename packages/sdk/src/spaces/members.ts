import { ColibriError, colibri } from "@colibri-social/lib";
import type { Transport } from "../transport.js";
import type { BannedActorView, Did, MemberView } from "../types.js";
import type {
	BanInput,
	MemberModerationInput,
	MemberRolesInput,
	Page,
	Paging,
	UnbanInput,
} from "./types.js";

const LEGACY_PAGE_LIMIT = 100;

/**
 * Member lists, roles, kicks and bans. Get it from `spaces.members`.
 */
export class Members {
	private transport: Transport;
	private smallPages = new Set<Did>();

	constructor(transport: Transport) {
		this.transport = transport;
	}

	/**
	 * Fetches a page of a Space's members. Pass the returned `cursor` for the
	 * next page.
	 *
	 * `limit` can be up to 1,000. An AppView that only accepts 100 gets the
	 * request again with a limit of 100, so a page can be shorter than `limit`
	 * while a `cursor` is still returned.
	 */
	list = async (
		community: Did,
		paging: Paging = {},
	): Promise<Page<MemberView>> => {
		const small = { ...paging, limit: LEGACY_PAGE_LIMIT };

		if ((paging.limit ?? 0) <= LEGACY_PAGE_LIMIT) {
			return this.fetchPage(community, paging);
		}

		if (this.smallPages.has(community)) return this.fetchPage(community, small);

		try {
			return await this.fetchPage(community, paging);
		} catch (error) {
			if (!(error instanceof ColibriError) || error.code !== "InvalidRequest") {
				throw error;
			}

			const page = await this.fetchPage(community, small);

			this.smallPages.add(community);

			return page;
		}
	};

	private fetchPage = async (
		community: Did,
		paging: Paging,
	): Promise<Page<MemberView>> => {
		const result = await this.transport.query(
			colibri.community.listMembers.main,
			{
				params: {
					community,
					limit: paging.limit,
					cursor: paging.cursor,
				},
			},
		);

		const items = result.members as MemberView[];

		return result.cursor ? { items, cursor: result.cursor } : { items };
	};

	/**
	 * Replaces a member's roles. Needs the `role.manage` permission.
	 */
	setRoles = async (input: MemberRolesInput): Promise<void> => {
		await this.transport.procedure(colibri.community.setMemberRoles.main, {
			body: input,
		});
	};

	/**
	 * Removes a member, who can join again. Needs the `member.kick` permission.
	 */
	kick = async (input: MemberModerationInput): Promise<void> => {
		await this.transport.procedure(colibri.community.kick.main, {
			body: input,
		});
	};

	/**
	 * Removes a member and keeps them out. Needs the `member.ban` permission.
	 */
	ban = async (input: BanInput): Promise<void> => {
		await this.transport.procedure(colibri.community.ban.main, { body: input });
	};

	/**
	 * Lists a Space's bans. Needs the `member.ban` permission.
	 */
	bans = async (community: Did): Promise<BannedActorView[]> => {
		const result = await this.transport.query(colibri.community.listBans.main, {
			params: { community },
		});

		return result.bans;
	};

	/**
	 * Lifts a ban. Needs the `member.unban` permission.
	 */
	unban = async (input: UnbanInput): Promise<void> => {
		await this.transport.procedure(colibri.community.unban.main, {
			body: input,
		});
	};
}
