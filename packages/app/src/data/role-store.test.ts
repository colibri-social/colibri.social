import { PERMISSIONS } from "@colibri-social/lexicons";
import type { CommunityView, MemberView, RoleView } from "@colibri-social/sdk";
import { describe, expect, it } from "vitest";
import {
	countChange,
	expandAdministrator,
	newRolePlacement,
	reorderedPositions,
	stripRole,
	upsertRole,
	viewerFrom,
} from "./role-store";

const role = (rkey: string, position: number, permissions: string[] = []) => {
	return {
		rkey,
		name: rkey,
		position,
		permissions,
		memberCount: 1,
	} as RoleView;
};

describe("role store helpers", () => {
	it("keeps roles sorted by rank when one is added or moved", () => {
		const roles = [role("owner", 3), role("mods", 2), role("crew", 1)];

		expect(
			upsertRole(roles, role("new", 0)).map((entry) => entry.rkey),
		).toEqual(["owner", "mods", "crew", "new"]);

		expect(
			upsertRole(roles, role("crew", 2.5)).map((entry) => entry.rkey),
		).toEqual(["owner", "crew", "mods"]);
	});

	it("reuses the moved roles' own position slots", () => {
		expect(reorderedPositions([role("a", 3), role("b", 7)])).toEqual([7, 3]);

		expect(
			reorderedPositions([role("c", 1), role("a", 5), role("b", 3)]),
		).toEqual([5, 3, 1]);
	});

	it("never reaches above the highest moved role", () => {
		const positions = reorderedPositions([role("a", 4), role("b", 4)]);

		expect(positions).toEqual([4, 3]);
	});

	it("gives an administrator every permission except owner-only ones", () => {
		const expanded = expandAdministrator(["community.admin"]);

		expect(expanded).toContain("role.manage");
		expect(expanded).toContain("message.attach");
		expect(expanded).not.toContain("community.delete");
		expect(expandAdministrator(["role.manage"])).toEqual(["role.manage"]);
	});

	it("places a new role below every other role and above Members", () => {
		const members = { ...role("members", 0), default: true } as RoleView;
		const owner = { ...role("owner", 1000), protected: true } as RoleView;

		expect(newRolePlacement([owner, members])).toEqual({ position: 1 });

		expect(
			newRolePlacement([owner, role("mods", 5), role("crew", 3), members]),
		).toEqual({ position: 2 });

		expect(
			newRolePlacement([owner, role("mods", 2), role("crew", 1), members]),
		).toEqual({ position: 0, membersPosition: -1 });

		expect(newRolePlacement([owner, role("crew", -2), members])).toEqual({
			position: -3,
			membersPosition: -4,
		});

		expect(newRolePlacement([owner, role("crew", 2)])).toEqual({
			position: 1,
		});
	});

	it("recomputes the viewer's permissions from the roles they hold", () => {
		const view = {
			did: "did:plc:x",
			viewer: { isOwner: false, roles: ["mods", "gone"], permissions: [] },
		} as unknown as CommunityView;

		const next = viewerFrom(view, [
			role("mods", 2, ["member.kick", "role.manage"]),
			role("crew", 1, ["thread.create"]),
		]);

		expect(next.viewer.roles).toEqual(["mods"]);
		expect(next.viewer.permissions).toEqual(["member.kick", "role.manage"]);

		expect(
			viewerFrom(view, [role("crew", 1, ["thread.create"])], ["crew"]).viewer
				.permissions,
		).toEqual(["thread.create"]);
	});

	it("derives ownership from the roles the viewer is given", () => {
		const roles = [
			{ ...role("owner", 3), protected: true },
			role("crew", 1, ["thread.create"]),
		];

		const viewOf = (isOwner: boolean, held: string[]) => {
			return {
				did: "did:plc:x",
				viewer: {
					isOwner,
					roles: held,
					permissions: isOwner ? [...PERMISSIONS] : ["thread.create"],
				},
			} as unknown as CommunityView;
		};

		const gained = viewerFrom(viewOf(false, ["crew"]), roles, [
			"crew",
			"owner",
		]);

		expect(gained.viewer.isOwner).toBe(true);
		expect(gained.viewer.permissions).toEqual([...PERMISSIONS]);

		const lost = viewerFrom(viewOf(true, ["crew", "owner"]), roles, ["crew"]);

		expect(lost.viewer.isOwner).toBe(false);
		expect(lost.viewer.permissions).toEqual(["thread.create"]);
	});

	it("keeps ownership when only the role list changes", () => {
		const view = {
			did: "did:plc:x",
			viewer: {
				isOwner: true,
				roles: ["owner"],
				permissions: [...PERMISSIONS],
			},
		} as unknown as CommunityView;

		const next = viewerFrom(view, [role("crew", 1)]);

		expect(next.viewer.isOwner).toBe(true);
		expect(next.viewer.permissions).toEqual([...PERMISSIONS]);
	});

	it("adjusts member counts and strips deleted roles", () => {
		const counted = countChange([role("a", 2), role("b", 1)], ["a"], ["b"]);

		expect(counted.map((entry) => entry.memberCount)).toEqual([0, 2]);

		const members = [{ roles: ["a", "b"] }, { roles: ["b"] }] as MemberView[];

		expect(stripRole(members, "a").map((member) => member.roles)).toEqual([
			["b"],
			["b"],
		]);
	});
});
