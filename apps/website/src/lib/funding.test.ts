import { beforeEach, expect, it, vi } from "vitest";

vi.mock("astro:env/server", () => ({ GITHUB_SPONSORS_TOKEN: "test" }));

const openCollective = {
	data: { orders: { nodes: [{ amount: { valueInCents: 500 } }] } },
};

const respondWith = (github: () => Promise<Response>) => {
	const fetchMock = vi.fn((url: string) => {
		return url === "https://api.github.com/graphql"
			? github()
			: Promise.resolve(Response.json(openCollective));
	});

	vi.stubGlobal("fetch", fetchMock);

	return fetchMock;
};

beforeEach(() => {
	vi.resetModules();
	vi.spyOn(console, "warn").mockImplementation(() => {});
});

it("shows Open Collective funding when GitHub Sponsors returns 401", async () => {
	const fetchMock = respondWith(
		async () => new Response(null, { status: 401 }),
	);

	const { getFunding } = await import("./funding");

	expect(getFunding()).toBeNull();

	await vi.waitFor(() => {
		expect(getFunding()).toMatchObject({ monthlyCents: 500, contributors: 1 });
	});

	getFunding();

	expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("returns without waiting for a source that never answers", async () => {
	const fetchMock = respondWith(() => new Promise(() => {}));
	const { getFunding } = await import("./funding");

	getFunding();

	await vi.waitFor(() => {
		expect(getFunding()).toMatchObject({ monthlyCents: 500 });
	});

	expect(fetchMock).toHaveBeenCalledTimes(2);
});
