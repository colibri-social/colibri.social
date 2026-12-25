import {
	createEffect,
	createSignal,
	type JSX,
	on,
	onCleanup,
	Show,
	splitProps,
} from "solid-js";
import { cx } from "../../utils/cx";
import { createMenuTrigger } from "../../utils/gestures";
import { useKeyboardModality } from "../../utils/keyboard-modality";
import { motionScale, prefersReducedMotion } from "../../utils/motion";
import { nameColorClass, nameColorStyle } from "../../utils/name-color";
import { createSlot } from "../../utils/slot";
import {
	formatFullTimestamp,
	formatMessageTime,
	formatShortTime,
} from "../../utils/time";
import { Avatar } from "../Avatar/Avatar";
import { mediaCoversPage } from "../Media/media-cover";
import { OwnerBadge } from "../Roles/OwnerBadge";
import { RoleBadge } from "../Roles/RoleBadge";
import { FailedMessageDrawer } from "./FailedMessageDrawer";
import { chatLayoutVars } from "./layout";
import { MessageEditor } from "./MessageEditor";
import { useMessageListItem } from "./message-list-context";
import {
	JUMP_FADE_MS,
	JUMP_HIGHLIGHT_MS,
	type MessageHighlight,
	type MessageRowProps,
	useAuthorNameColor,
} from "./message-row-types";
import { supportsTopLayer } from "./message-toolbar-geometry";
import { ReplyLine } from "./ReplyLine";
import { useMessageToolbar } from "./use-message-toolbar";

const highlightClass: Record<MessageHighlight, string> = {
	mention:
		"bg-primary/10 shadow-[inset_2px_0_0_var(--primary)] hover:bg-primary/15",
	replying: "bg-info/5 shadow-[inset_2px_0_0_var(--info)] hover:bg-info/10",
	jumped: "bg-info/15 shadow-[inset_2px_0_0_var(--info)]",
	menu: "bg-muted/60 hover:bg-muted/60",
};

const failedLinkButton =
	"cursor-pointer rounded-control-xs text-destructive-highlight underline underline-offset-2 outline-none hover:text-foreground focus-ring";

const contentText =
	"text-base leading-message select-text [overflow-wrap:anywhere] [&>[data-rich-text]]:inline [&_a:not([data-chip])]:text-primary-highlight [&_a:not([data-chip])]:underline-offset-2 [&_a:not([data-chip])]:decoration-1 [&_a:not([data-chip]):hover]:underline";

