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
});
