import { BellIcon } from "@solar-icons/solid/bold/bell";
import { onCleanup, onMount } from "solid-js";
import { expect, fn, userEvent, waitFor } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import {
	emulateWindowChrome,
	expectClearOfWindowChrome,
	expectNoLayoutIssues,
} from "../../foundations/layout-test";
import { formatBytes } from "../Attachments/shared";
import { Button } from "../Button/Button";
import {
	MessageToast,
	type MessageToastProps,
	messageToastAnnouncement,
} from "./MessageToast";
import { Toaster, type ToasterPlatform } from "./Toaster";
import { clearToasts, type ToastId, toast } from "./toast-store";

type ToastStoryArgs = { platform: ToasterPlatform };

const meta = {
	title: "Overlays/Toast",
	component: Toaster,
	args: { platform: "desktop" },
	argTypes: {
		platform: { control: "inline-radio", options: ["desktop", "mobile"] },
	},
	decorators: [
		(Story, context) => {
			clearToasts();
			onCleanup(clearToasts);

			return (
				<div class="min-h-[480px] bg-background p-4">
					<Toaster platform={(context.args as ToastStoryArgs).platform} />
					<Story />
				</div>
			);
		},
	],
} satisfies Meta<typeof Toaster>;

export default meta;

type Story = StoryObj<typeof meta>;

const items = () => {
	return Array.from(document.querySelectorAll<HTMLElement>("li[data-toast]"));
};

const activeItems = () => {
	return items().filter((item) => !item.hasAttribute("data-dismissed"));
};

const list = () => {
	return document.querySelector<HTMLElement>("[data-toaster] ol");
};

const wait = (ms: number) => {
	return new Promise((resolve) => setTimeout(resolve, ms));
};

const drag = async (
	element: HTMLElement,
	dx: number,
	dy: number,
	pointerType = "mouse",
) => {
	const rect = element.getBoundingClientRect();
	const x = rect.left + rect.width / 2;
	const y = rect.top + rect.height / 2;
	const init = { pointerId: 7, pointerType, button: 0, bubbles: true };

	element.dispatchEvent(
		new PointerEvent("pointerdown", { ...init, clientX: x, clientY: y }),
	);

	const steps = 6;

	for (let step = 1; step <= steps; step++) {
		element.dispatchEvent(
			new PointerEvent("pointermove", {
				...init,
				clientX: x + (dx * step) / steps,
				clientY: y + (dy * step) / steps,
			}),
		);

		await wait(16);
	}

	element.dispatchEvent(
		new PointerEvent("pointerup", {
			...init,
			clientX: x + dx,
			clientY: y + dy,
		}),
	);
};

const DOWNLOAD_BYTES = 180 * 1024 * 1024;

const simulateDownload = () => {
	const title = "Downloading clip.mp4";
	const id = toast.loading(title, { announce: title });
	let received = 0;

	const timer = setInterval(() => {
		received = Math.min(DOWNLOAD_BYTES, received + DOWNLOAD_BYTES / 40);

		if (received >= DOWNLOAD_BYTES) {
			clearInterval(timer);
			toast.success("Saved clip.mp4", { id });

			return;
		}

		const percent = Math.floor((received / DOWNLOAD_BYTES) * 100);

		toast.loading(title, {
			id,
			description: `${percent}% of ${formatBytes(DOWNLOAD_BYTES)}`,
			announce: title,
		});
	}, 150);
};

