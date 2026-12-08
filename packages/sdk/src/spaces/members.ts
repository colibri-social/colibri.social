import { colibri } from "@colibri-social/lib";
import type { Transport } from "../transport.js";
import type { BannedActorView, Did, MemberView } from "../types.js";
import type {
	MemberModerationInput,
	MemberRolesInput,
	Page,
	Paging,
	UnbanInput,
} from "./types.js";

/**
 * Member lists, roles, kicks and bans. Get it from `spaces.members`.
 */
export class Members {
	private transport: Transport;

	constructor(transport: Transport) {
		this.transport = transport;
	}

	/**
	 * Fetches a page of a Space's members. Pass the returned `cursor` for the
	 * next page.
	 */
	list = async (
		community: Did,
		paging: Paging = {},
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
	ban = async (input: MemberModerationInput): Promise<void> => {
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
