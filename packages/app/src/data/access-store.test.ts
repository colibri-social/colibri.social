import type { Did, MemberView } from "@colibri-social/sdk";
import { describe, expect, it, vi } from "vitest";
import { AccessError, type ApplicationView } from "./access";
import { createAccessStore } from "./access-store";
import type { DataSource } from "./source";

const SPACE = "did:plc:space" as Did;
const APPLICANT = "did:plc:applicant" as Did;

const application = (did: Did): ApplicationView => {
	return {
		actor: {
			did,
			handle: "applicant.test",
			displayName: "Applicant",
			isBot: false,
			syncBluesky: false,
		},
		createdAt: "2026-12-04T10:00:00.000Z",
		dismissed: false,
	} as ApplicationView;
};

const flush = () => {
	return new Promise((resolve) => setTimeout(resolve, 0));
};

const storeWith = (source: Partial<DataSource>) => {
	const memberRefresh = vi.fn(async () => undefined);

	const memberLoads = new Map([
		[SPACE, { update: vi.fn(), refresh: memberRefresh }],
	]);

	const store = createAccessStore({
		source: { subscribe: () => () => undefined, ...source } as DataSource,
		memberLoads,
	});

	return { store, memberRefresh };
};

describe("createAccessStore", () => {
	it("drops a request approved elsewhere when it resumes", async () => {
		let server = [application(APPLICANT)];

		const listApplications = vi.fn(async () => server);
		const { store } = storeWith({ listApplications });
		const list = store.applications(SPACE);

		await flush();

		expect(list.value()).toHaveLength(1);

		server = [];

		await store.resume();

		expect(listApplications).toHaveBeenCalledTimes(2);
		expect(list.value()).toEqual([]);
		expect(store.pendingApplications(SPACE)).toBe(0);
	});

	it("keeps a stale request removed when approving it fails", async () => {
		const listApplications = vi
			.fn<() => Promise<ApplicationView[]>>()
			.mockResolvedValueOnce([application(APPLICANT)])
			.mockResolvedValue([]);

		const approveApplication = vi.fn(async (): Promise<MemberView> => {
			throw new AccessError("ApplicationNotFound");
		});

		const { store, memberRefresh } = storeWith({
			listApplications,
			approveApplication,
		});

		const list = store.applications(SPACE);

		await flush();
		await expect(store.approve(SPACE, APPLICANT)).resolves.toBeUndefined();
		await flush();

		expect(list.value()).toEqual([]);
		expect(memberRefresh).toHaveBeenCalled();
	});

	it("restores the request when approving fails for another reason", async () => {
		const listApplications = vi.fn(async () => [application(APPLICANT)]);

		const approveApplication = vi.fn(async (): Promise<MemberView> => {
			throw new AccessError("Forbidden");
		});

		const { store } = storeWith({ listApplications, approveApplication });
		const list = store.applications(SPACE);

		await flush();
		await expect(store.approve(SPACE, APPLICANT)).rejects.toThrow("Forbidden");

		expect(list.value()).toHaveLength(1);
	});
});
