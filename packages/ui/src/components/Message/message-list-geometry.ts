import { type Accessor, untrack } from "solid-js";
import {
	JUMP_HIDE_VIEWPORTS,
	JUMP_SHOW_VIEWPORTS,
	PIN_THRESHOLD_PX,
} from "./message-list-constants";

export type ListGeometryOptions = {
	scroller: Accessor<HTMLElement | undefined>;
	content: () => HTMLElement | undefined;
	feed: () => HTMLElement | undefined;
	startMargin: Accessor<number>;
	setStartMargin: (margin: number) => void;
};

export const createListGeometry = (options: ListGeometryOptions) => {
	let observedTop = 0;

	const measureDistance = () => {
		const element = options.scroller();

		if (!element) return 0;

		return Math.max(
			0,
			element.scrollHeight - element.scrollTop - element.clientHeight,
		);
	};

	const stickToBottom = () => {
		const element = options.scroller();

		if (!element) return;

		const max = element.scrollHeight - element.clientHeight;

		if (element.scrollTop < max - 0.5) element.scrollTop = max;

		observedTop = element.scrollTop;
	};

	const bottomPadding = () => {
		const content = options.content();
		const feed = options.feed();

		if (!content || !feed) return 0;

		return content.offsetHeight - feed.offsetTop - feed.offsetHeight;
	};

	const refreshStartMargin = () => {
		const feed = options.feed();

		if (!feed) return;

		const margin = feed.offsetTop;

		if (margin !== untrack(options.startMargin)) options.setStartMargin(margin);
	};

	const jumpThresholds = () => {
		const height = untrack(options.scroller)?.clientHeight ?? 0;

		return {
			show: height * JUMP_SHOW_VIEWPORTS,
			hide: Math.max(PIN_THRESHOLD_PX, height * JUMP_HIDE_VIEWPORTS),
		};
	};

	return {
		measureDistance,
		stickToBottom,
		bottomPadding,
		refreshStartMargin,
		jumpThresholds,
		observedTop: () => observedTop,
		setObservedTop: (top: number) => {
			observedTop = top;
		},
	};
};
