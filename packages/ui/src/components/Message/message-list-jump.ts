import { batch, createSignal, untrack } from "solid-js";
import type { VirtualizerHandle } from "virtua/solid";
import { motionScale, prefersReducedMotion } from "../../utils/motion";
import { JUMP_FADE_MS, JUMP_HIGHLIGHT_MS } from "./MessageRow";

const SMOOTH_MAX_VIEWPORTS = 3;
const JUMP_START_INSET = 16;

export type MessageListJumpOptions = {
	align?: "start" | "center" | "end";
	smooth?: boolean;
	highlight?: boolean;
	focus?: boolean;
};

export type JumpRequestOptions = MessageListJumpOptions & { context?: boolean };

export type JumpRequest = { key: string; options: JumpRequestOptions };

export type JumpControlOptions = {
	scroller: () => HTMLElement | undefined;
	handle: () => VirtualizerHandle | undefined;
	indexOf: () => ReadonlyMap<string, number>;
	count: () => number;
	hasNewer: () => boolean;
	settling: () => boolean;
	startMargin: () => number;
	bottomPadding: () => number;
	unpin: () => void;
	activate: (key: string) => void;
	focus: (key: string) => void;
	releaseHold: () => void;
	startAutoScroll: (done: (interrupted: boolean) => void) => void;
};

export const OPEN_AT_UNREAD: JumpRequestOptions = {
	align: "start",
	highlight: false,
	smooth: false,
	context: true,
};

const openingContext = (viewport: number) => {
	return Math.round(Math.min(120, Math.max(48, viewport * 0.15)));
};

export const createJumpControl = (options: JumpControlOptions) => {
	const [jumpKey, setJumpKey] = createSignal<string>();
	const [jumpedKey, setJumpedKey] = createSignal<string>();

	let pending: JumpRequest | undefined;
	let inFlight: JumpRequest | undefined;
	let highlightTimer: ReturnType<typeof setTimeout> | undefined;

	const release = () => {
		clearTimeout(highlightTimer);
		inFlight = undefined;

		batch(() => {
			setJumpedKey(undefined);
			setJumpKey(undefined);
		});
	};

	const settled = (key: string, jump: MessageListJumpOptions) => {
		if (jump.focus) options.focus(key);

		if (jump.highlight === false) {
			setJumpKey(undefined);

			return;
		}

		setJumpedKey(key);
		clearTimeout(highlightTimer);

		highlightTimer = setTimeout(
			release,
			(JUMP_HIGHLIGHT_MS + JUMP_FADE_MS) * motionScale(),
		);
	};

	const alignFor = (
		index: number,
		viewport: number,
		jump: JumpRequestOptions,
	) => {
		const handle = options.handle();
		const atPresent = index === options.count() - 1 && !options.hasNewer();

		if (jump.align) return jump.align;
		if (atPresent) return "end";

		return handle && handle.getItemSize(index) > viewport * 0.8
			? "start"
			: "center";
	};

	const offsetFor = (
		align: "start" | "center" | "end",
		viewport: number,
		jump: JumpRequestOptions,
	) => {
		if (align === "start") {
			return -(jump.context ? openingContext(viewport) : JUMP_START_INSET);
		}

		return align === "end" ? options.bottomPadding() : 0;
	};

	const perform = (key: string, jump: JumpRequestOptions) => {
		const element = options.scroller();
		const handle = options.handle();
		const index = options.indexOf().get(key);

		if (index === undefined || !handle || !element) {
			pending = { key, options: jump };

			return false;
		}

		pending = undefined;
		release();
		options.releaseHold();

		batch(() => {
			options.unpin();
			setJumpKey(key);
			options.activate(key);
		});

		const viewport = element.clientHeight;
		const itemTop = options.startMargin() + handle.getItemOffset(index);

		const smooth =
			jump.smooth ??
			(!prefersReducedMotion() &&
				!options.settling() &&
				Math.abs(itemTop - element.scrollTop) <
					viewport * SMOOTH_MAX_VIEWPORTS);

		const align = alignFor(index, viewport, jump);
		const request = { key, options: jump };

		inFlight = request;

		options.startAutoScroll((interrupted) => {
			const current = inFlight === request;

			if (current) inFlight = undefined;

			if (!interrupted) settled(key, jump);
			else if (current && untrack(jumpKey) === key) setJumpKey(undefined);
		});

		handle.scrollToIndex(index, {
			align,
			smooth,
			offset: offsetFor(align, viewport, jump),
		});

		return true;
	};

	const retarget = () => {
		const request = inFlight;

		if (!request || !options.indexOf().has(request.key)) return;

		perform(request.key, { ...request.options, smooth: false });
	};

	const dispose = () => {
		clearTimeout(highlightTimer);
	};

	return {
		jumpKey,
		jumpedKey,
		pending: () => pending,
		queue: (request: JumpRequest | undefined) => {
			pending = request;
		},
		release,
		perform,
		retarget,
		dispose,
	};
};