const Playground = () => {
	let loadingId: ToastId | undefined;

	return (
		<div class="flex max-w-md flex-wrap gap-2">
			<Button variant="secondary" onClick={() => toast("Copied DID")}>
				Default
			</Button>
			<Button
				variant="secondary"
				onClick={() => toast.success("Profile saved")}
			>
				Success
			</Button>
			<Button
				variant="secondary"
				onClick={() =>
					toast.error("Couldn't send message", {
						description: "Check your connection and try again.",
						action: { label: "Retry" },
					})
				}
			>
				Error
			</Button>
			<Button
				variant="secondary"
				onClick={() =>
					toast.warning("Joined without a microphone", {
						description: "Check your input device in settings.",
						action: { label: "Settings" },
					})
				}
			>
				Warning
			</Button>
			<Button
				variant="secondary"
				onClick={() => toast.info("Voice moved to a closer region")}
			>
				Info
			</Button>
			<Button
				variant="secondary"
				onClick={() => {
					loadingId = toast.loading("Verifying AppView");

					const id = loadingId;

					setTimeout(() => toast.success("AppView verified", { id }), 1600);
				}}
			>
				Loading then success
			</Button>
			<Button variant="secondary" onClick={simulateDownload}>
				Download
			</Button>
			<Button
				variant="secondary"
				onClick={() =>
					toast("Message deleted", {
						action: { label: "Undo" },
					})
				}
			>
				With action
			</Button>
			<Button
				variant="secondary"
				onClick={() =>
					toast.custom(
						(id) => (
							<button
								type="button"
								onClick={() => toast.dismiss(id)}
								class="flex w-full cursor-pointer items-start gap-3 p-3 text-left hover:bg-popover-highlight"
							>
								<BellIcon class="mt-0.5 size-5 shrink-0 text-primary" />
								<span class="flex min-w-0 flex-col gap-0.5">
									<span class="eyebrow text-muted-foreground">Mention</span>
									<span class="text-sm font-semibold">
										Ada mentioned you in #general
									</span>
									<span class="truncate text-sm text-muted-foreground">
										Can you take a look at the release notes?
									</span>
								</span>
							</button>
						),
						{ announce: "Ada mentioned you in #general" },
					)
				}
			>
				Custom
			</Button>
			<Button variant="tertiary" onClick={() => toast.dismiss()}>
				Dismiss all
			</Button>
		</div>
	);
};

export const Desktop: Story = {
	render: () => <Playground />,
};

export const Mobile: Story = {
	args: { platform: "mobile" },
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => <Playground />,
};

const FakePanel = () => {
	let panel: HTMLDivElement | undefined;

	onMount(() => {
		const root = document.documentElement;

		const sync = () => {
			const rect = panel?.getBoundingClientRect();

			if (!rect) return;

			root.style.setProperty("--toast-left", `${Math.round(rect.left)}px`);

			root.style.setProperty(
				"--toast-bottom",
				`${Math.round(window.innerHeight - rect.top + 8)}px`,
			);

			root.style.setProperty("--toast-width", `${Math.round(rect.width)}px`);
		};

		const observer = new ResizeObserver(sync);

		if (panel) observer.observe(panel);

		sync();

		onCleanup(() => {
			observer.disconnect();

			for (const property of [
				"--toast-left",
				"--toast-bottom",
				"--toast-width",
			]) {
				root.style.removeProperty(property);
			}
		});
	});

	return (
		<div
			ref={panel}
			data-testid="fake-panel"
			class="fixed bottom-4 left-4 flex h-16 w-[300px] items-center rounded-surface border border-border bg-popover px-4 text-sm"
		>
			Your profile
		</div>
	);
};

export const AboveUserPanel: Story = {
	name: "Above the user panel",
	render: () => <FakePanel />,
	play: async () => {
		toast("Forwarded to #general");
		await waitFor(() => expect(activeItems()).toHaveLength(1));

		const panel = document.querySelector(
			"[data-testid='fake-panel']",
		) as HTMLElement;

		const region = document.querySelector("[data-toaster]") as HTMLElement;

		await waitFor(() =>
			expect(region.getBoundingClientRect().bottom).toBeLessThanOrEqual(
				panel.getBoundingClientRect().top - 7,
			),
		);

		await expect(
			Math.round(
				region.getBoundingClientRect().left -
					panel.getBoundingClientRect().left,
			),
		).toBe(0);

		await expect(Math.round(region.getBoundingClientRect().width)).toBe(300);
		panel.style.height = "160px";

		await waitFor(() =>
			expect(region.getBoundingClientRect().bottom).toBeLessThanOrEqual(
				panel.getBoundingClientRect().top - 7,
			),
		);
	},
};

