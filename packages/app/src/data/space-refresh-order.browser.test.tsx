import { createMemoryKvStore, type KvStore } from "@colibri-social/lib";
import { afterEach, expect, it } from "vitest";
import { createMessageCache } from "./message-cache";
import { createMockSource, setLatency } from "./mock/source";
import { createSpaceCache } from "./space-cache";
import { createDataStore, type DataStore } from "./store";

const NAMESPACE = "app:did:plc:viewer";

const stores: DataStore[] = [];

afterEach(() => {
	for (const store of stores.splice(0)) store.dispose();

	setLatency(0);
});

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const warmUp = async (kv: KvStore) => {
	const spaces = createSpaceCache({ namespace: NAMESPACE, kv });
	const cache = createMessageCache({ namespace: NAMESPACE, kv });

	const store = createDataStore(createMockSource({ live: false }), {
		cache,
		spaces,
	});

	stores.push(store);
	await until(() => (store.communities.value()?.length ?? 0) > 1);

	for (const community of store.communities.value() ?? []) {
		const data = store.space(community);

		await until(
			() =>
				data.channels.value() !== undefined && data.roles.value() !== undefined,
		);
	}

	await spaces.flush();
	await cache.flush();
	store.dispose();
	stores.splice(0);
};

const reopen = async (kv: KvStore) => {
	const spaces = createSpaceCache({ namespace: NAMESPACE, kv });

	await spaces.load();

	const source = createMockSource({ live: false });
	const roleCalls: string[] = [];
	const listRoles = source.listRoles.bind(source);

	source.listRoles = (community) => {
		roleCalls.push(community);

		return listRoles(community);
	};

	const store = createDataStore(source, {
		cache: createMessageCache({ namespace: NAMESPACE, kv }),
		spaces,
	});

	stores.push(store);

	return { store, roleCalls, snapshot: spaces.snapshot() };
};

it("refreshes cached Spaces in the background after a short delay", async () => {
	const kv = createMemoryKvStore();

	await warmUp(kv);

	const { store, roleCalls } = await reopen(kv);

	await until(() => (store.communities.value()?.length ?? 0) > 1);

	const list = store.communities.value() ?? [];

	for (const community of list) store.space(community);

	await new Promise((resolve) => setTimeout(resolve, 300));
	expect(roleCalls).toEqual([]);

	await until(() => roleCalls.length === list.length, 4000);
});

it("refreshes a cached Space as soon as it is viewed", async () => {
	const kv = createMemoryKvStore();

	await warmUp(kv);

	const { store, roleCalls, snapshot } = await reopen(kv);

	await until(() => (store.communities.value()?.length ?? 0) > 1);

	const [viewed, other] = store.communities.value() ?? [];
	const channel = snapshot?.spaces[viewed.did]?.channels?.[0];

	if (!channel || !other) throw new Error("no cached channel");

	store.space(viewed);
	store.space(other);
	store.setViewing(channel.space);

	await until(() => roleCalls.includes(viewed.did), 1000);
	expect(roleCalls).not.toContain(other.did);
});
