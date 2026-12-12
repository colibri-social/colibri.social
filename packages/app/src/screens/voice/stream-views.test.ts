import type { VoiceTileView } from "@colibri-social/ui";
import { describe, expect, it } from "vitest";
import { createStreamViews } from "./stream-views";

const recorder = () => {
	const sent: Array<[string, VoiceTileView]> = [];

	const views = createStreamViews((key, view) => {
		sent.push([key, view]);
	});

	return { views, last: () => sent.at(-1) };
};

describe("createStreamViews", () => {
	it("passes an inline view through when no popout is open", () => {
		const { views, last } = recorder();

		views.report("inline", "s:a", { height: 200, visible: true });

		expect(last()).toEqual(["s:a", { height: 200, visible: true }]);
	});

	it("sends the taller of two visible views", () => {
		const { views, last } = recorder();

		views.report("inline", "s:a", { height: 200, visible: true });
		views.report("popout", "s:a", { height: 720, visible: true });
		views.report("inline", "s:a", { height: 180, visible: true });

		expect(last()).toEqual(["s:a", { height: 720, visible: true }]);
	});

	it("keeps the stream visible while only the popout shows it", () => {
		const { views, last } = recorder();

		views.report("popout", "s:a", { height: 540, visible: true });
		views.report("inline", "s:a", { height: 0, visible: false });

		expect(last()).toEqual(["s:a", { height: 540, visible: true }]);
	});

	it("falls back to the inline view once the popout closes", () => {
		const { views, last } = recorder();

		views.report("inline", "s:a", { height: 200, visible: true });
		views.report("popout", "s:a", { height: 720, visible: true });
		views.forget("popout", "s:a");

		expect(last()).toEqual(["s:a", { height: 200, visible: true }]);
	});

	it("reports hidden when neither view shows the stream", () => {
		const { views, last } = recorder();

		views.report("popout", "s:a", { height: 540, visible: true });
		views.forget("popout", "s:a");

		expect(last()).toEqual(["s:a", { height: 0, visible: false }]);
	});
});
