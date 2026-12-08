import { colibri } from "@colibri-social/lib";
import type { Transport } from "../transport.js";
import type { CommunityView, Did, LegacyCommunityView } from "../types.js";
import type {
	CommunityImageTarget,
	CommunityTarget,
	CreateCommunityInput,
	PutCommunityImageInput,
	UpdateCommunityInput,
} from "./types.js";

/**
 * Creating, changing and leaving Spaces. Get it from `spaces.communities`.
 */
export class Communities {
	private transport: Transport;

	constructor(transport: Transport) {
		this.transport = transport;
	}

	/**
	 * Fetches a Space.
	 */
	get = async (community: Did): Promise<CommunityView> => {
		const result = await this.transport.query(
			colibri.community.getCommunity.main,
			{ params: { community } },
		);

		return result.community as CommunityView;
	};

	/**
	 * Creates a Space owned by the signed-in account.
	 */
	create = async (input: CreateCommunityInput): Promise<CommunityView> => {
		const result = await this.transport.procedure(
			colibri.community.create.main,
			{ body: input },
		);

		return result.community as CommunityView;
	};

	/**
	 * Changes a Space's settings. Needs the `community.manage` permission.
	 */
	update = async (input: UpdateCommunityInput): Promise<CommunityView> => {
		const result = await this.transport.procedure(
			colibri.community.update.main,
			{ body: input },
		);

		return result.community as CommunityView;
	};

	/**
	 * Sets a Space's picture or banner. Needs the `community.manage` permission.
	 */
	putImage = async (input: PutCommunityImageInput): Promise<CommunityView> => {
		const result = await this.transport.procedure(
			colibri.community.putImage.main,
			{
				params: { community: input.community, kind: input.kind },
				raw: { data: input.file, encoding: input.file.type || "image/*" },
				onProgress: input.onProgress,
			},
		);

		return result.community as CommunityView;
	};

	/**
	 * Removes a Space's picture or banner. Needs the `community.manage`
	 * permission.
	 */
	deleteImage = async (input: CommunityImageTarget): Promise<CommunityView> => {
		const result = await this.transport.procedure(
			colibri.community.deleteImage.main,
			{ params: { community: input.community, kind: input.kind } },
		);

		return result.community as CommunityView;
	};

	/**
	 * Deletes a Space and everything in it. Needs the `community.delete`
	 * permission.
	 */
	delete = async (input: CommunityTarget): Promise<void> => {
		await this.transport.procedure(colibri.community.delete.main, {
			body: input,
		});
	};

	/**
	 * Leaves a Space.
	 */
	leave = async (input: CommunityTarget): Promise<void> => {
		await this.transport.procedure(colibri.community.leave.main, {
			body: input,
		});
	};

	/**
	 * Lists the account's communities from before Spaces that can move to a
	 * Space.
	 */
	listLegacy = async (): Promise<LegacyCommunityView[]> => {
		const result = await this.transport.query(
			colibri.community.listMigratable.main,
			{ params: { includeUnadministered: true } },
		);

		return result.communities as LegacyCommunityView[];
	};

	/**
	 * Starts moving a community from before Spaces into a Space.
	 */
	migrateLegacy = async (community: Did): Promise<LegacyCommunityView> => {
		const result = await this.transport.procedure(
			colibri.community.migrate.main,
			{ body: { community } },
		);

		return result.community as LegacyCommunityView;
	};
}