export const Stacking: Story = {
	render: () => <Playground />,
	play: async () => {
		toast("First");
		toast("Second");
		toast("Third");
		toast.success("Fourth");
		await waitFor(() => expect(activeItems()).toHaveLength(4));

		await waitFor(() =>
			expect(document.querySelector("li[data-front]")).toHaveAttribute(
				"data-type",
				"success",
			),
		);

		const hidden = activeItems().filter(
			(item) => item.getAttribute("aria-hidden") === "true",
		);

		await expect(hidden).toHaveLength(1);

		const ol = list() as HTMLElement;

		await expect(ol).not.toHaveAttribute("data-expanded");

		const collapsedHeight = ol.getBoundingClientRect().height;

		await userEvent.hover(activeItems()[0]);
		await waitFor(() => expect(ol).toHaveAttribute("data-expanded"));

		await waitFor(() =>
			expect(ol.getBoundingClientRect().height).toBeGreaterThan(
				collapsedHeight + 40,
			),
		);

		await userEvent.unhover(activeItems()[0]);
		await waitFor(() => expect(ol).not.toHaveAttribute("data-expanded"));
	},
};

export const UpdateById: Story = {
	render: () => <Playground />,
	play: async () => {
		const id = toast.loading("Verifying AppView");

		await waitFor(() => expect(activeItems()).toHaveLength(1));
		await expect(activeItems()[0]).toHaveAttribute("data-type", "loading");

		toast.success("AppView verified", {
			id,
			description: "Requests now go to appview.example.",
		});

		await waitFor(() =>
			expect(activeItems()[0]).toHaveAttribute("data-type", "success"),
		);

		await expect(activeItems()).toHaveLength(1);
		await expect(activeItems()[0]).toHaveTextContent("AppView verified");
		await waitFor(() => expect(activeItems()[0]).toHaveAttribute("data-card"));

		await waitFor(() =>
			expect(document.querySelector("[role='status']")).toHaveTextContent(
				"AppView verified. Requests now go to appview.example.",
			),
		);
	},
};

export const ProgressAnnouncesOnce: Story = {
	render: () => <Playground />,
	play: async () => {
		const region = await waitFor(() => {
			const status = document.querySelector("[role='status']");

			if (!status) throw new Error("no status region");

			return status;
		});

		const spoken: string[] = [];

		const observer = new MutationObserver(() => {
			const text = region.textContent ?? "";

			if (text) spoken.push(text);
		});

		observer.observe(region, {
			childList: true,
			characterData: true,
			subtree: true,
		});

		const announce = "Downloading clip.mp4";

		const id = toast.loading(announce, {
			description: "0% of 180 MB",
			announce,
		});

		for (const percent of [25, 50, 75]) {
			await new Promise((resolve) => setTimeout(resolve, 50));

			toast.loading(announce, {
				id,
				description: `${percent}% of 180 MB`,
				announce,
			});
		}

		await waitFor(() =>
			expect(activeItems()[0]).toHaveTextContent("75% of 180 MB"),
		);

		toast.success("Saved clip.mp4", { id });

		await waitFor(() => expect(spoken).toContain("Saved clip.mp4"));
		observer.disconnect();

		await expect(spoken.filter((text) => text === announce)).toHaveLength(1);
	},
};