export const MessageRow = (props: MessageRowProps) => {
	const [local, rest] = splitProps(props, [
		"ref",
		"author",
		"badge",
		"via",
		"timestamp",
		"now",
		"locale",
		"continuation",
		"anonymous",
		"showTime",
		"edited",
		"reply",
		"children",
		"attachments",
		"reactions",
		"thread",
		"toolbar",
		"toolbarOpen",
		"highlight",
		"editing",
		"state",
		"failedReason",
		"platform",
		"onFailedPress",
		"onRetry",
		"onDelete",
		"onAuthorClick",
		"onAuthorMenu",
		"wrapAuthor",
		"class",
	]);

	const badge = createSlot(() => local.badge);

	const authorInteractive = () => {
		return !!(local.onAuthorClick || local.onAuthorMenu);
	};

	const authorMenu = (element: HTMLElement) => {
		return createMenuTrigger(element, {
			enabled: () => !!local.onAuthorMenu,
			onMenu: (event) => local.onAuthorMenu?.(event),
		});
	};

	const wrapAuthor = (trigger: JSX.Element, wrapperClass: string) => {
		return local.wrapAuthor ? local.wrapAuthor(trigger, wrapperClass) : trigger;
	};

	const nameColor = useAuthorNameColor(() => local.author);

	const nameTone = () => {
		return failed()
			? "text-destructive"
			: nameColor()
				? nameColorClass
				: "text-foreground";
	};

	const content = createSlot(() => local.children);
	const attachments = createSlot(() => local.attachments);
	const reactions = createSlot(() => local.reactions);
	const thread = createSlot(() => local.thread);

	const dimmed = () => {
		return local.state === "pending";
	};

	const [failedMenuOpen, setFailedMenuOpen] = createSignal(false);
	const keyboardModality = useKeyboardModality();
	const [keyboardFocus, setKeyboardFocus] = createSignal(false);
	const listItem = useMessageListItem();

	const highlight = (): MessageHighlight | undefined => {
		return listItem?.jumped() ? "jumped" : local.highlight;
	};

	let root: HTMLElement | undefined;

	const toolbar = useMessageToolbar({
		row: () => root,
		toolbar: () => local.toolbar,
		toolbarOpen: () => !!local.toolbarOpen,
		editing: () => !!editing(),
		mobile: () => mobile(),
		keyboardFocus,
	});

	createEffect(
		on(highlight, (value) => {
			if (value !== "jumped" || prefersReducedMotion()) return;

			let fade: Animation | undefined;

			const hold = setTimeout(() => {
				fade = root?.animate(
					[
						{},
						{
							backgroundColor: "transparent",
							boxShadow: "inset 2px 0 0 transparent",
						},
					],
					{
						duration: JUMP_FADE_MS * motionScale(),
						easing: "ease-out",
						fill: "forwards",
					},
				);
			}, JUMP_HIGHLIGHT_MS * motionScale());

			onCleanup(() => {
				clearTimeout(hold);
				fade?.cancel();
			});
		}),
	);

	createEffect(() => {
		if (!keyboardFocus()) return;

		const dropOnMouseMove = (event: PointerEvent) => {
			if (event.pointerType !== "mouse") return;
			if (!event.movementX && !event.movementY) return;

			setKeyboardFocus(false);
		};

		document.addEventListener("pointermove", dropOnMouseMove, {
			capture: true,
			passive: true,
		});

		onCleanup(() => {
			document.removeEventListener("pointermove", dropOnMouseMove, {
				capture: true,
			});
		});
	});

	const fullTime = () => {
		return formatFullTimestamp(local.timestamp, local.locale);
	};

	const isoTime = () => {
		const value = local.timestamp;
		const date = value instanceof Date ? value : new Date(value);

		return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
	};

	const failed = () => {
		return local.state === "failed";
	};

	const mobile = () => {
		return local.platform === "mobile";
	};

	const openFailedOptions = () => {
		if (local.onFailedPress) {
			local.onFailedPress();

			return;
		}

		setFailedMenuOpen(true);
	};

	const pressFailed = (event: MouseEvent) => {
		if (!failed() || !mobile() || editing()) return;

		const target = event.target as Element | null;

		if (target?.closest("a, button, input, textarea, [role='button']")) return;

		openFailedOptions();
	};

	const grouped = () => {
		return !!local.continuation && !local.reply;
	};

	const headless = () => {
		return !!local.anonymous || grouped();
	};

	const editing = () => {
		return mobile() ? undefined : local.editing;
	};

	const AuthorAvatar = () => {
		return (
			<Avatar
				name={local.author.name}
				seed={local.author.seed}
				src={local.author.avatarSrc}
				color={local.author.color}
				size="md"
				class="select-none"
			/>
		);
	};

	return (
		<>
			<article
				{...rest}
				ref={(element) => {
					root = element;
					local.ref?.(element);
				}}
				data-message=""
				data-media-play-host=""
				data-message-key={listItem?.key}
				aria-posinset={listItem?.position()}
				aria-setsize={listItem?.setSize()}
				tabIndex={listItem ? (listItem.active() ? 0 : -1) : rest.tabIndex}
				data-continuation={headless() || undefined}
				data-anonymous={local.anonymous || undefined}
				data-highlight={highlight()}
				data-editing={editing() ? "" : undefined}
				data-state={local.state ?? "sent"}
				data-dimmed={dimmed() || undefined}
				data-platform={local.platform ?? "desktop"}
				style={{
					...chatLayoutVars(local.platform ?? "desktop"),
					...(typeof rest.style === "object" ? rest.style : {}),
				}}
				data-keyboard-focus={keyboardFocus() || undefined}
				onClick={(event) => {
					pressFailed(event);

					if (typeof rest.onClick === "function") rest.onClick(event);
				}}
				onPointerEnter={(event) => {
					toolbar.rowPointerEnter(event);

					if (typeof rest.onPointerEnter === "function") {
						rest.onPointerEnter(event);
					}
				}}
				onPointerMove={(event) => {
					toolbar.rowPointerMove(event);

					if (typeof rest.onPointerMove === "function") {
						rest.onPointerMove(event);
					}
				}}
				onPointerLeave={(event) => {
					toolbar.rowPointerLeave();

					if (typeof rest.onPointerLeave === "function") {
						rest.onPointerLeave(event);
					}
				}}
				onFocusIn={(event) => {
					toolbar.rowFocusIn();
					setKeyboardFocus(keyboardModality());

					if (typeof rest.onFocusIn === "function") rest.onFocusIn(event);
				}}
				onFocusOut={(event) => {
					const next = event.relatedTarget as Node | null;

					if (!next || !event.currentTarget.contains(next)) {
						setKeyboardFocus(false);
						toolbar.rowFocusLeft();
					}

					if (typeof rest.onFocusOut === "function") rest.onFocusOut(event);
				}}
				onPointerDown={(event) => {
					setKeyboardFocus(false);

					if (typeof rest.onPointerDown === "function") {
						rest.onPointerDown(event);
					}
				}}
				class={cx(
					"group/message relative flex flex-col gap-2 pr-(--chat-row-end-padding) pl-(--chat-row-padding)",
					!mobile() && "rounded-r-[4px]",
					grouped() ? "py-1" : "mt-(--chat-group-gap) py-1",
					highlight()
						? highlightClass[highlight() as MessageHighlight]
						: failed()
							? "hover:bg-destructive/10"
							: mobile()
								? "hover:bg-popover"
								: "hover:bg-popover-highlight",
					failed() && mobile() && "cursor-pointer",
					!mobile() && "select-text",
					listItem && "focus-ring-inset",
					local.class,
				)}
			>
				<Show when={local.reply}>
					{(reply) => <ReplyLine reply={reply()} />}
				</Show>
				<div
					class={cx(
						"flex gap-(--chat-avatar-gap) transition-opacity",
						dimmed() && "opacity-60",
					)}
					style={{
						"transition-duration": `calc(150ms * var(--motion-scale, 1))`,
					}}
				>
					<Show
						when={!headless()}
						fallback={
							<Show
								when={!local.anonymous}
								fallback={<span aria-hidden="true" class="w-10 shrink-0" />}
							>
								<span
									data-continuation-time=""
									class={cx(
										"flex h-(--leading-message) w-10 shrink-0 items-center justify-center text-[11px] leading-none whitespace-nowrap text-muted-foreground tabular-nums select-none",
										local.showTime
											? "opacity-100"
											: "opacity-0 group-hover/message:opacity-100 [@media(hover:hover)]:group-data-keyboard-focus/message:opacity-100",
									)}
								>
									<time datetime={isoTime()} title={fullTime()}>
										{formatShortTime(local.timestamp, local.locale)}
									</time>
								</span>
							</Show>
						}
					>
						<Show when={authorInteractive()} fallback={<AuthorAvatar />}>
							{(_) =>
								wrapAuthor(
									<button
										type="button"
										ref={authorMenu}
										data-member-menu={local.onAuthorMenu ? "" : undefined}
										aria-label={`${local.author.name}'s profile`}
										onClick={(event) => local.onAuthorClick?.(event)}
										class="size-10 shrink-0 cursor-pointer self-start rounded-full outline-none select-none focus-ring"
									>
										<AuthorAvatar />
									</button>,
									"size-10 shrink-0 self-start",
								)
							}
						</Show>
					</Show>
					<div class="flex min-w-0 flex-1 flex-col gap-1">
						<Show when={!headless()}>
							<div
								data-message-header=""
								class="flex h-4 min-w-0 items-center gap-2"
							>
								<div class="flex min-w-0 items-center gap-1.5 [&>:not(:first-child)]:select-none">
									<Show
										when={authorInteractive()}
										fallback={
											<span
												data-author-name=""
												class={cx(
													"truncate text-sm leading-4 font-semibold",
													nameTone(),
												)}
												style={
													failed() ? undefined : nameColorStyle(nameColor())
												}
											>
												{local.author.name}
											</span>
										}
									>
										{(_) =>
											wrapAuthor(
												<button
													type="button"
													ref={authorMenu}
													data-member-menu={local.onAuthorMenu ? "" : undefined}
													onClick={(event) => local.onAuthorClick?.(event)}
													data-author-name=""
													class={cx(
														"max-w-full cursor-pointer truncate text-sm leading-4 font-semibold decoration-1 underline-offset-2 outline-none hover:underline focus-visible:rounded-control-xs focus-ring",
														nameTone(),
													)}
													style={
														failed() ? undefined : nameColorStyle(nameColor())
													}
												>
													{local.author.name}
												</button>,
												"flex min-w-0",
											)
										}
									</Show>
									<Show when={local.author.role?.badge && local.author.role}>
										{(role) => <RoleBadge role={role()} />}
									</Show>
									<Show when={local.author.owner}>
										<OwnerBadge />
									</Show>
									<Show when={badge.has()}>{badge()}</Show>
									<Show when={local.via}>
										{(via) => (
											<span class="shrink-0 rounded-badge bg-muted px-1 text-xs leading-4 whitespace-nowrap text-muted-foreground">
												via {via()}
											</span>
										)}
									</Show>
								</div>
								<span
									data-message-time=""
									class={cx(
										"flex shrink-0 items-center gap-1.5 text-[11px] leading-4 whitespace-nowrap tabular-nums select-none",
										failed() ? "text-destructive" : "text-muted-foreground",
									)}
								>
									<time datetime={isoTime()} title={fullTime()}>
										{formatMessageTime(
											local.timestamp,
											local.now,
											local.locale,
										)}
									</time>
									<Show when={local.edited}>
										<span>(edited)</span>
									</Show>
								</span>
							</div>
						</Show>
						<Show when={editing()}>
							{(state) => (
								<MessageEditor
									editing={state()}
									platform={local.platform ?? "desktop"}
								/>
							)}
						</Show>
						<Show when={content.has() && !editing()}>
							<div
								data-message-content=""
								class={cx(
									contentText,
									failed()
										? "text-destructive [&_a:not([data-chip])]:text-destructive-highlight [&_a:not([data-chip])]:underline"
										: "text-foreground",
								)}
							>
								{content()}
								<Show when={headless() && local.edited}>
									<span
										class={cx(
											"ml-1 text-xs select-none",
											failed() ? "text-destructive" : "text-muted-foreground",
										)}
									>
										(edited)
									</span>
								</Show>
							</div>
						</Show>
						<Show when={attachments.has()}>
							<div data-message-attachments="" class="mt-1">
								{attachments()}
							</div>
						</Show>
						<Show when={failed()}>
							<Show
								when={mobile()}
								fallback={
									<p
										data-message-failed=""
										class="flex flex-wrap items-center gap-x-2 text-xs leading-4 text-destructive select-none"
									>
										<span>{local.failedReason ?? "Failed to send."}</span>
										<Show when={local.onRetry}>
											{(onRetry) => (
												<button
													type="button"
													onClick={() => onRetry()()}
													class={failedLinkButton}
												>
													Retry
												</button>
											)}
										</Show>
										<Show when={local.onDelete}>
											{(onDelete) => (
												<button
													type="button"
													onClick={() => onDelete()()}
													class={failedLinkButton}
												>
													Delete
												</button>
											)}
										</Show>
									</p>
								}
							>
								<button
									type="button"
									data-message-failed=""
									aria-haspopup="dialog"
									onClick={openFailedOptions}
									class="flex cursor-pointer items-center self-start rounded-control-xs text-left text-xs leading-4 text-destructive outline-none focus-ring"
								>
									{local.failedReason ?? "Failed to send."} Tap for options
								</button>
							</Show>
						</Show>
						<Show when={reactions.has()}>
							<div data-message-reactions="" class="mt-1 select-none">
								{reactions()}
							</div>
						</Show>
						<Show when={thread.has()}>
							<div data-message-thread="" class="mt-1 select-none">
								{thread()}
							</div>
						</Show>
					</div>
				</div>
				<Show when={toolbar.showToolbar()}>
					<div
						ref={toolbar.setLayer}
						data-message-toolbar=""
						popover={supportsTopLayer ? "manual" : undefined}
						data-overlay-hidden={toolbar.overlayHides() || undefined}
						data-media-hidden={mediaCoversPage() || undefined}
						data-toolbar-layer={toolbar.inTopLayer() ? "top" : "row"}
						onPointerEnter={toolbar.layerPointerEnter}
						onPointerLeave={toolbar.layerPointerLeave}
						class={cx(
							"m-0 block overflow-visible border-0 bg-transparent p-0 pb-px text-foreground select-none",
							toolbar.inTopLayer()
								? "inset-auto"
								: "absolute inset-auto top-px right-3 z-10 -translate-y-3/4",
							(!toolbar.shown() || mediaCoversPage() || toolbar.outOfClip()) &&
								"hidden",
							toolbar.overlayHides() && "pointer-events-none opacity-0",
							toolbar.held() || toolbar.inTopLayer()
								? "visible"
								: "invisible group-hover/message:visible hover:visible [@media(hover:hover)]:group-data-keyboard-focus/message:visible",
						)}
					>
						{toolbar.toolbar()}
					</div>
				</Show>
			</article>
			<Show when={failed() && mobile() && !local.onFailedPress}>
				<FailedMessageDrawer
					open={failedMenuOpen()}
					onOpenChange={setFailedMenuOpen}
					reason={local.failedReason}
					onRetry={local.onRetry}
					onDelete={local.onDelete}
				/>
			</Show>
		</>
	);
};
