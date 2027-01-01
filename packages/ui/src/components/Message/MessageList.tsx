import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	type JSX,
	on,
	onCleanup,
	onMount,
	Show,
	untrack,
} from "solid-js";
import { Virtualizer, type VirtualizerHandle } from "virtua/solid";
import { cx } from "../../utils/cx";
import { createAnchorHolds } from "../../utils/live-anchor";
import type { GroupableMessage } from "../../utils/message-groups";
import { prefersReducedMotion } from "../../utils/motion";
import { scrollBufferPx } from "../../utils/scroll-buffer";
import { createSlot } from "../../utils/slot";
import type { TimeInput } from "../../utils/time";
import type { VirtualAnchor } from "../../utils/virtual-anchor";
import { JumpCard, type JumpCardMode } from "./JumpCard";
import { type ChatPlatform, chatLayoutVars } from "./layout";
import { MessageListSkeleton } from "./MessageListSkeleton";
import { createArrivalAnnouncer } from "./message-list-announce";
import { createAutoScroll } from "./message-list-autoscroll";
import { createBottomLock } from "./message-list-bottom-lock";
import {
	BUFFER_VIEWPORTS,
	INITIAL_TAIL,
	JUMP_WINDOW,
	KEYBOARD_OFFSET_EVENT,
	MIN_BUFFER_PX,
	OLDER_PREFETCH_VIEWPORTS,
	PIN_THRESHOLD_PX,
	PREFETCH_MIN_PX,
	REFLOW_HOLD_MS,
	REPIN_PX,
	SCROLL_QUIET_MS,
	SETTLE_MAX_FRAMES,
	SMOOTH_MAX_VIEWPORTS,
} from "./message-list-constants";
import { createFeedParts } from "./message-list-feed";
import { createFeedFocus } from "./message-list-focus";
import { createListGeometry } from "./message-list-geometry";
import { createViewHold } from "./message-list-hold";
import { createScrollInput } from "./message-list-input";
import { createInsertHold } from "./message-list-insert-hold";
import {
	createJumpControl,
	type MessageListJumpOptions,
	OPEN_AT_UNREAD,
} from "./message-list-jump";
import { appendedCount, type MessageListEntry } from "./message-list-model";
import { createOpenAnchor } from "./message-list-open-at";
import { createReadingAnchor } from "./message-list-reading-anchor";
import { createListModel, type ListChangeDetails } from "./message-list-rows";
import { createUnreadHold } from "./message-list-unread-hold";

export {
	ANNOUNCE_INTERVAL_MS,
	JUMP_HIDE_VIEWPORTS,
	JUMP_SHOW_VIEWPORTS,
	KEYBOARD_OFFSET_EVENT,
	OLDER_PREFETCH_VIEWPORTS,
	PIN_THRESHOLD_PX,
	PREFETCH_MIN_PX,
	REPIN_PX,
	SKELETON_ROWS,
} from "./message-list-constants";

export {
	type MessageListJumpOptions,
	OPEN_AT_UNREAD,
} from "./message-list-jump";

export type { VirtualAnchor };

export type MessageListHandle = {
	scrollToBottom: (options?: { smooth?: boolean }) => void;
	jumpTo: (key: string, options?: MessageListJumpOptions) => boolean;
	focusMessage: (key: string) => boolean;
	focusHistory: () => void;
	isAtBottom: () => boolean;
	scrollElement: () => HTMLElement | undefined;
	holdInView: (key: string) => boolean;
	releaseHold: () => void;
};