export const Dismiss: Story = {
	render: () => <Playground />,
	play: async () => {
		const id = toast("Copied DID");

		toast("Copied handle");
		await waitFor(() => expect(activeItems()).toHaveLength(2));
		toast.dismiss(id);
		await waitFor(() => expect(activeItems()).toHaveLength(1));
		await waitFor(() => expect(items()).toHaveLength(1));
		await expect(items()[0]).toHaveTextContent("Copied handle");
		toast.dismiss();
		await waitFor(() => expect(items()).toHaveLength(0));
	},
};

export const AutoCloseAndPause: Story = {
	render: () => <Playground />,
	play: async () => {
		const onAutoClose = fn();

		toast("Short lived", { duration: 400, onAutoClose });
		await waitFor(() => expect(activeItems()).toHaveLength(1));
		await userEvent.hover(activeItems()[0]);
		await wait(700);
		await expect(activeItems()).toHaveLength(1);
		await userEvent.unhover(activeItems()[0]);

		await waitFor(() => expect(onAutoClose).toHaveBeenCalledOnce(), {
			timeout: 2000,
		});

		await waitFor(() => expect(items()).toHaveLength(0));
	},
};

export const Action: Story = {
	render: () => <Playground />,
	play: async () => {
		const onUndo = fn();

		toast("Message deleted", { action: { label: "Undo", onClick: onUndo } });
		await waitFor(() => expect(activeItems()).toHaveLength(1));

		const button = activeItems()[0].querySelector(
			"[data-toast-action]",
		) as HTMLButtonElement;

		await expect(button).toHaveTextContent("Undo");

		const title = activeItems()[0].querySelector("p") as HTMLElement;

		await expect(button.getBoundingClientRect().top).toBeGreaterThanOrEqual(
			title.getBoundingClientRect().bottom,
		);

		await userEvent.click(button);
		await expect(onUndo).toHaveBeenCalledOnce();
		await waitFor(() => expect(items()).toHaveLength(0));
	},
};

export const SwipeDesktop: Story = {
	render: () => <Playground />,
	play: async () => {
		toast("Swipe me away");

		await waitFor(() =>
			expect(activeItems()[0]).toHaveAttribute("data-mounted"),
		);

		await drag(activeItems()[0], 60, 0);
		await wait(450);
		await expect(activeItems()).toHaveLength(1);
		await drag(activeItems()[0], -90, 0);
		await waitFor(() => expect(activeItems()).toHaveLength(0));
		await waitFor(() => expect(items()).toHaveLength(0));
	},
};

export const CloseButtonDesktop: Story = {
	render: () => <Playground />,
	play: async () => {
		toast("Copied DID");

		await waitFor(() =>
			expect(activeItems()[0]).toHaveAttribute("data-mounted"),
		);

		const close = activeItems()[0].querySelector<HTMLElement>(
			"[data-toast-close]",
		) as HTMLElement;

		await expect(close).toHaveAccessibleName("Dismiss notification");
		await expect(close).toHaveClass("opacity-0");
		await userEvent.hover(activeItems()[0]);
		await waitFor(() => expect(close).toHaveClass("opacity-100"));
		await userEvent.click(close);
		await waitFor(() => expect(activeItems()).toHaveLength(0));
		toast("Copied handle");

		await waitFor(() =>
			expect(activeItems()[0]).toHaveAttribute("data-mounted"),
		);

		const next = activeItems()[0].querySelector<HTMLElement>(
			"[data-toast-close]",
		) as HTMLElement;

		await userEvent.unhover(activeItems()[0]);
		await userEvent.keyboard("{Alt>}t{/Alt}");
		await userEvent.tab();
		await expect(next).toHaveFocus();
		await waitFor(() => expect(next).toHaveClass("opacity-100"));
	},
};

export const NoCloseButtonMobile: Story = {
	args: { platform: "mobile" },
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => <Playground />,
	play: async () => {
		toast("Copied DID");
		await waitFor(() => expect(activeItems()).toHaveLength(1));

		await expect(
			activeItems()[0].querySelector("[data-toast-close]"),
		).not.toBeInTheDocument();
	},
};

