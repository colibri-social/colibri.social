import { colibri } from "@colibri-social/lib";
import type { Transport } from "../transport.js";
import type { Did, RoleView } from "../types.js";
import type {
	CreateRoleInput,
	RoleBadgeImageInput,
	RoleTarget,
	UpdateRoleInput,
} from "./types.js";

/**
 * A Space's roles. Get it from `spaces.roles`.
 */
export class Roles {
	private transport: Transport;

	constructor(transport: Transport) {
		this.transport = transport;
	}

	/**
	 * Lists a Space's roles, highest position first.
	 */
	list = async (community: Did): Promise<RoleView[]> => {
		const result = await this.transport.query(
			colibri.community.listRoles.main,
			{ params: { community } },
		);

		return result.roles as RoleView[];
	};

	/**
	 * Creates a role. Needs the `role.manage` permission.
	 */
	create = async (input: CreateRoleInput): Promise<RoleView> => {
		const result = await this.transport.procedure(colibri.role.create.main, {
			body: input,
		});

		return result.role as RoleView;
	};

	/**
	 * Changes a role. Needs the `role.manage` permission.
	 */
	update = async (input: UpdateRoleInput): Promise<RoleView> => {
		const result = await this.transport.procedure(colibri.role.update.main, {
			body: input,
		});

		return result.role as RoleView;
	};

	/**
	 * Deletes a role and takes it from every member. Needs the `role.manage`
	 * permission.
	 */
	delete = async (input: RoleTarget): Promise<void> => {
		await this.transport.procedure(colibri.role.delete.main, { body: input });
	};

	/**
	 * Sets an image as the role's badge. Needs the `role.manage` permission.
	 */
	putBadgeImage = async (input: RoleBadgeImageInput): Promise<RoleView> => {
		const result = await this.transport.procedure(
			colibri.role.putBadgeImage.main,
			{
				params: { community: input.community, role: input.role },
				raw: { data: input.file, encoding: input.file.type || "image/*" },
			},
		);

		return result.role as RoleView;
	};
}
