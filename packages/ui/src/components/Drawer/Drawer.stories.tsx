import { BellOffIcon } from "@solar-icons/solid/bold/bell-off";
import { ChatRoundDotsIcon } from "@solar-icons/solid/bold/chat-round-dots";
import { DocumentsIcon } from "@solar-icons/solid/bold/documents";
import { LinkIcon } from "@solar-icons/solid/bold/link";
import { SettingsIcon } from "@solar-icons/solid/bold/settings";
import { TrashBinTrashIcon } from "@solar-icons/solid/bold/trash-bin-trash";
import { createSignal, For, type JSX, onCleanup, Show } from "solid-js";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { findSettledDrawer } from "../../foundations/drawer-test";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import {
	hasIntermediate,
	recordHeightTransitions,
	sampleHeights,
	withSlowMotion,
} from "../../foundations/motion-test";
import { ThreadIcon } from "../../icons/custom";
import { Button } from "../Button/Button";
import { MarkReadIcon } from "../ContextMenu/menu-entries";
import { DeveloperModeCard } from "../DeveloperMode/DeveloperModeCard";
import { DestructiveRow } from "../List/List";
import { Modal, ModalClose, ModalContent } from "../Modal/Modal";
import { TextField } from "../TextField/TextField";
import { Drawer, DrawerContent, DrawerTrigger } from "./Drawer";

const meta = {
	title: "Overlays/Drawer",
	component: Drawer,
	parameters: { viewport: { defaultViewport: "iphone" } },
} satisfies Meta<typeof Drawer>;

export default meta;

type Story = StoryObj<typeof meta>;

type DrawerAction = { icon: JSX.Element; label: string };

const actions: DrawerAction[] = [
	{ icon: <MarkReadIcon />, label: "Mark as read" },
	{ icon: <BellOffIcon />, label: "Mute channel" },
	{ icon: <ThreadIcon />, label: "Start a thread" },
	{ icon: <ChatRoundDotsIcon />, label: "Show all threads" },
	{ icon: <LinkIcon />, label: "Copy channel link" },
];

const manageActions: DrawerAction[] = [
	{ icon: <DocumentsIcon />, label: "Duplicate" },
	{ icon: <SettingsIcon />, label: "Edit channel" },
];

const CHANNEL_AT_URI =
	"at://did:plc:ewvi7nxzyoun6zhxrhs64oiz/social.colibri.beta.channel/3lawesome";

const ActionGroup = (props: { actions: DrawerAction[] }) => {
	return (
		<div class="flex flex-col overflow-hidden rounded-control-lg bg-secondary">
			<For each={props.actions}>
				{(action, index) => (
					<>
						{index() > 0 && <div class="h-px bg-border" />}
						<button
							type="button"
							class="flex h-10 items-center gap-2 px-3 text-left text-sm font-semibold active:bg-secondary-highlight [&>svg]:size-6"
						>
							{action.icon}
							{action.label}
						</button>
					</>
				)}
			</For>
		</div>
	);
};

export const ContextMenu: Story = {
	render: () => (
		<Drawer>
			<DrawerTrigger as={Button} variant="secondary">
				Open channel menu
			</DrawerTrigger>
			<DrawerContent title="Awesome Channel" titleIcon={<ChatRoundDotsIcon />}>
				<ActionGroup actions={actions} />
				<ActionGroup actions={manageActions} />
				<DestructiveRow icon={<TrashBinTrashIcon />} label="Delete channel" />
				<DeveloperModeCard
					copyLabel="Copy AT-URI"
					copyValue={CHANNEL_AT_URI}
					explorerHref={`https://pdsls.dev/${CHANNEL_AT_URI}`}
				/>
			</DrawerContent>
		</Drawer>
	),
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open channel menu" }),
		);

		const dialog = await screen.findByRole("dialog");

		await expect(within(dialog).getByText("Awesome Channel")).toBeVisible();

		await expect(
			within(dialog)
				.getAllByRole("button")
				.map((button) => button.textContent?.trim())
				.slice(0, 8),
		).toEqual([
			"Mark as read",
			"Mute channel",
			"Start a thread",
			"Show all threads",
			"Copy channel link",
			"Duplicate",
			"Edit channel",
			"Delete channel",
		]);

		await expect(
			within(dialog).getByRole("button", { name: "Copy AT-URI" }),
		).toBeVisible();

		await expect(
			within(dialog).getByRole("link", { name: "Show on PDSls" }),
		).toHaveAttribute("href", `https://pdsls.dev/${CHANNEL_AT_URI}`);

		await waitFor(() =>
			expect(dialog).toContainElement(document.activeElement as HTMLElement),
		);

		await userEvent.keyboard("{Escape}");

		await waitFor(
			() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
			{ timeout: 2000 },
		);
	},
};

