import type { CommunityView, Did } from "@colibri-social/sdk";
import { describe, expect, it } from "vitest";
import { createMockSource, setLatency } from "./mock/source";
import { createDataStore } from "./store";

const CREATED = "did:plc:createdelsewhere000000000" as Did;

const until = async (check: () => boolean, timeout = 4000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const setup = async () => {
	setLatency(0);

	const source = createMockSource({ live: false });
	const store = createDataStore(source);

	await until(() => !!store.communities.value()?.length);

	const [seed] = store.communities.value() ?? [];

	if (!seed) throw new Error("Seed changed");

	const created = {
		...seed,
		did: CREATED,
		name: "Created Elsewhere",
		viewer: { ...seed.viewer, isMember: true },
	} as CommunityView;

	const listed = () => {
		return (
			store.communities.value()?.filter((entry) => entry.did === CREATED) ?? []
		);
	};

	return { source, created, listed };
};

describe("Space created on another device", () => {
	it("lists the Space once when its create event arrives", async () => {
		const { source, created, listed } = await setup();

		source.emit({
			$type: "communityEvent",
			event: "create",
			community: created,
		});

		expect(listed()).toEqual([created]);

		source.emit({
			$type: "communityEvent",
			event: "create",
			community: created,
		});

		expect(listed()).toHaveLength(1);
	});
});
