import { describe, expect, it } from "vitest";
import { emojiNameRank } from "./emoji-name-match";

describe("emojiNameRank", () => {
	it("ranks plain prefix and substring matches first", () => {
		expect(emojiNameRank("neofox_floof", "neofox")).toBe(0);
		expect(emojiNameRank("neofox_floof", "fox")).toBe(1);
	});

	it("ignores underscores and dashes when the plain match fails", () => {
		expect(emojiNameRank("neofox_floof", "neofoxfloof")).toBe(2);
		expect(emojiNameRank("neofox_floof", "neofox-floof")).toBe(2);
		expect(emojiNameRank("neofox_floof", "foxfloof")).toBe(3);
		expect(emojiNameRank("blob-cat", "blobcat")).toBe(2);
	});

	it("matches case-insensitively", () => {
		expect(emojiNameRank("neofox_floof", "NeoFoxFloof")).toBe(2);
	});

	it("rejects queries that do not match", () => {
		expect(emojiNameRank("neofox_floof", "cat")).toBeUndefined();
		expect(emojiNameRank("shipit", "_")).toBeUndefined();
		expect(emojiNameRank("shipit", "-")).toBeUndefined();
	});
});