export const TallContentScrolls: Story = {
	render: () => (
		<Drawer>
			<DrawerTrigger as={Button} variant="secondary">
				Open long sheet
			</DrawerTrigger>
			<DrawerContent title="Members">
				<For each={Array.from({ length: 40 }, (_, index) => index + 1)}>
					{(index) => (
						<div class="flex h-12 shrink-0 items-center rounded-control-lg bg-secondary px-3 text-sm font-semibold">
							Member {index}
						</div>
					)}
				</For>
			</DrawerContent>
		</Drawer>
	),
};

export const InitiallyOpen: Story = {
	render: () => (
		<Drawer initialOpen>
			<DrawerContent title="Invite people to Awesome Space">
				<p class="text-sm text-muted-foreground">
					Drag the handle down, or flick it, to dismiss.
				</p>
			</DrawerContent>
		</Drawer>
	),
};

const QuickCloseDemo = () => {
	const [open, setOpen] = createSignal(false);

	return (
		<>
			<Button variant="secondary" onClick={() => setOpen(true)}>
				Open quick close
			</Button>
			<Drawer open={open()} onOpenChange={setOpen}>
				<DrawerContent title="Quick close">
					<Button variant="secondary" onClick={() => setOpen(false)}>
						Close now
					</Button>
				</DrawerContent>
			</Drawer>
		</>
	);
};

const closeDuringOpening = (delay: number): Story["play"] => {
	return async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open quick close" }),
		);

		const dialog = await screen.findByRole("dialog");

		await new Promise((resolve) => setTimeout(resolve, delay));
		within(dialog).getByRole("button", { name: "Close now" }).click();

		await waitFor(
			() =>
				expect(
					document.querySelector("[data-corvu-drawer-content]"),
				).toBeNull(),
			{ timeout: 4000 },
		);
	};
};

export const CloseDuringOpening: Story = {
	render: () => <QuickCloseDemo />,
	play: closeDuringOpening(50),
};

export const ClosesWithoutTransitionEnd: Story = {
	render: () => <QuickCloseDemo />,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open quick close" }),
		);

		const dialog = await screen.findByRole("dialog");

		await new Promise((resolve) => setTimeout(resolve, 900));
		dialog.style.transitionProperty = "none";
		within(dialog).getByRole("button", { name: "Close now" }).click();

		await waitFor(
			() =>
				expect(
					document.querySelector("[data-corvu-drawer-content]"),
				).toBeNull(),
			{ timeout: 4000 },
		);
	},
};

export const CloseRightAfterOpening: Story = {
	render: () => <QuickCloseDemo />,
	play: closeDuringOpening(0),
};

export const CloseMidTransition: Story = {
	render: () => <QuickCloseDemo />,
	play: closeDuringOpening(250),
};

const GrowingSheet = () => {
	const [expanded, setExpanded] = createSignal(false);

	return (
		<Drawer>
			<DrawerTrigger as={Button} variant="secondary">
				Open growing sheet
			</DrawerTrigger>
			<DrawerContent title="Notifications">
				<Button
					variant="secondary"
					onClick={() => setExpanded((value) => !value)}
				>
					{expanded() ? "Show less" : "Show more"}
				</Button>
				<Show when={expanded()}>
					<For each={[1, 2, 3, 4]}>
						{(index) => (
							<div class="flex h-12 shrink-0 items-center rounded-control-lg bg-secondary px-3 text-sm font-semibold">
								Option {index}
							</div>
						)}
					</For>
				</Show>
			</DrawerContent>
		</Drawer>
	);
};

