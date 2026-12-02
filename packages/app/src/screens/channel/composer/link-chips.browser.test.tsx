import { describe, expect, it } from "vitest";
import { type ComposerLinkContext, composerLinkMatch } from "./link-chips";

const SPACE = "did:plc:space";
const OTHER = "did:plc:other";
const TEXT = "social.colibri.beta.channel.text";
const THREAD = "social.colibri.beta.channel.thread";
const CHANNEL_REF = `at:space/${SPACE}/${TEXT}/general`;
const THREAD_REF = `at:space/${SPACE}/${THREAD}/3kthread`;
const ORIGIN = "https://colibri.social/app/c";

const context: ComposerLinkContext = {
	space: SPACE,
	threadChannel: (thread) => (thread === THREAD_REF ? CHANNEL_REF : undefined),
	pack: ({ rkey }) => (rkey === "3kowls" ? { name: "Owls" } : undefined),
	channelName: (channel) => (channel === "general" ? "general" : undefined),
	foreignChannel: (space, channel) =>
		space === OTHER && channel === "lobby"
			? { name: "lobby", spaceName: "Other Space" }
			: undefined,
	threadName: (channel, thread) =>
		channel === "general" && thread === "3kthread" ? "Plans" : undefined,
};

describe("composer link chips", () => {
	it("turns a channel link in this Space into a channel chip", () => {
		const uri = `${ORIGIN}/${SPACE}/${TEXT}/general`;

		expect(composerLinkMatch(uri, context)).toEqual({
			kind: "channel",
			uri,
			channelId: "general",
			chip: { label: "general" },
		});
	});

	it("keeps a channel link from another Space as a link chip", () => {
		const uri = `at:space/${OTHER}/${TEXT}/lobby`;

		expect(composerLinkMatch(uri, context)).toEqual({
			kind: "channel",
			uri,
			chip: { label: "lobby", spaceName: "Other Space" },
		});
	});

	it("names a thread link after the thread and its channel", () => {
		const uri = `${ORIGIN}/${SPACE}/${TEXT}/general/t/3kthread`;

		expect(composerLinkMatch(uri, context)).toEqual({
			kind: "thread",
			uri,
			chip: { label: "Plans", category: "general" },
		});
	});

	it("labels a message link with its channel", () => {
		const uri = `${ORIGIN}/${SPACE}/${TEXT}/general/m/3kmsg`;

		expect(composerLinkMatch(uri, context)).toEqual({
			kind: "message",
			uri,
			chip: { label: "Message", category: "#general" },
		});
	});

	it("names an emoji pack link after the pack", () => {
		const uri = "https://moji.blue/packs/did:plc:lou/3kowls";
		const match = composerLinkMatch(uri, context);

		expect(match?.kind).toBe("pack");
		expect(match?.chip?.label).toBe("Owls");
	});

	it("leaves other links alone", () => {
		expect(composerLinkMatch("https://example.com/page", context)).toBeNull();
	});
});