export const SwipeMobile: Story = {
	args: { platform: "mobile" },
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => <Playground />,
	play: async () => {
		toast("Swipe up to dismiss");

		await waitFor(() =>
			expect(activeItems()[0]).toHaveAttribute("data-mounted"),
		);

		await drag(activeItems()[0], 0, 40, "touch");
		await wait(450);
		await expect(activeItems()).toHaveLength(1);
		await drag(activeItems()[0], 0, -70, "touch");
		await waitFor(() => expect(activeItems()).toHaveLength(0));
		toast("Swipe left to dismiss");

		await waitFor(() =>
			expect(activeItems()[0]).toHaveAttribute("data-mounted"),
		);

		await drag(activeItems()[0], -80, 0, "touch");
		await waitFor(() => expect(activeItems()).toHaveLength(0));
		toast("Swipe right to dismiss");

		await waitFor(() =>
			expect(activeItems()[0]).toHaveAttribute("data-mounted"),
		);

		await drag(activeItems()[0], 80, 0, "touch");
		await waitFor(() => expect(activeItems()).toHaveLength(0));
	},
};

export const TapToExpandMobile: Story = {
	args: { platform: "mobile" },
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => <Playground />,
	play: async () => {
		toast("Copied DID");
		toast.success("Profile saved");
		await waitFor(() => expect(activeItems()).toHaveLength(2));

		const ol = list() as HTMLElement;

		await userEvent.pointer({ keys: "[TouchA]", target: activeItems()[0] });
		await waitFor(() => expect(ol).toHaveAttribute("data-expanded"));
		await userEvent.pointer({ keys: "[TouchA]", target: document.body });
		await waitFor(() => expect(ol).not.toHaveAttribute("data-expanded"));
	},
};

const MESSAGE_TOAST_ID = "message-toast";

type MessageSample = Omit<MessageToastProps, "onOpen">;

const shortMessage: MessageSample = {
	authorName: "Ada Lovelace",
	authorSeed: "did:plc:ada",
	location: "#general",
	text: "Can you take a look at the release notes?",
};

const longMessage: MessageSample = {
	authorName: "Bartholomew Featherstonehaugh-Montgomery",
	authorSeed: "did:plc:bartholomew",
	location: "Planning the spring community meetup and the venue shortlist",
	spaceName: "Hummingbird Enthusiasts of the Northern Hemisphere",
	text: "I went through every venue on the list and wrote up the pros and cons for each one, including capacity, accessibility, transit options and the catering situation.",
};

const showMessageToast = (
	sample: MessageSample,
	onOpen: () => void = () => {},
	duration?: number,
) => {
	return toast.custom(
		(id) => (
			<MessageToast
				{...sample}
				onOpen={() => {
					onOpen();
					toast.dismiss(id);
				}}
			/>
		),
		{
			id: MESSAGE_TOAST_ID,
			duration,
			announce: messageToastAnnouncement(sample),
		},
	);
};

const MessagePlayground = () => {
	return (
		<div class="flex max-w-md flex-wrap gap-2">
			<Button
				variant="secondary"
				onClick={() => showMessageToast(shortMessage)}
			>
				Short message
			</Button>
			<Button variant="secondary" onClick={() => showMessageToast(longMessage)}>
				Long message in another Space
			</Button>
			<Button
				variant="secondary"
				onClick={() =>
					showMessageToast({
						...shortMessage,
						location: "Release checklist",
						text: "Sent an image",
					})
				}
			>
				Thread message
			</Button>
		</div>
	);
};

const messageSurface = () => {
	return document.querySelector<HTMLElement>("[data-message-toast]");
};