export const AnimatesHeight: Story = {
	render: () => <GrowingSheet />,
	play: async ({ canvasElement }) => {
		const opening = recordHeightTransitions();

		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open growing sheet" }),
		);

		const dialog = await screen.findByRole("dialog");

		await new Promise((resolve) => setTimeout(resolve, 700));
		opening.stop();
		await expect(opening.count()).toBe(0);

		await waitFor(
			() => expect(dialog).not.toHaveAttribute("data-transitioning"),
			{ timeout: 3000 },
		);

		const before = dialog.offsetHeight;

		await withSlowMotion(async () => {
			const sampling = sampleHeights(dialog, 700);

			await userEvent.click(
				within(dialog).getByRole("button", { name: "Show more" }),
			);

			const samples = await sampling;

			await waitFor(() => expect(dialog.style.height).toBe(""), {
				timeout: 4000,
			});

			const after = dialog.offsetHeight;

			await expect(after).toBeGreaterThan(before + 150);
			await expect(hasIntermediate(samples, before, after)).toBe(true);
		});

		await userEvent.click(
			within(dialog).getByRole("button", { name: "Show less" }),
		);

		await waitFor(
			() => {
				expect(dialog.style.height).toBe("");
				expect(dialog.offsetHeight).toBe(before);
			},
			{ timeout: 3000 },
		);
	},
};

export const HeaderInsets: Story = {
	render: () => (
		<div class="flex gap-2 p-4">
			<Drawer>
				<DrawerTrigger as={Button} variant="secondary">
					Padded header
				</DrawerTrigger>
				<DrawerContent
					aria-label="Padded header"
					header={<span data-probe="padded">general</span>}
				>
					<p class="m-0 text-sm">Body</p>
				</DrawerContent>
			</Drawer>
			<Drawer>
				<DrawerTrigger as={Button} variant="secondary">
					Bleed header
				</DrawerTrigger>
				<DrawerContent
					aria-label="Bleed header"
					headerBleed
					header={<div data-probe="bleed" class="h-20 bg-primary" />}
				>
					<p class="m-0 text-sm">Body</p>
				</DrawerContent>
			</Drawer>
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const inset = async (name: string, probe: string) => {
			await userEvent.click(canvas.getByRole("button", { name }));

			const dialog = await screen.findByRole("dialog", { name });

			await waitFor(() => expect(dialog).toBeVisible());

			const box = dialog.getBoundingClientRect();

			const inner = (
				dialog.querySelector(`[data-probe="${probe}"]`) as HTMLElement
			).getBoundingClientRect();

			const result = {
				left: Math.round(inner.left - box.left),
				top: Math.round(inner.top - box.top),
			};

			await userEvent.keyboard("{Escape}");

			await waitFor(() =>
				expect(screen.queryByRole("dialog", { name })).toBeNull(),
			);

			return result;
		};

		const padded = await inset("Padded header", "padded");

		await expect(padded.left).toBe(16);
		await expect(padded.top).toBeGreaterThanOrEqual(24);

		const bleed = await inset("Bleed header", "bleed");

		await expect(bleed.left).toBe(0);
	},
};

const HandoffDemo = () => {
	const [first, setFirst] = createSignal(false);
	const [second, setSecond] = createSignal(false);

	return (
		<div class="p-4">
			<Button variant="secondary" onClick={() => setFirst(true)}>
				Open first
			</Button>
			<Drawer open={first()} onOpenChange={setFirst}>
				<DrawerContent title="First drawer">
					<Button
						onClick={() => {
							setFirst(false);
							setSecond(true);
						}}
					>
						Open second
					</Button>
				</DrawerContent>
			</Drawer>
			<Drawer open={second()} onOpenChange={setSecond}>
				<DrawerContent title="Second drawer">
					<p class="m-0 text-sm">Still here</p>
				</DrawerContent>
			</Drawer>
		</div>
	);
};

export const HandoffToAnotherDrawer: Story = {
	render: () => <HandoffDemo />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(canvas.getByRole("button", { name: "Open first" }));

		const first = await screen.findByRole("dialog", { name: "First drawer" });

		await waitFor(() => expect(first).toBeVisible());
		await new Promise((resolve) => setTimeout(resolve, 300));

		await userEvent.click(
			within(first).getByRole("button", { name: "Open second" }),
		);

		await screen.findByRole("dialog", { name: "Second drawer" });
		await new Promise((resolve) => setTimeout(resolve, 1200));

		await expect(
			screen.getByRole("dialog", { name: "Second drawer" }),
		).toBeVisible();

		await expect(
			screen.queryByRole("dialog", { name: "First drawer" }),
		).toBeNull();
	},
};

