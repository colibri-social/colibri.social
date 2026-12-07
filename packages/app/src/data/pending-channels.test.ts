import type {
	CategoryView,
	ChannelView,
	Did,
	SpaceRef,
} from "@colibri-social/sdk";
import { describe, expect, it } from "vitest";
import { createPendingChannels } from "./pending-channels";

const COMMUNITY = "did:plc:space" as Did;

const text = (skey: string) => {
	return `at://${COMMUNITY}/space/social.colibri.beta.channel.text/${skey}` as SpaceRef;
};

const channel = (
	skey: string,
	extra: Partial<ChannelView> = {},
): ChannelView => {
	return {
		space: text(skey),
		type: "social.colibri.beta.channel.text",
		name: skey,
		viewer: {} as ChannelView["viewer"],
		...extra,
	};
};

const category = (rkey: string, channels: ChannelView[]): CategoryView => {
	return {
		rkey,
		name: rkey,
		channels,
	};
};

const names = (list: ChannelView[]) => {
	return list.map((entry) => entry.name);
};

const setup = () => {
	let now = 0;
	const pending = createPendingChannels(() => now);

	const advance = (ms: number) => {
		now += ms;
	};

	return { pending, advance };
};

describe("createPendingChannels", () => {
	it("keeps a created channel on a list that misses it", () => {
		const { pending } = setup();
		const created = channel("new");

		pending.remember(COMMUNITY, created.space, created);

		const list = pending.overChannels(COMMUNITY, [channel("general")]);

		expect(names(list)).toEqual(["general", "new"]);
		expect(names(pending.overChannels(COMMUNITY, []))).toEqual(["new"]);
	});

	it("drops the entry once both lists reflect it", () => {
		const { pending } = setup();
		const created = channel("new", { category: "chat" });

		pending.remember(COMMUNITY, created.space, created);
		pending.overChannels(COMMUNITY, [created]);
		pending.overCategories(COMMUNITY, [category("chat", [created])]);

		expect(pending.overChannels(COMMUNITY, [])).toEqual([]);
	});

	it("keeps the entry while the category list lags", () => {
		const { pending } = setup();
		const created = channel("new", { category: "chat" });

		pending.remember(COMMUNITY, created.space, created);
		pending.overChannels(COMMUNITY, [created]);

		const categories = pending.overCategories(COMMUNITY, [
			category("chat", []),
		]);

		expect(names(categories[0]?.channels ?? [])).toEqual(["new"]);
		expect(names(pending.overChannels(COMMUNITY, []))).toEqual(["new"]);
	});

	it("stops applying after the entry expires", () => {
		const { pending, advance } = setup();
		const created = channel("new");

		pending.remember(COMMUNITY, created.space, created);
		advance(60_000);

		expect(pending.overChannels(COMMUNITY, [])).toEqual([]);
	});

	it("hides a removed channel from lists that still serve it", () => {
		const { pending } = setup();
		const removed = channel("old", { category: "chat" });

		pending.remember(COMMUNITY, removed.space, undefined);

		const channels = pending.overChannels(COMMUNITY, [removed]);

		const categories = pending.overCategories(COMMUNITY, [
			category("chat", [removed]),
		]);

		expect(channels).toEqual([]);
		expect(categories[0]?.channels).toEqual([]);
	});

	it("moves an updated channel to its new category", () => {
		const { pending } = setup();
		const before = channel("topic", { category: "a" });
		const after = channel("topic", { category: "b", name: "renamed" });

		pending.remember(COMMUNITY, after.space, after);

		const channels = pending.overChannels(COMMUNITY, [before]);

		const categories = pending.overCategories(COMMUNITY, [
			category("a", [before]),
			category("b", []),
		]);

		expect(names(channels)).toEqual(["renamed"]);
		expect(categories[0]?.channels).toEqual([]);
		expect(names(categories[1]?.channels ?? [])).toEqual(["renamed"]);
	});

	it("rolls back with forget", () => {
		const { pending } = setup();
		const removed = channel("old");

		pending.remember(COMMUNITY, removed.space, undefined);
		pending.forget(COMMUNITY, removed.space);

		expect(pending.overChannels(COMMUNITY, [removed])).toEqual([removed]);
	});
});
