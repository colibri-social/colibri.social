import { describe, expect, it } from "vitest";
import type { ControlsPreferences } from "../../../data/source";
import { doubleTapReactionOf } from "./double-tap-reaction";

const EMOJI_URI = "at://did:plc:viewer/social.colibri.beta.emoji/3lkemoji1";

const controls = (
	change: Partial<ControlsPreferences> = {},
): ControlsPreferences => {
	return {
		showMessagePreviews: true,
		swipeLeftAction: "members",
		doubleTapEnabled: true,
		doubleTapAction: "react",
		doubleTapReactionEmoji: "🔥",
		developerMode: false,
		confirmVoiceJoin: true,
		...change,
	};
};

describe("doubleTapReactionOf", () => {
	it("reacts with the Unicode emoji when no custom emoji is set", () => {
		expect(doubleTapReactionOf(controls(), () => ({ name: "kek" }))).toEqual({
			emoji: "🔥",
		});
	});

	it("reacts with the custom emoji where the Space allows it", () => {
		const resolve = (uri: string) => {
			return uri === EMOJI_URI ? { name: "kek" } : undefined;
		};

		expect(
			doubleTapReactionOf(
				controls({ doubleTapReactionCustomEmoji: EMOJI_URI }),
				resolve,
			),
		).toEqual({ emoji: ":kek:", uri: EMOJI_URI });
	});

	it("falls back to the Unicode emoji where the custom emoji can't be used", () => {
		expect(
			doubleTapReactionOf(
				controls({ doubleTapReactionCustomEmoji: EMOJI_URI }),
				() => undefined,
			),
		).toEqual({ emoji: "🔥" });

		expect(
			doubleTapReactionOf(
				controls({ doubleTapReactionCustomEmoji: EMOJI_URI }),
				undefined,
			),
		).toEqual({ emoji: "🔥" });
	});
});