const UnsavedDrawer = () => {
	const [open, setOpen] = createSignal(false);
	const [nickname, setNickname] = createSignal("");

	return (
		<>
			<Button variant="secondary" onClick={() => setOpen(true)}>
				Edit nickname
			</Button>
			<Drawer
				open={open()}
				onOpenChange={setOpen}
				dirty={nickname() !== ""}
				discardDescription="Your nickname won't be saved."
			>
				<DrawerContent title="Nickname">
					<label class="flex flex-col gap-1 text-sm">
						Nickname
						<input
							value={nickname()}
							onInput={(event) => setNickname(event.currentTarget.value)}
							class="h-10 rounded-control border border-border bg-secondary px-3"
						/>
					</label>
				</DrawerContent>
			</Drawer>
		</>
	);
};

const drawerContent = () => {
	return document.querySelector<HTMLElement>("[data-corvu-drawer-content]");
};

const discardDialog = () => {
	return screen.queryByRole("dialog", { name: "Discard changes?" });
};

const SwappingDrawer = () => {
	const [renaming, setRenaming] = createSignal(false);

	return (
		<Drawer initialFocus="content">
			<DrawerTrigger as={Button} variant="secondary">
				Open options
			</DrawerTrigger>
			<DrawerContent title="Emoji options">
				<Show
					when={renaming()}
					fallback={
						<Button variant="secondary" onClick={() => setRenaming(true)}>
							Rename
						</Button>
					}
				>
					<TextField label="New name" placeholder="party_parrot" />
				</Show>
			</DrawerContent>
		</Drawer>
	);
};

const nextFrame = () => {
	return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
};

export const ViewSwapKeepsMovedFocus: Story = {
	render: () => <SwappingDrawer />,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open options" }),
		);

		const dialog = await screen.findByRole("dialog", { name: "Emoji options" });

		await waitFor(() => expect(document.activeElement).toBe(dialog), {
			timeout: 3000,
		});

		const rename = within(dialog).getByRole("button", { name: "Rename" });

		rename.focus();
		rename.click();
		await expect(document.activeElement).toBe(document.body);
		await nextFrame();
		await nextFrame();
		await nextFrame();

		const field = within(dialog).getByRole("textbox", { name: "New name" });

		field.focus();

		for (let frame = 0; frame < 4; frame++) await nextFrame();

		await expect(document.activeElement).toBe(field);
	},
};

export const RepromptsDuringPromptClose: Story = {
	render: () => <UnsavedDrawer />,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Edit nickname" }),
		);

		const field = await screen.findByRole("textbox", { name: "Nickname" });

		await userEvent.type(field, "Wren");
		await userEvent.keyboard("{Escape}");

		const first = await findSettledDrawer("Discard changes?");

		await userEvent.click(
			within(first).getByRole("button", { name: "Cancel" }),
		);

		await expect(first).toHaveAttribute("data-closing");
		await userEvent.keyboard("{Escape}");

		const second = await findSettledDrawer("Discard changes?");

		await userEvent.click(
			within(second).getByRole("button", { name: "Discard changes" }),
		);

		await waitFor(() => expect(drawerContent()).toBeNull(), { timeout: 3000 });

		await waitFor(() =>
			expect(document.body.style.pointerEvents).not.toBe("none"),
		);
	},
};

export const GuardsUnsavedChanges: Story = {
	render: () => <UnsavedDrawer />,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Edit nickname" }),
		);

		const field = await screen.findByRole("textbox", { name: "Nickname" });

		await userEvent.type(field, "Wren");
		await userEvent.keyboard("{Escape}");

		const prompt = await screen.findByRole("dialog", {
			name: "Discard changes?",
		});

		await expect(prompt).toHaveTextContent("Your nickname won't be saved.");
		await expectNoLayoutIssues(prompt);
		await expect(drawerContent()).not.toBeNull();

		await userEvent.click(
			within(prompt).getByRole("button", { name: "Cancel" }),
		);

		await waitFor(() => expect(discardDialog()).toBeNull());
		await expect(field).toHaveValue("Wren");

		const content = drawerContent() as HTMLElement;

		await waitFor(
			async () => {
				const before = content.getBoundingClientRect().top;

				await new Promise((resolve) => setTimeout(resolve, 120));
				expect(content.getBoundingClientRect().top).toBe(before);
			},
			{ timeout: 3000 },
		);

		const box = content.getBoundingClientRect();

		const at = (y: number) => {
			return {
				bubbles: true,
				pointerId: 7,
				pointerType: "mouse",
				isPrimary: true,
				clientX: box.left + box.width / 2,
				clientY: y,
			};
		};

		content.dispatchEvent(new PointerEvent("pointerdown", at(box.top + 8)));

		for (let step = 1; step <= 10; step += 1) {
			await new Promise((resolve) => requestAnimationFrame(resolve));

			content.dispatchEvent(
				new PointerEvent("pointermove", at(box.top + 8 + step * 60)),
			);
		}

		content.dispatchEvent(new PointerEvent("pointerup", at(box.top + 608)));

		const dragPrompt = await screen.findByRole("dialog", {
			name: "Discard changes?",
		});

		await userEvent.click(
			within(dragPrompt).getByRole("button", { name: "Cancel" }),
		);

		await waitFor(() => expect(discardDialog()).toBeNull());

		await waitFor(
			() =>
				expect(
					Math.abs(
						(drawerContent() as HTMLElement).getBoundingClientRect().top -
							box.top,
					),
				).toBeLessThan(1),
			{ timeout: 3000 },
		);

		await userEvent.keyboard("{Escape}");

		const last = await screen.findByRole("dialog", {
			name: "Discard changes?",
		});

		await userEvent.click(
			within(last).getByRole("button", { name: "Discard changes" }),
		);

		await waitFor(() => expect(drawerContent()).toBeNull(), { timeout: 4000 });

		await waitFor(() =>
			expect(document.body.style.pointerEvents).not.toBe("none"),
		);
	},
};