export type MessageListProps<T extends GroupableMessage> = {
	messages: readonly T[];
	getKey: (message: T) => string;
	children: (entry: Accessor<MessageListEntry<T>>) => JSX.Element;
	label: string;
	platform?: ChatPlatform;
	unreadAfter?: string;
	unreadLabel?: string;
	seamAfter?: string;
	seamLabel?: string;
	isOwnMessage?: (message: T) => boolean;
	getAuthorName?: (message: T) => string;
	now?: TimeInput;
	locale?: string;
	hasOlder?: boolean;
	loadingOlder?: boolean;
	onLoadOlder?: () => void;
	hasNewer?: boolean;
	loadingNewer?: boolean;
	onLoadNewer?: () => void;
	onJumpToLatest?: () => void;
	onJump?: () => void;
	onAtBottomChange?: (atBottom: boolean) => void;
	following?: boolean;
	openAt?: () => VirtualAnchor | undefined;
	onPositionChange?: (anchor: VirtualAnchor | undefined) => void;
	bottomInset?: number;
	jumpLift?: number;
	header?: JSX.Element;
	empty?: JSX.Element;
	keepMounted?: readonly string[];
	ref?: (handle: MessageListHandle) => void;
	class?: string;
};

export const MessageList = <T extends GroupableMessage>(
	props: MessageListProps<T>,
) => {
	const platform = () => {
		return props.platform ?? "desktop";
	};

	const header = createSlot(() => props.header);
	const empty = createSlot(() => props.empty);
	const [scroller, setScroller] = createSignal<HTMLDivElement>();
	let content: HTMLDivElement | undefined;
	let top: HTMLDivElement | undefined;
	let bottom: HTMLDivElement | undefined;
	let feed: HTMLDivElement | undefined;
	let handle: VirtualizerHandle | undefined;

	const [pinned, setPinnedSignal] = createSignal(true);
	const [jumpVisible, setJumpVisible] = createSignal(false);
	const [unseen, setUnseen] = createSignal(0);
	const [startMargin, setStartMargin] = createSignal(0);
	const [settling, setSettling] = createSignal(true);

	let distance = 0;
	let olderRequested = false;
	let newerRequested = false;
	let lastClientHeight = 0;
	let lastClientWidth = 0;
	let reflowUntil = 0;
	let lastTopHeight = -1;
	let settleFrame = 0;
	let pinOnArrival = false;
	let awaitingUnread = false;
	let openAtTop = false;
	let openedUnread: string | undefined;
	const [pillsAnimate, setPillsAnimate] = createSignal(false);
	const announcer = createArrivalAnnouncer();

	const geometry = createListGeometry({
		scroller,
		content: () => content,
		feed: () => feed,
		startMargin,
		setStartMargin,
	});

	const { measureDistance, bottomPadding, refreshStartMargin, jumpThresholds } =
		geometry;

	const unreadHold = createUnreadHold({
		handle: () => handle,
		indexOf: () => model().indexOf,
		startMargin: () => untrack(startMargin),
	});

	const following = () => {
		return props.following ?? true;
	};

	const stickToBottom = () => {
		const element = scroller();
		const limit = untrack(unreadHold.limit);

		if (!element || limit === undefined) {
			geometry.stickToBottom();

			return;
		}

		const max = element.scrollHeight - element.clientHeight;

		if (max - limit <= REPIN_PX) {
			geometry.stickToBottom();

			return;
		}

		lock.cancel();
		element.scrollTop = limit;
		geometry.setObservedTop(element.scrollTop);
		setPinned(false);

		if (untrack(following)) unreadHold.release();
	};

	const autoScroll = createAutoScroll((interrupted, done) => {
		distance = measureDistance();
		setPinned(!props.hasNewer && distance <= PIN_THRESHOLD_PX);
		done?.(interrupted);
		updateJumpVisibility();
		maybeLoad();
	});

	const lock = createBottomLock({
		scroller,
		stickToBottom: () => stickToBottom(),
		measureDistance: () => measureDistance(),
		onRest: () => {
			if (untrack(following)) unreadHold.release();
		},
	});

	const focus = createFeedFocus({
		scroller,
		feed: () => feed,
		handle: () => handle,
		startMargin,
		bottomInset: () => props.bottomInset ?? 0,
		scrollToEnd: (index) => {
			if (props.hasNewer) {
				handle?.scrollToIndex(index, {
					align: "end",
					offset: props.bottomInset ?? 0,
				});
			} else {
				scrollToBottom({ smooth: false });
			}
		},
		keys: () => model().keys,
		indexOf: () => model().indexOf,
		interrupt: () => interrupt(),
		loadMore: () => maybeLoad(),
	});

	const { elementFor, focusKey } = focus;

	const input = createScrollInput({
		release: () => {
			unreadHold.release();
			hold.release();
		},
		interrupt: () => interrupt(),
		touchStart: () => {
			const moving = autoScroll.active();

			interrupt();

			const element = scroller();

			if (moving && element && handle) handle.scrollTo(element.scrollTop);
		},
	});

	const openAnchor = createOpenAnchor({
		scroller,
		handle: () => handle,
		keys: () => model().keys,
		indexOf: () => model().indexOf,
		startMargin,
	});

	const reportPosition = () => {
		if (untrack(settling) || untrack(model).keys.length === 0) return;

		props.onPositionChange?.(
			untrack(pinned) ? undefined : openAnchor.capture(),
		);
	};

	const insertHold = createInsertHold({
		scroller: () => scroller(),
		userScrolling: () => input.userScrolling(),
	});

	onCleanup(insertHold.cancel);

	const setPinned = (value: boolean) => {
		setPinnedSignal(value);

		if (value) setUnseen(0);
	};

	const hold = createViewHold({
		scroller,
		elementFor: (key) => elementFor(key),
		hasKey: (key) => model().indexOf.has(key),
		bottomInset: () => props.bottomInset ?? 0,
		followsBottom: () => followsBottom(),
		measureDistance: () => measureDistance(),
		repinDistance: REPIN_PX,
		unpin: () => setPinned(false),
		settleScroll: geometry.setObservedTop,
		beforeHold: () => {
			lock.cancel();
			autoScroll.finish(true);

			jump.queue(undefined);
		},
	});

	const jump = createJumpControl({
		scroller,
		handle: () => handle,
		elementFor: (key) => elementFor(key),
		indexOf: () => model().indexOf,
		count: () => model().keys.length,
		hasNewer: () => !!props.hasNewer,
		settling: () => untrack(settling),
		startMargin: () => untrack(startMargin),
		bottomPadding: () => bottomPadding(),
		unpin: () => setPinned(false),
		activate: (key) => focus.setActiveKey(key),
		focus: (key) => focusKey(key),
		releaseHold: () => hold.release(),
		startAutoScroll: (done) => autoScroll.start(done),
	});

	const reading = createReadingAnchor({
		scroller,
		eligible: () =>
			!untrack(pinned) &&
			!untrack(settling) &&
			!autoScroll.active() &&
			!lock.active() &&
			!input.touching() &&
			jump.pending() === undefined &&
			untrack(jump.jumpKey) === undefined &&
			untrack(hold.heldKey) === undefined,
		quietMs: SCROLL_QUIET_MS,
	});

	const loadedJump = () => {
		const request = jump.pending();

		return request && model().indexOf.has(request.key) ? request : undefined;
	};

	const model = createListModel<T>({
		messages: () => props.messages,
		getKey: props.getKey,
		unreadAfter: () => props.unreadAfter,
		seamAfter: () => props.seamAfter,
		onChange: (details) => prepareChange(details),
	});

	const lastKey = () => {
		const all = model().keys;

		return all[all.length - 1];
	};

	const activeResolved = createMemo(() => {
		const key = focus.activeKey();

		if (key !== undefined && model().indexOf.has(key)) return key;

		return lastKey();
	});

	const setSize = () => {
		return props.hasOlder || props.hasNewer ? -1 : model().keys.length;
	};

	const holds = createAnchorHolds(
		(target) =>
			target.closest<HTMLElement>("[data-message-key]")?.dataset.messageKey,
	);

	const keepMounted = createMemo(() => {
		const { indexOf, keys: all } = model();
		const indexes = new Set<number>();

		const wanted = [
			focus.focusedKey(),
			focus.touchedKey(),
			jump.jumpKey(),
			hold.heldKey(),
			...holds.held(),
			...(props.keepMounted ?? []),
		];

		for (const key of wanted) {
			if (key === undefined) continue;

			const index = indexOf.get(key);

			if (index !== undefined) indexes.add(index);
		}

		if (settling()) {
			const target = jump.jumpKey();

			const center =
				target === undefined ? openAnchor.index() : indexOf.get(target);

			const from =
				center === undefined
					? Math.max(0, all.length - INITIAL_TAIL)
					: Math.max(0, center - JUMP_WINDOW);

			const to =
				center === undefined
					? all.length - 1
					: Math.min(all.length - 1, center + JUMP_WINDOW);

			for (let index = from; index <= to; index++) indexes.add(index);
		}

		return [...indexes].sort((a, b) => a - b);
	});

	const updateJumpVisibility = () => {
		setJumpVisible((visible) => {
			if (props.hasNewer) return true;

			const { show, hide } = jumpThresholds();

			if (distance > show) return true;
			if (distance < hide) return false;

			return visible;
		});
	};

	const maybeLoad = () => {
		const element = scroller();

		if (!element || untrack(settling)) return;

		const prefetch = Math.max(PREFETCH_MIN_PX, element.clientHeight);

		const olderPrefetch = Math.max(
			PREFETCH_MIN_PX,
			element.clientHeight * OLDER_PREFETCH_VIEWPORTS,
		);

		const aboveFirst = element.scrollTop - untrack(startMargin);

		if (
			props.hasOlder &&
			!props.loadingOlder &&
			!olderRequested &&
			aboveFirst < olderPrefetch
		) {
			olderRequested = true;
			props.onLoadOlder?.();
		}

		if (
			props.hasNewer &&
			!props.loadingNewer &&
			!newerRequested &&
			measureDistance() - bottomPadding() < prefetch
		) {
			newerRequested = true;
			props.onLoadNewer?.();
		}
	};

	const onKeyboardOffset = (event: Event) => {
		const element = scroller();
		const source = event.target;
		const offset = (event as CustomEvent<unknown>).detail;

		if (!element || typeof offset !== "number") return;
		if (!(source instanceof Node) || !source.contains(element)) return;

		hold.setKeyboardOffset(offset);
	};

	const scrollToBottom = (options: { smooth?: boolean } = {}) => {
		const element = scroller();

		if (!element) return;

		setUnseen(0);
		unreadHold.release();
		jump.queue(undefined);
		jump.release();
		hold.release();

		if (props.hasNewer) {
			autoScroll.finish(true);

			handle?.scrollTo(Number.MAX_SAFE_INTEGER);
			pinOnArrival = true;
			props.onJumpToLatest?.();

			return;
		}

		setPinned(true);

		const last = model().keys.length - 1;

		const smooth =
			options.smooth ??
			(!prefersReducedMotion() &&
				measureDistance() < element.clientHeight * SMOOTH_MAX_VIEWPORTS);

		if (!smooth || last < 0 || !handle) {
			autoScroll.finish(true);
			lock.killMomentum();

			stickToBottom();

			if (handle && last >= 0) {
				handle.scrollToIndex(last, { align: "end", offset: bottomPadding() });
			}

			lock.start();

			return;
		}

		autoScroll.start((interrupted) => {
			if (interrupted) return;

			setPinned(true);
			stickToBottom();
			lock.start();
		});

		handle.scrollToIndex(last, {
			align: "end",
			smooth: true,
			offset: bottomPadding(),
		});
	};

	const beginSettle = () => {
		cancelAnimationFrame(settleFrame);
		setSettling(true);

		let frames = 0;
		let stable = 0;
		let lastHeight = -1;

		const step = () => {
			const element = scroller();

			if (!element) return;

			const request = loadedJump();

			if (
				jump.pending() !== undefined ||
				untrack(jump.jumpKey) !== undefined ||
				input.userScrolling()
			) {
				openAnchor.clear();
			}

			const waiting =
				request !== undefined ||
				(untrack(openAnchor.active) && !handle?.viewportSize);

			if (request && handle && handle.viewportSize > 0) {
				jump.perform(request.key, { ...request.options, smooth: false });
			}

			if (untrack(openAnchor.active)) openAnchor.apply();
			else if (openAtTop) element.scrollTop = untrack(startMargin);
			else if (untrack(pinned) && untrack(jump.jumpKey) === undefined) {
				stickToBottom();
			}

			const height = element.scrollHeight;

			stable = height === lastHeight && !waiting ? stable + 1 : 0;
			lastHeight = height;
			frames++;

			if (stable >= 1 || frames >= SETTLE_MAX_FRAMES) {
				openAtTop = false;
				openAnchor.clear();
				setSettling(false);
				distance = measureDistance();
				updateJumpVisibility();
				reportPosition();
				requestAnimationFrame(() => setPillsAnimate(true));
				maybeLoad();

				return;
			}

			settleFrame = requestAnimationFrame(step);
		};

		settleFrame = requestAnimationFrame(step);
	};

	const chooseOpening = () => {
		awaitingUnread = false;
		openAtTop = false;
		openAnchor.clear();

		if (loadedJump()) return;
		if (untrack(jump.jumpKey) !== undefined) return;

		const unread = model().firstUnread;
		const openIndex = openAnchor.adopt(props.openAt?.());

		if (openIndex !== undefined) {
			const { indexOf } = model();

			const unreadIndex =
				unread === undefined ? -1 : (indexOf.get(unread) ?? -1);

			setPinned(false);

			if (unreadIndex > openIndex) {
				const waiting = props.messages
					.slice(unreadIndex)
					.filter((message) => !props.isOwnMessage?.(message));

				setUnseen(waiting.length);
			}

			return;
		}

		if (unread !== undefined) {
			jump.queue({ key: unread, options: OPEN_AT_UNREAD });
			setPinned(false);

			return;
		}

		const cursorOlder =
			props.unreadAfter !== undefined &&
			model().keys.length > 0 &&
			!model().indexOf.has(props.unreadAfter) &&
			!!props.hasOlder;

		if (cursorOlder) {
			awaitingUnread = true;
			openAtTop = true;
			setPinned(false);

			return;
		}

		setPinned(!props.hasNewer);
	};

	const canOpenAtLateMarker = () => {
		return (
			settling() &&
			!openAtTop &&
			!openAnchor.active() &&
			jump.pending() === undefined &&
			jump.jumpKey() === undefined &&
			!input.userScrolling()
		);
	};

	function resumeFrom(firstUnread: string | undefined) {
		if (!unreadHold.movedTo(firstUnread)) return;

		if (firstUnread === undefined) unreadHold.release();
		else unreadHold.start(firstUnread);

		if (props.hasNewer) return;

		setPinned(true);
		lock.start();
		queueMicrotask(() => followsBottom() && stickToBottom());
	}

	function prepareChange({
		change,
		previous,
		next,
		indexOf,
		firstUnread,
		appended,
	}: ListChangeDetails<T>) {
		const markerArrived =
			firstUnread !== undefined && openedUnread === undefined;

		openedUnread = firstUnread;

		const openAtLateMarker = () => {
			if (!markerArrived || !canOpenAtLateMarker()) return;

			jump.queue({ key: firstUnread, options: OPEN_AT_UNREAD });
			setPinned(false);
		};

		if (change === "none") {
			resumeFrom(firstUnread);
			openAtLateMarker();

			return;
		}

		if (change === "append" || change === "mixed") openAtLateMarker();

		if (awaitingUnread && firstUnread !== undefined) {
			awaitingUnread = false;
			jump.queue({ key: firstUnread, options: OPEN_AT_UNREAD });
		}

		olderRequested = false;
		newerRequested = false;

		const focused = focus.focusedKey();

		if (change === "reset") {
			focus.clear();
		} else if (focused !== undefined && !indexOf.has(focused)) {
			const oldIndex = previous.indexOf(focused);

			queueMicrotask(() => focus.restoreFocusNear(oldIndex));
		}

		resumeFrom(firstUnread);

		const markerLanded =
			(change === "append" || change === "mixed") &&
			firstUnread !== undefined &&
			!previous.includes(firstUnread) &&
			!props.hasNewer &&
			untrack(pinned) &&
			!untrack(settling);

		if (markerLanded) {
			unreadHold.start(firstUnread);

			if (untrack(following)) lock.start();
		}

		const element = scroller();
		const request = jump.pending();

		if (request && change !== "reset" && indexOf.has(request.key)) {
			queueMicrotask(() => {
				if (jump.pending() === request) {
					jump.perform(request.key, request.options);
				}
			});

			return;
		}

		if (pinOnArrival && !props.hasNewer && next.length > 0) {
			pinOnArrival = false;
			setPinned(true);
			queueMicrotask(beginSettle);

			return;
		}

		if (change === "append") {
			if (!pinned() && !props.hasNewer) {
				setUnseen((count) => count + appendedCount(previous, next));
			}

			if (pinned() && !props.hasNewer) queueArrivals(appended);

			queueMicrotask(maybeLoad);

			return;
		}

		if (change === "prepend") {
			queueMicrotask(jump.retarget);
			queueMicrotask(maybeLoad);

			return;
		}

		if (change === "reset") {
			insertHold.cancel();
			unreadHold.release();
			setUnseen(0);

			if (!element) return;

			queueMicrotask(() => {
				if (loadedJump()) {
					beginSettle();

					return;
				}

				if (jump.jumpKey() !== undefined) return;

				chooseOpening();
				beginSettle();
			});

			return;
		}

		if (pinned() || !handle || !element) return;

		const anchor = openAnchor.capture(previous);

		if (anchor) queueMicrotask(() => openAnchor.restore(anchor));

		insertHold.capture();
	}

	function queueArrivals(messages: readonly T[]) {
		announcer.announce(
			messages
				.filter((message) => !props.isOwnMessage?.(message))
				.map((message) => props.getAuthorName?.(message)),
		);
	}

	const onScroll = () => {
		geometry.setObservedTop(scroller()?.scrollTop ?? geometry.observedTop());
		distance = measureDistance();

		if (autoScroll.active()) autoScroll.arm(SCROLL_QUIET_MS);
		else if (lock.active()) setPinned(true);
		else if (props.hasNewer) setPinned(false);
		else if (input.userScrolling()) setPinned(distance <= REPIN_PX);
		else if (untrack(pinned) && performance.now() < reflowUntil) {
			stickToBottom();
		} else if (distance <= REPIN_PX) setPinned(true);
		else if (distance > PIN_THRESHOLD_PX) setPinned(false);

		updateJumpVisibility();
		maybeLoad();
		reading.onScroll();
		reportPosition();
	};

	const interrupt = () => {
		awaitingUnread = false;
		openAnchor.clear();
		unreadHold.release();
		lock.cancel();
		autoScroll.finish(true);
	};

	const catchUpScrolledUp = () => {
		const element = scroller();

		if (element && element.scrollTop < geometry.observedTop() - 0.5) {
			onScroll();
		}
	};

	const followsBottom = () => {
		catchUpScrolledUp();

		return untrack(pinned) && !autoScroll.active() && !input.touching();
	};

	const onScrollerResize = () => {
		const element = scroller();

		if (!element) return;

		const height = element.clientHeight;
		const width = element.clientWidth;

		const widthChanged = !!lastClientWidth && width !== lastClientWidth;
		const heightChanged = !!lastClientHeight && height !== lastClientHeight;

		if ((widthChanged || heightChanged) && untrack(pinned)) {
			reflowUntil = performance.now() + REFLOW_HOLD_MS;
		}

		if (
			widthChanged &&
			untrack(pinned) &&
			!hold.follow() &&
			!autoScroll.active()
		) {
			stickToBottom();
		}

		lastClientWidth = width;

		if (heightChanged) {
			catchUpScrolledUp();

			const held = hold.follow();

			if (!held && untrack(pinned) && !autoScroll.active()) stickToBottom();
			else if (!held && !untrack(settling) && !autoScroll.active()) {
				element.scrollTop += lastClientHeight - height;
			}
		}

		lastClientHeight = height;
	};

	const onTopResize = () => {
		if (!top) return;

		const height = top.offsetHeight;
		const delta = lastTopHeight < 0 ? 0 : height - lastTopHeight;

		lastTopHeight = height;
		refreshStartMargin();

		const element = scroller();

		if (!element || delta === 0) return;
		if (hold.follow()) return;

		if (followsBottom()) {
			stickToBottom();

			return;
		}

		if (!untrack(settling) && !autoScroll.active()) {
			element.scrollTop += delta;
		}
	};

	const onFeedHeightChange = () => {
		refreshStartMargin();

		if (hold.follow()) return;

		if (followsBottom()) stickToBottom();
		else reading.correct();
	};

	const { FeedContainer, FeedItem, renderRow } = createFeedParts<T>({
		label: () => props.label,
		busy: () => !!(props.loadingOlder || props.loadingNewer),
		setFeed: (element) => {
			feed = element;
			holds.attach(element);
		},
		onKeyDown: focus.onKeyDown,
		onFocusIn: focus.onFocusIn,
		onFocusOut: focus.onFocusOut,
		onTouch: focus.onTouch,
		setSize,
		active: (key) => activeResolved() === key,
		jumped: (key) => jump.jumpedKey() === key,
		now: () => props.now,
		locale: () => props.locale,
		unreadLabel: () => props.unreadLabel,
		seamLabel: () => props.seamLabel,
		children: (entry) => props.children(entry),
	});

	const onVisibilityChange = () => {
		if (document.visibilityState !== "visible") return;

		onScrollerResize();

		if (!hold.follow() && followsBottom()) stickToBottom();

		distance = measureDistance();
		updateJumpVisibility();
		maybeLoad();
	};

	const api: MessageListHandle = {
		scrollToBottom,
		jumpTo: (key, options = {}) => {
			lock.cancel();
			unreadHold.release();

			if (untrack(settling) && !model().indexOf.has(key)) {
				jump.queue({ key, options });

				return false;
			}

			return jump.perform(key, options);
		},
		focusMessage: focusKey,
		focusHistory: focus.focusHistory,
		isAtBottom: () => untrack(pinned),
		scrollElement: () => scroller(),
		holdInView: hold.holdInView,
		releaseHold: hold.release,
	};

	props.ref?.(api);

	createEffect(
		on(
			() => props.hasNewer,
			(hasNewer) => {
				if (hasNewer) setPinned(false);
				else if (
					!autoScroll.active() &&
					measureDistance() <= PIN_THRESHOLD_PX
				) {
					setPinned(true);
				}

				updateJumpVisibility();
			},
			{ defer: true },
		),
	);

	createEffect(
		on(
			() => [props.loadingOlder, props.loadingNewer] as const,
			([older, newer]) => {
				if (!older) olderRequested = false;
				if (!newer) newerRequested = false;

				queueMicrotask(maybeLoad);
			},
			{ defer: true },
		),
	);

	createEffect(
		on(
			following,
			(value) => {
				if (!value || !unreadHold.active()) return;

				if (untrack(pinned)) lock.start();
				else unreadHold.release();
			},
			{ defer: true },
		),
	);

	createEffect(
		on(pinned, (value) => {
			props.onAtBottomChange?.(value);

			if (!value) announcer.clear();
		}),
	);

	createEffect(
		on(
			() => [props.hasOlder, model().keys.length === 0] as const,
			() => queueMicrotask(onTopResize),
			{ defer: true },
		),
	);

	onMount(() => {
		const element = scroller();

		if (!element) return;

		lastClientHeight = element.clientHeight;
		lastClientWidth = element.clientWidth;

		const resize = new ResizeObserver((entries) => {
			for (const entry of entries) {
				if (entry.target === element) onScrollerResize();
				else if (entry.target === top) onTopResize();
				else if (entry.target === bottom && !hold.follow() && followsBottom()) {
					stickToBottom();
				}
			}
		});

		resize.observe(element);

		if (top) resize.observe(top);
		if (bottom) resize.observe(bottom, { box: "border-box" });

		const mutations = new MutationObserver(onFeedHeightChange);

		if (feed) mutations.observe(feed, { attributeFilter: ["style"] });

		const detachInput = input.attach(element);

		element.addEventListener("scroll", onScroll, { passive: true });
		window.addEventListener(KEYBOARD_OFFSET_EVENT, onKeyboardOffset);
		document.addEventListener("visibilitychange", onVisibilityChange);

		queueMicrotask(() => {
			refreshStartMargin();
			chooseOpening();
			beginSettle();
		});

		onCleanup(() => {
			resize.disconnect();
			mutations.disconnect();
			detachInput();
			element.removeEventListener("scroll", onScroll);
			window.removeEventListener(KEYBOARD_OFFSET_EVENT, onKeyboardOffset);
			document.removeEventListener("visibilitychange", onVisibilityChange);
			cancelAnimationFrame(settleFrame);
			lock.dispose();
			jump.dispose();
			hold.dispose();
		});
	});

	const jumpMode = (): JumpCardMode => {
		return props.hasNewer ? "present" : unseen() > 0 ? "new" : "bottom";
	};

	return (
		<div
			data-message-list=""
			data-platform={platform()}
			class={cx("relative flex min-h-0 flex-1 flex-col", props.class)}
			style={chatLayoutVars(platform())}
		>
			<div
				ref={setScroller}
				data-message-list-scroller=""
				class={cx(
					"min-h-0 flex-1 overflow-x-clip overscroll-y-contain [overflow-anchor:none] [scrollbar-gutter:stable]",
					model().keys.length === 0 ? "overflow-y-hidden" : "overflow-y-auto",
				)}
			>
				<div
					ref={content}
					data-message-list-content=""
					class="relative flex min-h-full flex-col justify-end"
					style={{ opacity: settling() ? 0 : undefined }}
				>
					<div ref={top} data-message-list-top="" class="flex flex-col">
						<Show
							when={props.hasOlder}
							fallback={
								<>
									<Show when={header.has()}>{header()}</Show>
									<Show
										when={
											model().keys.length === 0 &&
											!props.loadingOlder &&
											empty.has()
										}
									>
										{empty()}
									</Show>
								</>
							}
						>
							<MessageListSkeleton platform={platform()} position="top" />
						</Show>
					</div>
					<Virtualizer
						ref={(value) => {
							handle = value;
						}}
						data={model().rows}
						shift={model().shift}
						scrollRef={scroller()}
						startMargin={startMargin()}
						bufferSize={scrollBufferPx(BUFFER_VIEWPORTS, MIN_BUFFER_PX)}
						keepMounted={keepMounted()}
						as={FeedContainer}
						item={FeedItem}
					>
						{renderRow}
					</Virtualizer>
					<div
						ref={bottom}
						data-message-list-bottom=""
						class="flex flex-col pb-2"
						style={
							props.bottomInset
								? { "padding-bottom": `${8 + props.bottomInset}px` }
								: undefined
						}
					>
						<Show when={props.hasNewer}>
							<MessageListSkeleton platform={platform()} position="bottom" />
						</Show>
					</div>
				</div>
			</div>
			<JumpCard
				visible={jumpVisible() || unseen() > 0}
				animate={pillsAnimate()}
				mode={jumpMode()}
				count={unseen()}
				platform={platform()}
				lift={props.jumpLift}
				onJump={() => {
					scrollToBottom();
					props.onJump?.();
				}}
			/>
			<div role="status" class="sr-only" data-message-list-announcer="">
				{announcer.announcement()}
			</div>
		</div>
	);
};
