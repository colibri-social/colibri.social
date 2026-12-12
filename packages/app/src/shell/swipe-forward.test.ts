import type { CommunityView } from "@colibri-social/sdk";
import { describe, expect, it } from "vitest";
import type { ControlsPreferences } from "../data/source";
import type { SpaceData } from "../data/store";
import type { Layer, Root } from "./layers";
import { type ForwardData, swipeForward } from "./swipe-forward";

const SPACE = "did:plc:lab";
const TEXT = "social.colibri.beta.channel.text";
const ROOT: Root = { tab: "spaces", space: SPACE };

const fakeData = (swipeLeftAction: ControlsPreferences["swipeLeftAction"]) => {
	const data: ForwardData = {
		spaceByKey: () => ({ did: SPACE }) as unknown as CommunityView,
		space: () =>
			({
				channels: {
					value: () => [
						{
							space: `at://${SPACE}/space/${TEXT}/lobby`,
							type: TEXT,
							name: "lobby",
						},
					],
				},
				categories: { value: () => [] },
			}) as unknown as SpaceData,
		lastChannel: () => "lobby",
		controls: () => ({ swipeLeftAction }) as ControlsPreferences,
	};

	return data;
};

const chat: Layer = {
	kind: "chat",
	space: SPACE,
	channel: "lobby",
	channelType: TEXT,
};

const thread: Layer = {
	kind: "thread",
	space: SPACE,
	channel: "lobby",
	thread: "t1",
};

describe("swipeForward", () => {
	it("opens threads from a chat when set to threads", () => {
		const forward = swipeForward(fakeData("threads"));

		expect(forward(chat, ROOT)).toEqual({
			kind: "threads",
			space: SPACE,
			channel: "lobby",
			channelType: TEXT,
		});
	});

	it("opens the thread's members from a thread when set to threads", () => {
		const forward = swipeForward(fakeData("threads"));

		expect(forward(thread, ROOT)).toEqual({
			kind: "members",
			space: SPACE,
			channel: "lobby",
			thread: "t1",
		});
	});

	it("opens members from a chat when set to members", () => {
		const forward = swipeForward(fakeData("members"));

		expect(forward(chat, ROOT)).toEqual({
			kind: "members",
			space: SPACE,
			channel: "lobby",
		});
	});

	it("opens the last channel from the channel list when set to threads", () => {
		const forward = swipeForward(fakeData("threads"));

		expect(forward(undefined, ROOT)).toMatchObject({
			kind: "chat",
			space: SPACE,
		});
	});
});