const KEYBOARD = 300;

const liftedDrawer = () => {
	return document.querySelector<HTMLElement>(
		"[data-corvu-drawer-content][data-keyboard-lift]",
	) as HTMLElement;
};

const expectFitsAboveKeyboard = async () => {
	const content = liftedDrawer();

	const overlayTop =
		Number.parseFloat(
			getComputedStyle(document.documentElement).getPropertyValue(
				"--overlay-top",
			),
		) || 0;

	await waitFor(() => {
		const box = content.getBoundingClientRect();

		expect(
			Math.abs(box.bottom - (window.innerHeight - KEYBOARD)),
		).toBeLessThanOrEqual(1);

		expect(box.top).toBeGreaterThanOrEqual(overlayTop - 1);
	});

	const field = content.querySelector("input") as HTMLInputElement;

	field.scrollIntoView({ block: "nearest" });

	await waitFor(() => {
		const box = field.getBoundingClientRect();

		expect(box.bottom).toBeLessThanOrEqual(window.innerHeight - KEYBOARD + 1);
		expect(box.top).toBeGreaterThanOrEqual(content.getBoundingClientRect().top);
	});
};

const keyboardLiftPlay: Story["play"] = async () => {
	await waitFor(() => expect(liftedDrawer()).toBeTruthy());

	const content = liftedDrawer();

	await new Promise((resolve) => setTimeout(resolve, 700));

	const rest = content.getBoundingClientRect().bottom;

	content.style.translate = "0 -120px";

	await waitFor(() =>
		expect(Math.round(content.getBoundingClientRect().bottom)).toBe(
			Math.round(rest - 120),
		),
	);

	content.style.translate = "";
	content.style.setProperty("--keyboard-lift", `${KEYBOARD}px`);
	await expectFitsAboveKeyboard();
	await expectNoLayoutIssues(content);
	content.style.removeProperty("--keyboard-lift");

	await waitFor(() =>
		expect(Math.round(content.getBoundingClientRect().bottom)).toBe(
			Math.round(rest),
		),
	);
};

export const KeyboardLift: Story = {
	render: () => (
		<Drawer initialOpen>
			<DrawerContent title="Rename channel">
				<TextField label="Name" placeholder="general" />
			</DrawerContent>
		</Drawer>
	),
	play: keyboardLiftPlay,
};

export const KeyboardLiftTall: Story = {
	render: () => (
		<Drawer initialOpen>
			<DrawerContent title="Members">
				<For each={Array.from({ length: 40 }, (_, index) => index + 1)}>
					{(index) => (
						<div class="flex h-12 shrink-0 items-center rounded-control-lg bg-secondary px-3 text-sm font-semibold">
							Member {index}
						</div>
					)}
				</For>
				<TextField label="Search" placeholder="Find a member" />
			</DrawerContent>
		</Drawer>
	),
	play: keyboardLiftPlay,
};

const touchTap = (element: HTMLElement) => {
	element.dispatchEvent(
		new PointerEvent("pointerdown", {
			bubbles: true,
			pointerType: "touch",
			isPrimary: true,
		}),
	);

	element.click();
};

