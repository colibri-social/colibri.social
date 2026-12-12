import type {
	ChannelView,
	Did,
	PermissionOverride,
	RoleView,
} from "@colibri-social/sdk";
import { describe, expect, it } from "vitest";
import { canReadChannel, holderCan } from "./channel-permissions";

const role = (
	rkey: string,
	position: number,
	extra: Partial<RoleView> = {},
) => {
	return { rkey, name: rkey, position, ...extra } as RoleView;
};

const channel = (permissionOverrides: PermissionOverride[] = []) => {
	return { permissionOverrides } as unknown as ChannelView;
};

const member = (roles: string[] = [], owner = false) => {
	return {
		did: "did:plc:member" as Did,
		roles,
		owner,
	};
};

describe("channel permissions", () => {
	it("hides channels when the default role lacks channel.view", () => {
		const roles = [
			role("everyone", 0, { default: true, permissions: [] }),
			role("mods", 10, { permissions: ["thread.manage"] }),
		];

		expect(canReadChannel(channel(), undefined, roles, member())).toBe(false);

		expect(canReadChannel(channel(), undefined, roles, member(["mods"]))).toBe(
			false,
		);

		expect(
			holderCan(member(), roles, "message.send", channel(), undefined),
		).toBe(false);

		expect(canReadChannel(channel(), undefined, roles, member([], true))).toBe(
			true,
		);
	});

	it("lets a channel override grant channel.view to the default role", () => {
		const roles = [role("everyone", 0, { default: true, permissions: [] })];

		const granted = channel([
			{ role: "everyone", allow: ["channel.view"], deny: [] },
		]);

		expect(canReadChannel(granted, undefined, roles, member())).toBe(true);
	});

	it("grants the baseline in a Space without a default role", () => {
		const roles = [role("mods", 10, { permissions: [] })];

		expect(canReadChannel(channel(), undefined, roles, member())).toBe(true);
	});

	it("lets an administrator past a default role deny", () => {
		const roles = [
			role("everyone", 0, {
				default: true,
				permissions: ["channel.view", "message.send"],
			}),
			role("admins", 10, { permissions: ["community.admin"] }),
		];

		const hidden = channel([
			{ role: "everyone", allow: [], deny: ["channel.view", "message.send"] },
		]);

		const admin = member(["admins"]);

		expect(canReadChannel(hidden, undefined, roles, admin)).toBe(true);
		expect(holderCan(admin, roles, "message.send", hidden)).toBe(true);
		expect(canReadChannel(hidden, undefined, roles, member())).toBe(false);
	});

	describe("override order", () => {
		const roles = [
			role("everyone", 0, {
				default: true,
				permissions: ["channel.view", "message.send"],
			}),
			role("mods", 3, { permissions: [] }),
			role("admins", 5, { permissions: [] }),
		];

		const category = (permissionOverrides: PermissionOverride[]) => {
			return { permissionOverrides };
		};

		const canSend = (
			holder: ReturnType<typeof member>,
			view: ChannelView,
			scope?: { permissionOverrides: PermissionOverride[] },
		) => {
			return holderCan(holder, roles, "message.send", view, scope);
		};

		it("lets any role's Allow beat another role's Deny, whatever their rank", () => {
			const view = channel([
				{ role: "mods", allow: ["message.send"], deny: [] },
				{ role: "admins", allow: [], deny: ["message.send"] },
			]);

			expect(canSend(member(["mods"]), view)).toBe(true);
			expect(canSend(member(["admins"]), view)).toBe(false);
			expect(canSend(member(["mods", "admins"]), view)).toBe(true);
		});

		it("applies the default role's override before every other role's", () => {
			const view = channel([
				{ role: "everyone", allow: ["message.send"], deny: [] },
				{ role: "mods", allow: [], deny: ["message.send"] },
			]);

			expect(canSend(member(), view)).toBe(true);
			expect(canSend(member(["mods"]), view)).toBe(false);
		});

		it("lets a member override beat every role override", () => {
			const view = channel([
				{ role: "admins", allow: ["message.send"], deny: [] },
				{ member: "did:plc:member", allow: [], deny: ["message.send"] },
			]);

			expect(canSend(member(["admins"]), view)).toBe(false);
		});

		it("lets a channel's role Allow lift a category's role Deny", () => {
			const view = channel([
				{ role: "mods", allow: ["message.send"], deny: [] },
			]);

			const scope = category([
				{ role: "admins", allow: [], deny: ["message.send"] },
			]);

			expect(canSend(member(["admins"]), view, scope)).toBe(false);
			expect(canSend(member(["mods", "admins"]), view, scope)).toBe(true);
		});

		it("falls back to the category when the channel doesn't mention it", () => {
			const scope = category([
				{ role: "everyone", allow: [], deny: ["message.send"] },
			]);

			expect(canSend(member(), channel(), scope)).toBe(false);
		});
	});
});
