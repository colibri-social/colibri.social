import type { ReactionView } from "@colibri-social/sdk";
import { describe, expect, it } from "vitest";
import {
	customReactionResolver,
	reactionShortcode,
	toReactionGroups,
	toReactions,
} from "./reactions";

describe("reaction names", () => {
	const members = new Map();

	it("names unicode, custom and skin-toned reactions", () => {
		const views = [
			{ emoji: "🐦", count: 1, reactors: [] },
			{ emoji: ":kek:", count: 1, reactors: [] },
			{
				emoji: ":old_name:",
				customEmoji: { uri: "at://did:plc:space/blue.moji.collection.item/3k" },
				count: 1,
				reactors: [],
			},
			{ emoji: "👍🏽", count: 1, reactors: [] },
		] as unknown as ReactionView[];

		const resolve = customReactionResolver(undefined, () => ({
			name: "new_name",
			src: "new.png",
		}));

		expect(
			toReactions(views, members, resolve).map((entry) => entry.label),
		).toEqual(["bird", "kek", "new_name", "+1"]);
	});

	it("reads mixed-case shortcodes from other platforms", () => {
		expect(reactionShortcode(":PawThumbsUp:")).toBe("PawThumbsUp");
		expect(reactionShortcode(":paw-thumbs-up:")).toBe("paw-thumbs-up");
		expect(reactionShortcode(":not a shortcode:")).toBeUndefined();
	});

	it("marks unresolved foreign custom reactions unavailable", () => {
		const views = [
			{ emoji: ":PawThumbsUp:", count: 1, reactors: [] },
			{ emoji: ":kek:", count: 1, reactors: [] },
		] as unknown as ReactionView[];

		const groups = toReactionGroups(views, members, "did:plc:viewer");

		expect(toReactions(views, members)[0]?.label).toBe("PawThumbsUp");

		expect(
			groups.map(({ custom, unavailable }) => ({ custom, unavailable })),
		).toEqual([
			{ custom: true, unavailable: true },
			{ custom: true, unavailable: undefined },
		]);
	});

	it("resolves a mixed-case Bluemoji reaction through its record", () => {
		const uri = "at://did:plc:other/blue.moji.collection.item/PawThumbsUp";

		const views = [
			{
				emoji: ":PawThumbsUp:",
				customEmoji: { uri, cid: "bafy" },
				count: 1,
				reactors: [],
			},
		] as unknown as ReactionView[];

		const resolve = customReactionResolver(undefined, (wanted) =>
			wanted === uri ? { name: "PawThumbsUp", src: "paw.webp" } : undefined,
		);

		expect(toReactionGroups(views, members, "did:plc:viewer", resolve)).toEqual(
			[
				expect.objectContaining({
					src: "paw.webp",
					name: "PawThumbsUp",
					custom: true,
					unavailable: undefined,
				}),
			],
		);
	});
});