const ComposerWithSheet = (props: { keepKeyboard?: boolean }) => {
	const [open, setOpen] = createSignal(false);
	const [search, setSearch] = createSignal<HTMLInputElement>();

	return (
		<div class="flex flex-col gap-3 p-4">
			<TextField label="Message" placeholder="Message #general" />
			<Button variant="secondary" onClick={() => setOpen(true)}>
				Open sheet
			</Button>
			<Drawer
				open={open()}
				onOpenChange={setOpen}
				initialFocus="content"
				initialFocusEl={props.keepKeyboard ? search() : undefined}
				keepKeyboard={props.keepKeyboard}
			>
				<DrawerContent title="Pick an emoji">
					<TextField
						label="Search emoji"
						placeholder="Search"
						ref={setSearch}
					/>
				</DrawerContent>
			</Drawer>
		</div>
	);
};

const trackComposerBlur = (field: HTMLElement) => {
	const record: { blurredTo?: EventTarget | null } = {};

	field.addEventListener(
		"focusout",
		(event) => {
			record.blurredTo = event.relatedTarget;
		},
		{ once: true },
	);

	return record;
};

export const DismissesKeyboard: Story = {
	render: () => <ComposerWithSheet />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const field = canvas.getByRole("textbox", { name: "Message" });

		field.focus();
		await expect(document.activeElement).toBe(field);

		const blur = trackComposerBlur(field);

		touchTap(canvas.getByRole("button", { name: "Open sheet" }));
		await expect(document.activeElement).not.toBe(field);
		await expect(blur.blurredTo).toBeNull();

		const drawer = await findSettledDrawer("Pick an emoji");

		await expectNoLayoutIssues(drawer);

		const search = within(drawer).getByRole("textbox", {
			name: "Search emoji",
		});

		search.focus();
		await expect(document.activeElement).toBe(search);
	},
};

export const KeepsKeyboard: Story = {
	render: () => <ComposerWithSheet keepKeyboard />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const field = canvas.getByRole("textbox", { name: "Message" });

		field.focus();

		const blur = trackComposerBlur(field);

		touchTap(canvas.getByRole("button", { name: "Open sheet" }));
		await expect(document.activeElement).toBe(field);

		const drawer = await findSettledDrawer("Pick an emoji");

		await expectNoLayoutIssues(drawer);

		const search = within(drawer).getByRole("textbox", {
			name: "Search emoji",
		});

		await waitFor(() => expect(document.activeElement).toBe(search), {
			timeout: 3000,
		});

		await expect(blur.blurredTo).toBe(search);
	},
};

const BodyProbe = () => {
	const [clicks, setClicks] = createSignal(0);

	return (
		<Button variant="secondary" onClick={() => setClicks(clicks() + 1)}>
			Behind clicks: {clicks()}
		</Button>
	);
};

const expectBodyInteractive = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);

	await waitFor(() => expect(document.body.style.pointerEvents).toBe(""), {
		timeout: 3000,
	});

	await userEvent.click(
		canvas.getByRole("button", { name: "Behind clicks: 0" }),
	);

	await expect(
		canvas.getByRole("button", { name: "Behind clicks: 1" }),
	).toBeInTheDocument();
};

const DrawerThenModalDemo = () => {
	const [drawer, setDrawer] = createSignal(false);
	const [modal, setModal] = createSignal(false);

	return (
		<div class="flex flex-col gap-2 p-4">
			<BodyProbe />
			<Button variant="secondary" onClick={() => setDrawer(true)}>
				Open options
			</Button>
			<Drawer open={drawer()} onOpenChange={setDrawer}>
				<DrawerContent title="Message options">
					<Button
						variant="destructive"
						onClick={() => {
							setDrawer(false);
							setModal(true);
						}}
					>
						Delete
					</Button>
				</DrawerContent>
			</Drawer>
			<Modal open={modal()} onOpenChange={setModal}>
				<ModalContent
					title="Delete message?"
					footer={<ModalClose>Cancel</ModalClose>}
				/>
			</Modal>
		</div>
	);
};

