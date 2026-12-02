import { afterEach, describe, expect, it, vi } from "vitest";
import {
	getInvitationPreview,
	invitePath,
	nativeInvitePath,
	parseInvite,
} from "./invitation";

vi.mock("@/lib/handle", () => ({
	documentUrl: (did: string) =>
		`https://plc.directory/${encodeURIComponent(did)}`,
	resolveHandle: async () => null,
}));

const target = { code: "abc123", community: "did:plc:space" };

const spaceManagedBy = (managingApp: string | undefined) => {
	return vi.fn(async (url: string | URL) => {
		const href = String(url);

		if (href === "https://plc.directory/did%3Aplc%3Aspace") {
			return Response.json({
				service: [
					{
						id: "#atproto_pds",
						serviceEndpoint: "https://pds.example",
					},
				],
			});
		}

		if (href.startsWith("https://pds.example/") && managingApp) {
			return Response.json({ value: { managingApp } });
		}

		return new Response("", { status: 404 });
	});
};

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("parseInvite", () => {
	it("reads a bare code and a code with the Space that issued it", () => {
		expect(parseInvite("abc123")).toEqual({ code: "abc123" });

		expect(parseInvite("did:plc:space/abc123")).toEqual({
			code: "abc123",
			community: "did:plc:space",
		});
	});

	it("refuses paths that aren't an invite", () => {
		expect(parseInvite(undefined)).toBeNull();
		expect(parseInvite("")).toBeNull();
		expect(parseInvite("space/abc123")).toBeNull();
		expect(parseInvite("did:plc:space/abc123/extra")).toBeNull();
	});
});

describe("invitePath", () => {
	it("round-trips through parseInvite", () => {
		const target = { code: "abc123", community: "did:plc:space" };

		expect(parseInvite(decodeURIComponent(invitePath(target)))).toEqual(target);
		expect(invitePath({ code: "abc123" })).toBe("abc123");
	});
});

describe("getInvitationPreview", () => {
	it("asks the AppView for the code within the Space the link names", async () => {
		const fetch = vi.fn(async () => new Response("", { status: 404 }));

		vi.stubGlobal("fetch", fetch);

		await getInvitationPreview({ code: "abc123", community: "did:plc:space" });

		const [url] = fetch.mock.calls[0] as unknown as [URL];

		expect(url.searchParams.get("code")).toBe("abc123");
		expect(url.searchParams.get("community")).toBe("did:plc:space");
	});
});

describe("getInvitationPreview join mode", () => {
	const answer = (skipApproval: boolean | undefined, requires: boolean) => {
		return vi.fn(async () =>
			Response.json({
				invitation: {
					active: true,
					createdBy: "did:plc:owner",
					skipApproval,
				},
				community: { name: "Flock", requiresApprovalToJoin: requires },
			}),
		);
	};

	it("asks for a join request when the Space requires approval", async () => {
		vi.stubGlobal("fetch", answer(undefined, true));

		expect((await getInvitationPreview(target))?.requestToJoin).toBe(true);
	});

	it("joins directly with a link that skips approval", async () => {
		vi.stubGlobal("fetch", answer(true, true));

		expect((await getInvitationPreview(target))?.requestToJoin).toBe(false);
	});

	it("joins directly in an open Space", async () => {
		vi.stubGlobal("fetch", answer(undefined, false));

		expect((await getInvitationPreview(target))?.requestToJoin).toBe(false);
	});
});

describe("nativeInvitePath", () => {
	it("drops the Space for Spaces this AppView manages", async () => {
		vi.stubGlobal("fetch", spaceManagedBy("did:web:api.colibri.social"));

		expect(await nativeInvitePath(target)).toBe("abc123");
	});

	it("keeps the Space for Spaces another AppView manages", async () => {
		vi.stubGlobal("fetch", spaceManagedBy("did:web:appview.example"));

		expect(await nativeInvitePath(target)).toBe(invitePath(target));
	});

	it("drops the Space when the Space names no managing AppView", async () => {
		vi.stubGlobal("fetch", spaceManagedBy(undefined));

		expect(await nativeInvitePath(target)).toBe("abc123");
	});

	it("keeps a bare code as it is", async () => {
		expect(await nativeInvitePath({ code: "abc123" })).toBe("abc123");
	});
});
