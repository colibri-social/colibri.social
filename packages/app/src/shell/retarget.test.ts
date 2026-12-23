import { describe, expect, it } from "vitest";
import type { Layer } from "./layers";
import { createFormerPaths, retargetLayers } from "./retarget";

const target = { space: "did:plc:hq", channel: "dev", channelType: "text" };
const home = { channel: "general", channelType: "text" };

const layers: Layer[] = [
	{ kind: "chat", ...target, message: "old" },
	{ kind: "thread", ...target, thread: "t1", presentation: "full" },
	{ kind: "members", ...target, thread: "t1" },
	{ kind: "settings" },
];

describe("retargetLayers", () => {
	it("moves every layer of the thread's channel and leaves the rest", () => {
		const moved = { ...target, ...home };

		expect(retargetLayers(layers, "t1", home)).toEqual([
			{ kind: "chat", ...moved },
			{ kind: "thread", ...moved, thread: "t1", presentation: "full" },
			{ kind: "members", ...moved, thread: "t1" },
			{ kind: "settings" },
		]);
	});

	it("does nothing for another thread or the same channel", () => {
		expect(retargetLayers(layers, "t2", home)).toBeUndefined();

		expect(
			retargetLayers(layers, "t1", { ...home, channel: "dev" }),
		).toBeUndefined();
	});
});

describe("createFormerPaths", () => {
	it("recognizes the original path once, even after a second move", () => {
		const paths = createFormerPaths();
		const once = retargetLayers(layers, "t1", home) ?? [];

		const twice =
			retargetLayers(once, "t1", { ...home, channel: "random" }) ?? [];

		paths.record(layers, once);
		paths.record(once, twice);

		const original = "/app/c/did:plc:hq/text/dev";

		expect(paths.take(twice[0], original)).toBe(true);
		expect(paths.take(twice[0], original)).toBe(false);
	});
});