export const ModalFromClosingDrawer: Story = {
	render: () => <DrawerThenModalDemo />,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open options" }),
		);

		const drawer = await findSettledDrawer("Message options");

		await userEvent.click(
			within(drawer).getByRole("button", { name: "Delete" }),
		);

		const modal = await screen.findByRole("dialog", {
			name: "Delete message?",
		});

		await waitFor(
			() =>
				expect(
					screen.queryByRole("dialog", { name: "Message options" }),
				).toBeNull(),
			{ timeout: 3000 },
		);

		await userEvent.click(
			within(modal).getByRole("button", { name: "Cancel" }),
		);

		await waitFor(
			() =>
				expect(
					screen.queryByRole("dialog", { name: "Delete message?" }),
				).toBeNull(),
			{ timeout: 3000 },
		);

		await expectBodyInteractive(canvasElement);
	},
};

const ModalThenDrawerDemo = () => {
	const [drawer, setDrawer] = createSignal(false);
	const [modal, setModal] = createSignal(false);

	return (
		<div class="flex flex-col gap-2 p-4">
			<BodyProbe />
			<Button variant="secondary" onClick={() => setModal(true)}>
				Open settings
			</Button>
			<Modal open={modal()} onOpenChange={setModal}>
				<ModalContent title="Settings">
					<Button variant="secondary" onClick={() => setDrawer(true)}>
						More
					</Button>
				</ModalContent>
			</Modal>
			<Drawer open={drawer()} onOpenChange={setDrawer}>
				<DrawerContent title="More settings">
					<Button variant="secondary" onClick={() => setModal(false)}>
						Close settings
					</Button>
					<Button variant="secondary" onClick={() => setDrawer(false)}>
						Done
					</Button>
				</DrawerContent>
			</Drawer>
		</div>
	);
};

export const ModalClosesUnderDrawer: Story = {
	render: () => <ModalThenDrawerDemo />,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open settings" }),
		);

		const modal = await screen.findByRole("dialog", { name: "Settings" });

		await userEvent.click(within(modal).getByRole("button", { name: "More" }));

		const drawer = await findSettledDrawer("More settings");

		await userEvent.click(
			within(drawer).getByRole("button", { name: "Close settings" }),
		);

		await waitFor(
			() =>
				expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull(),
			{ timeout: 3000 },
		);

		await userEvent.click(within(drawer).getByRole("button", { name: "Done" }));

		await waitFor(
			() =>
				expect(
					screen.queryByRole("dialog", { name: "More settings" }),
				).toBeNull(),
			{ timeout: 3000 },
		);

		await expectBodyInteractive(canvasElement);
	},
};

const SIDE_COLUMN_WIDTH = 84;

const SideColumn = (props: { children: JSX.Element }) => {
	const root = document.documentElement;

	root.dataset.sideColumn = "";
	root.style.setProperty("--safe-area-right", `${SIDE_COLUMN_WIDTH}px`);

	onCleanup(() => {
		delete root.dataset.sideColumn;
		root.style.removeProperty("--safe-area-right");
	});

	return props.children;
};

export const SideColumnInset: Story = {
	name: "Inset beside the side column",
	render: () => (
		<SideColumn>
			<Drawer initialOpen>
				<DrawerContent title="Invite people to Awesome Space">
					<p class="text-sm text-muted-foreground">
						The sheet ends at the side column, with both top corners rounded.
					</p>
				</DrawerContent>
			</Drawer>
		</SideColumn>
	),
	play: async () => {
		const drawer = await findSettledDrawer("Invite people to Awesome Space");
		const rect = drawer.getBoundingClientRect();
		const style = getComputedStyle(drawer);

		await expect(Math.round(rect.right)).toBe(
			window.innerWidth - SIDE_COLUMN_WIDTH,
		);

		await expect(Math.round(rect.left)).toBe(0);
		await expect(style.borderTopRightRadius).toBe(style.borderTopLeftRadius);
		await expect(style.paddingRight).toBe("0px");
		await expectNoLayoutIssues(drawer);
	},
};

export const SideColumnFill: Story = {
	name: "Full height under the side column",
	render: () => (
		<SideColumn>
			<Drawer initialOpen>
				<DrawerContent fill title="Edit profile">
					<p class="text-sm text-muted-foreground">
						Full-height sheets run under the side column and pad their content.
					</p>
				</DrawerContent>
			</Drawer>
		</SideColumn>
	),
	play: async () => {
		const drawer = await findSettledDrawer("Edit profile");

		await expect(Math.round(drawer.getBoundingClientRect().right)).toBe(
			window.innerWidth,
		);

		await expect(getComputedStyle(drawer).paddingRight).toBe(
			`${SIDE_COLUMN_WIDTH}px`,
		);
	},
};