export const MessageMobile: Story = {
	name: "Message (mobile)",
	args: { platform: "mobile" },
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => <MessagePlayground />,
	play: async () => {
		const onOpen = fn();

		showMessageToast(longMessage, onOpen);

		await waitFor(() =>
			expect(activeItems()[0]).toHaveAttribute("data-mounted"),
		);

		const item = activeItems()[0];
		const button = messageSurface() as HTMLElement;

		await waitFor(() =>
			expect(item.getBoundingClientRect().top).toBeGreaterThanOrEqual(8),
		);

		await expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(
			window.innerWidth - 16 + 0.5,
		);

		await expectNoLayoutIssues(item);

		for (const part of ["author", "location", "text"]) {
			const element = button.querySelector(
				`[data-message-toast-${part}]`,
			) as HTMLElement;

			await expect(getComputedStyle(element).textOverflow).toBe("ellipsis");
			await expect(element.scrollWidth).toBeGreaterThan(element.clientWidth);
		}

		const text = button.querySelector(
			"[data-message-toast-text]",
		) as HTMLElement;

		await expect(text.getBoundingClientRect().height).toBeLessThanOrEqual(21);

		await waitFor(() =>
			expect(document.querySelector("[role='status']")).toHaveTextContent(
				messageToastAnnouncement(longMessage),
			),
		);

		await userEvent.click(button);
		await expect(onOpen).toHaveBeenCalledOnce();
		await waitFor(() => expect(items()).toHaveLength(0));
	},
};

export const MessageReplacesPrevious: Story = {
	name: "Message replaces the previous one",
	args: { platform: "mobile" },
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => <MessagePlayground />,
	play: async () => {
		showMessageToast(shortMessage);
		await waitFor(() => expect(activeItems()).toHaveLength(1));
		showMessageToast(longMessage);

		await waitFor(() =>
			expect(messageSurface()).toHaveTextContent(longMessage.authorName),
		);

		await expect(activeItems()).toHaveLength(1);

		await expect(
			document.querySelectorAll("[data-message-toast]"),
		).toHaveLength(1);
	},
};

export const MessageSwipeUp: Story = {
	name: "Message swipe up",
	args: { platform: "mobile" },
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => <MessagePlayground />,
	play: async () => {
		const onOpen = fn();

		showMessageToast(shortMessage, onOpen);

		await waitFor(() =>
			expect(activeItems()[0]).toHaveAttribute("data-mounted"),
		);

		await drag(messageSurface() as HTMLElement, 0, -70, "touch");
		await waitFor(() => expect(activeItems()).toHaveLength(0));
		await expect(onOpen).not.toHaveBeenCalled();
	},
};

export const MessagePausesWhileTouched: Story = {
	name: "Message pauses while touched",
	args: { platform: "mobile" },
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => <MessagePlayground />,
	play: async () => {
		showMessageToast(shortMessage, () => {}, 400);
		await waitFor(() => expect(activeItems()).toHaveLength(1));

		const surface = messageSurface() as HTMLElement;
		const rect = surface.getBoundingClientRect();

		const init = {
			pointerId: 11,
			pointerType: "touch",
			button: 0,
			bubbles: true,
			clientX: rect.left + 20,
			clientY: rect.top + 20,
		};

		surface.dispatchEvent(new PointerEvent("pointerdown", init));
		await wait(800);
		await expect(activeItems()).toHaveLength(1);
		document.dispatchEvent(new PointerEvent("pointercancel", init));

		await waitFor(() => expect(activeItems()).toHaveLength(0), {
			timeout: 2000,
		});
	},
};

export const MessageClearsWindowChrome: Story = {
	name: "Message clears the window chrome",
	args: { platform: "mobile" },
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => {
		onCleanup(emulateWindowChrome());

		return <MessagePlayground />;
	},
	play: async () => {
		showMessageToast(shortMessage);

		await waitFor(() =>
			expect(activeItems()[0]).toHaveAttribute("data-mounted"),
		);

		await waitFor(() =>
			expectClearOfWindowChrome(
				document.querySelector("[data-toaster]") as HTMLElement,
			),
		);
	},
};
