import { colibri } from "@colibri-social/lib";
import type { Transport } from "../transport.js";
import type { CategoryView, ChannelView, Did, SpaceRef } from "../types.js";
import type {
	CategoryTarget,
	CreateCategoryInput,
	CreateChannelInput,
	ReorderCategoriesInput,
	ReorderChannelsInput,
	UpdateCategoryInput,
	UpdateChannelInput,
} from "./types.js";

/**
 * A Space's channels. Get it from `spaces.channels`.
 */
export class Channels {
	private transport: Transport;

	constructor(transport: Transport) {
		this.transport = transport;
	}

	/**
	 * Lists the channels the account can see.
	 */
	list = async (community: Did): Promise<ChannelView[]> => {
		const result = await this.transport.query(
			colibri.community.listChannels.main,
			{ params: { community } },
		);

		return result.channels as ChannelView[];
	};

	/**
	 * Fetches one channel.
	 */
	get = async (channel: SpaceRef): Promise<ChannelView> => {
		const result = await this.transport.query(colibri.channel.getChannel.main, {
			params: { channel },
		});

		return result.channel as ChannelView;
	};

	/**
	 * Creates a channel. Needs the `channel.create` permission.
	 */
	create = async (input: CreateChannelInput): Promise<ChannelView> => {
		const result = await this.transport.procedure(colibri.channel.create.main, {
			body: input,
		});

		return result.channel as ChannelView;
	};

	/**
	 * Changes a channel. Needs the `channel.update` permission.
	 */
	update = async (input: UpdateChannelInput): Promise<ChannelView> => {
		const result = await this.transport.procedure(colibri.channel.update.main, {
			body: input,
		});

		return result.channel as ChannelView;
	};

	/**
	 * Deletes a channel and its messages. Needs the `channel.delete` permission.
	 */
	delete = async (input: { channel: SpaceRef }): Promise<void> => {
		await this.transport.procedure(colibri.channel.delete.main, {
			body: input,
		});
	};

	/**
	 * Sets the order of the channels in a category, or of the channels outside
	 * any category. Needs the `channel.update` permission.
	 */
	reorder = async (input: ReorderChannelsInput): Promise<void> => {
		await this.transport.procedure(colibri.channel.reorder.main, {
			body: input,
		});
	};
}

/**
 * The categories a Space's channels are grouped in. Get it from
 * `spaces.categories`.
 */
export class Categories {
	private transport: Transport;

	constructor(transport: Transport) {
		this.transport = transport;
	}

	/**
	 * Lists a Space's categories.
	 */
	list = async (community: Did): Promise<CategoryView[]> => {
		const result = await this.transport.query(
			colibri.community.listCategories.main,
			{ params: { community } },
		);

		return result.categories as CategoryView[];
	};

	/**
	 * Creates a category. Needs the `category.create` permission.
	 */
	create = async (input: CreateCategoryInput): Promise<CategoryView> => {
		const result = await this.transport.procedure(
			colibri.category.create.main,
			{ body: input },
		);

		return result.category as CategoryView;
	};

	/**
	 * Renames a category or changes its permission overrides. Needs the
	 * `category.update` permission.
	 */
	update = async (input: UpdateCategoryInput): Promise<CategoryView> => {
		const result = await this.transport.procedure(
			colibri.category.update.main,
			{ body: input },
		);

		return result.category as CategoryView;
	};

	/**
	 * Deletes a category. Needs the `category.delete` permission.
	 */
	delete = async (input: CategoryTarget): Promise<void> => {
		await this.transport.procedure(colibri.category.delete.main, {
			body: input,
		});
	};

	/**
	 * Sets the order of a Space's categories. Needs the `category.update`
	 * permission.
	 */
	reorder = async (input: ReorderCategoriesInput): Promise<void> => {
		await this.transport.procedure(colibri.community.reorderCategories.main, {
			body: input,
		});
	};
}
