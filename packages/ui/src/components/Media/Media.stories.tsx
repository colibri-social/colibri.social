import { createSignal, type JSX, Show } from "solid-js";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { HapticsProvider } from "../../utils/haptics";
import { Scrubber } from "./Scrubber";
import { createStoryClip } from "./story-clip";
import { VideoPlayer } from "./VideoPlayer";
import { FIRST_FRAME_FRAGMENT } from "./VideoSource";

const meta = {
	title: "Messaging/Media player",
	parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const iphone = { viewport: { defaultViewport: "iphone" } };

const Screen = (props: { children: JSX.Element; desktop?: boolean }) => {
	return (
		<div
			class={
				props.desktop
					? "flex min-h-dvh max-w-[960px] flex-col gap-6 bg-background p-6 text-foreground"
					: "flex min-h-dvh flex-col gap-6 bg-background p-4 text-foreground"
			}
		>
			{props.children}
		</div>
	);
};

const Section = (props: { title: string; children: JSX.Element }) => {
	return (
		<section class="flex flex-col gap-2">
			<h2 class="m-0 text-sm font-medium text-muted-foreground">
				{props.title}
			</h2>
			{props.children}
		</section>
	);
};

const seek = fn();
const seekEnd = fn();
const selection = fn();
const videoError = fn();

const ControlledScrubber = (props: {
	initial: number;
	max: number;
	buffered?: [number, number][];
	tone?: "surface" | "overlay";
	disabled?: boolean;
	label: string;
}) => {
	const [value, setValue] = createSignal(props.initial);

	return (
		<Scrubber
			label={props.label}
			value={value()}
			max={props.max}
			buffered={props.buffered}
			tone={props.tone}
			disabled={props.disabled}
			onSeek={(time) => {
				setValue(time);
				seek(time);
			}}
			onSeekEnd={seekEnd}
		/>
	);
};

export const Scrubbers: Story = {
	render: () => (
		<HapticsProvider
			haptics={{ impact: () => {}, selection, notification: () => {} }}
		>
			<Screen desktop>
				<Section title="On a surface">
					<div class="max-w-[416px] rounded-control-lg border border-border bg-card p-3">
						<ControlledScrubber
							label="Seek song"
							initial={83}
							max={296}
							buffered={[[0, 180]]}
						/>
					</div>
				</Section>
				<Section title="Over video">
					<div class="max-w-[416px] rounded-control-lg bg-linear-to-t from-black to-[#2d1b69] p-3 pt-16">
						<ControlledScrubber
							label="Seek clip"
							tone="overlay"
							initial={12}
							max={42}
							buffered={[
								[0, 20],
								[28, 34],
							]}
						/>
					</div>
				</Section>
				<Section title="Disabled">
					<div class="max-w-[416px] rounded-control-lg border border-border bg-card p-3">
						<ControlledScrubber
							label="Seek unavailable"
							initial={0}
							max={60}
							disabled
						/>
					</div>
				</Section>
			</Screen>
		</HapticsProvider>
	),
	play: async ({ canvasElement }) => {
		seek.mockClear();
		seekEnd.mockClear();
		selection.mockClear();

		const canvas = within(canvasElement);
		const slider = canvas.getByRole("slider", { name: "Seek song" });

		await expect(slider).toHaveAttribute("aria-valuetext", "1:23 of 4:56");
		slider.focus();
		await userEvent.keyboard("{ArrowRight}");
		await expect(seek).toHaveBeenLastCalledWith(88);
		await expect(slider).toHaveAttribute("aria-valuenow", "88");
		await userEvent.keyboard("{End}");
		await expect(seek).toHaveBeenLastCalledWith(296);
		await userEvent.keyboard("{Home}");
		await expect(seekEnd).toHaveBeenLastCalledWith(0);
		await userEvent.keyboard("{PageUp}");
		await expect(seek).toHaveBeenLastCalledWith(29.6);

		const track = slider.querySelector("[data-scrubber-track]") as HTMLElement;
		const rect = track.getBoundingClientRect();

		const at = (ratio: number) => {
			return rect.left + rect.width * ratio;
		};

		const y = rect.top + rect.height / 2;

		const fire = (type: string, x: number, pointerType = "touch") => {
			return slider.dispatchEvent(
				new PointerEvent(type, {
					bubbles: true,
					cancelable: true,
					pointerId: 7,
					pointerType,
					button: 0,
					clientX: x,
					clientY: y,
				}),
			);
		};

		seek.mockClear();
		selection.mockClear();
		fire("pointerdown", at(0.25));
		await expect(slider).toHaveAttribute("data-dragging");
		await expect(seek.mock.lastCall?.[0]).toBeCloseTo(74, 0);
		fire("pointermove", at(0.75));
		await expect(seek.mock.lastCall?.[0]).toBeCloseTo(222, 0);
		fire("pointermove", at(1.2));
		await expect(seek).toHaveBeenLastCalledWith(296);
		await expect(selection).toHaveBeenCalledTimes(1);
		fire("pointermove", at(1.4));
		await expect(selection).toHaveBeenCalledTimes(1);
		fire("pointerup", at(1.4));
		await expect(seekEnd).toHaveBeenLastCalledWith(296);
		await expect(slider).not.toHaveAttribute("data-dragging");

		const disabled = canvas.getByRole("slider", { name: "Seek unavailable" });

		await expect(disabled).toHaveAttribute("aria-disabled", "true");
	},
};

const ClipPlayer = (props: {
	desktop?: boolean;
	muted?: boolean;
	hideDelay?: number;
	broken?: boolean;
	label?: string;
	mimeType?: string;
	tile?: boolean;
}) => {
	const clip = createStoryClip(3);

	return (
		<Show when={clip()}>
			{(value) => (
				<VideoPlayer
					src={
						props.broken ? "data:video/webm;base64,AAAAAAAAAAAA" : value().src
					}
					mimeType={props.mimeType}
					onError={videoError}
					poster={value().poster}
					width={640}
					height={360}
					muted={props.muted}
					controlsHideDelay={props.hideDelay}
					label={props.label ?? "A purple dot sliding back and forth"}
					fit={props.tile ? "cover" : undefined}
					style={props.tile ? { "aspect-ratio": "auto" } : undefined}
					class={
						props.tile
							? "absolute inset-0 size-full"
							: props.desktop
								? "w-full max-w-[416px] rounded-control-lg"
								: "w-full rounded-control-lg"
					}
				/>
			)}
		</Show>
	);
};

const playerIn = async (canvasElement: HTMLElement) => {
	const root = await waitFor(
		() => {
			const element = canvasElement.querySelector(
				"[data-video-player]",
			) as HTMLElement | null;

			expect(element).not.toBeNull();

			return element as HTMLElement;
		},
		{ timeout: 8000 },
	);

	const video = root.querySelector("video") as HTMLVideoElement;

	await waitFor(() => expect(Number.isFinite(video.duration)).toBe(true), {
		timeout: 3000,
	});

	return { root, video };
};

export const Inline: Story = {
	parameters: iphone,
	render: () => (
		<Screen>
			<Section title="Tap the video to play">
				<ClipPlayer muted hideDelay={300} mimeType="video/webm" />
			</Section>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const { root, video } = await playerIn(canvasElement);
		const source = video.querySelector("source") as HTMLSourceElement;

		await expect(source.getAttribute("src")).toMatch(
			new RegExp(`${FIRST_FRAME_FRAGMENT}$`),
		);

		await expect(source).toHaveAttribute("type", "video/webm");
		await expect(video).not.toHaveAttribute("src");

		const player = within(root);
		const play = player.getByRole("button", { name: "Play" });

		await expect(play).toHaveAttribute("aria-pressed", "false");
		await userEvent.click(play);
		await waitFor(() => expect(video.paused).toBe(false));

		const pause = player.getByRole("button", { name: "Pause" });

		await expect(pause).toHaveAttribute("aria-pressed", "true");

		await expect(pause.querySelector("[data-swap]")).toHaveAttribute(
			"data-swap",
			"second",
		);

		(document.activeElement as HTMLElement | null)?.blur();

		await waitFor(
			() => expect(root).toHaveAttribute("data-controls", "hidden"),
			{ timeout: 2000 },
		);

		root.dispatchEvent(
			new PointerEvent("pointermove", {
				bubbles: true,
				pointerType: "mouse",
			}),
		);

		await waitFor(() =>
			expect(root).toHaveAttribute("data-controls", "visible"),
		);

		const unmute = player.getByRole("button", { name: "Unmute" });

		await expect(unmute).toHaveAttribute("aria-pressed", "true");
		await userEvent.click(unmute);
		await waitFor(() => expect(video.muted).toBe(false));

		await expect(player.getByRole("button", { name: "Mute" })).toHaveAttribute(
			"aria-pressed",
			"false",
		);

		await userEvent.click(player.getByRole("button", { name: "Mute" }));
		await waitFor(() => expect(video.muted).toBe(true));

		if (!video.paused) {
			await userEvent.click(player.getByRole("button", { name: "Pause" }));
			await waitFor(() => expect(video.paused).toBe(true));
		}

		await expect(player.getByRole("button", { name: "Play" })).toHaveAttribute(
			"aria-pressed",
			"false",
		);
	},
};

export const KeyboardControls: Story = {
	render: () => (
		<Screen desktop>
			<Section title="Space or K plays, J and L jump 10s, arrows jump 5s, M mutes">
				<ClipPlayer desktop muted />
			</Section>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const { root, video } = await playerIn(canvasElement);

		root.focus();
		await userEvent.keyboard("k");
		await waitFor(() => expect(video.paused).toBe(false));
		await userEvent.keyboard("k");
		await waitFor(() => expect(video.paused).toBe(true));
		await userEvent.keyboard("m");
		await waitFor(() => expect(video.muted).toBe(false));
		await userEvent.keyboard("m");
		await waitFor(() => expect(video.muted).toBe(true));
	},
};

export const Desktop: Story = {
	render: () => (
		<Screen desktop>
			<Section title="Hover the volume button for the slider">
				<ClipPlayer desktop />
			</Section>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const { root } = await playerIn(canvasElement);
		const slider = root.querySelector("[data-video-volume]") as HTMLElement;
		const group = slider.parentElement as HTMLElement;
		const mute = within(root).getByRole("button", { name: /^(Mute|Unmute)$/ });

		const width = () => {
			return slider.getBoundingClientRect().width;
		};

		await expect(width()).toBe(0);

		document.dispatchEvent(
			new PointerEvent("pointerdown", { pointerType: "mouse" }),
		);

		mute.focus();
		await new Promise((resolve) => setTimeout(resolve, 300));
		await expect(group).not.toHaveAttribute("data-keyboard-focus");
		await expect(width()).toBe(0);
		mute.blur();
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
		mute.focus();
		await expect(group).toHaveAttribute("data-keyboard-focus");
		await waitFor(() => expect(width()).toBe(64));

		await waitFor(() =>
			expect(Number(getComputedStyle(slider).opacity)).toBe(1),
		);

		mute.blur();
		await expect(group).not.toHaveAttribute("data-keyboard-focus");
		await waitFor(() => expect(width()).toBe(0));
	},
};

const expectControlsInside = async (root: HTMLElement) => {
	const fullscreen = within(root).getByRole("button", { name: "Fullscreen" });
	const player = root.getBoundingClientRect();
	const button = fullscreen.getBoundingClientRect();

	await expectNoLayoutIssues(root);
	await expect(button.left).toBeGreaterThanOrEqual(player.left);
	await expect(button.right).toBeLessThanOrEqual(player.right);
	await expect(button.top).toBeGreaterThanOrEqual(player.top);
	await expect(button.bottom).toBeLessThanOrEqual(player.bottom);
};

export const NarrowPlayer: Story = {
	render: () => (
		<Screen desktop>
			<Section title="A 220px player keeps every control inside">
				<div class="w-[220px]">
					<ClipPlayer desktop />
				</div>
			</Section>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const { root } = await playerIn(canvasElement);
		const slider = root.querySelector("[data-video-volume]") as HTMLElement;
		const group = slider.parentElement as HTMLElement;
		const duration = root.querySelector("[data-video-duration]") as Element;
		const mute = within(root).getByRole("button", { name: /^(Mute|Unmute)$/ });

		const opacity = () => {
			return Number(getComputedStyle(slider).opacity);
		};

		const width = () => {
			return slider.getBoundingClientRect().width;
		};

		await expect(root.getBoundingClientRect().width).toBe(220);
		await expect(getComputedStyle(duration).display).toBe("none");
		await expectControlsInside(root);

		await userEvent.hover(group);
		await expect(group).toHaveAttribute("data-hover");
		await waitFor(() => expect(opacity()).toBe(1));
		await expect(width()).toBeGreaterThan(0);
		await expectControlsInside(root);

		await userEvent.unhover(group);
		await waitFor(() => expect(width()).toBe(0));

		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
		mute.focus();
		await expect(group).toHaveAttribute("data-keyboard-focus");
		await waitFor(() => expect(opacity()).toBe(1));
		await expect(width()).toBeGreaterThan(0);
		await expectControlsInside(root);

		mute.blur();
		await waitFor(() => expect(width()).toBe(0));
	},
};

export const GalleryTile: Story = {
	render: () => (
		<Screen desktop>
			<Section title="A 150px gallery tile keeps only the clock and fullscreen">
				<div class="relative h-[200px] w-[150px] overflow-hidden rounded-control-lg">
					<ClipPlayer desktop muted hideDelay={200} tile />
				</div>
			</Section>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const { root } = await playerIn(canvasElement);

		const play = root.querySelector(
			'button[aria-label="Play"], button[aria-label="Pause"]',
		) as HTMLElement;

		const volume = root.querySelector("[data-video-volume]")
			?.parentElement as HTMLElement;

		await expect(root.getBoundingClientRect().width).toBe(150);
		await expect(getComputedStyle(play).display).toBe("none");
		await expect(getComputedStyle(volume).display).toBe("none");
		await expectControlsInside(root);

		const surface = root.querySelector("[data-video-surface]") as HTMLElement;
		const video = root.querySelector("video") as HTMLVideoElement;

		const tap = (pointerType: string) => {
			surface.dispatchEvent(
				new PointerEvent("click", { bubbles: true, pointerType }),
			);
		};

		const box = root.getBoundingClientRect();

		const controlsBox = (
			root.querySelector("[data-video-controls]") as HTMLElement
		).getBoundingClientRect();

		const centre = document.elementFromPoint(
			box.left + box.width / 2,
			box.top + box.height / 2,
		) as HTMLElement;

		const gradient = document.elementFromPoint(
			box.left + box.width / 2,
			controlsBox.top + 4,
		) as HTMLElement;

		await expect(
			centre.closest("[data-video-surface], [data-video-badge]"),
		).not.toBeNull();

		await expect(
			gradient.closest("[data-video-surface], [data-video-badge]"),
		).not.toBeNull();

		if (video.paused) await userEvent.click(centre);

		await waitFor(() => expect(video.paused).toBe(false));

		await waitFor(
			() => expect(root).toHaveAttribute("data-controls", "hidden"),
			{ timeout: 2000 },
		);

		tap("touch");
		await waitFor(() => expect(video.paused).toBe(true));
		tap("touch");
		await waitFor(() => expect(video.paused).toBe(false));
		tap("mouse");
		await waitFor(() => expect(video.paused).toBe(true));
	},
};

const tapAt = (x: number, y: number) => {
	const target = document.elementFromPoint(x, y);

	if (!target) throw new Error("Nothing at the tap point");

	target.dispatchEvent(
		new MouseEvent("click", {
			bubbles: true,
			clientX: x,
			clientY: y,
		}),
	);

	return target;
};

export const ShortPlayerTap: Story = {
	parameters: iphone,
	render: () => (
		<Screen>
			<Section title="Tapping the play badge on a short player plays it">
				<div class="w-[220px]">
					<ClipPlayer muted />
				</div>
			</Section>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const { root, video } = await playerIn(canvasElement);
		const badge = root.querySelector("[data-video-badge] > span") as Element;
		const rect = badge.getBoundingClientRect();
		const x = rect.left + rect.width / 2;
		const y = rect.top + rect.height / 2;

		await expect(root.getBoundingClientRect().height).toBeLessThan(160);

		const target = tapAt(x, y);

		await expect(target.closest("[data-video-badge]")).not.toBeNull();
		await waitFor(() => expect(video.paused).toBe(false), { timeout: 4000 });

		const player = within(root);

		await userEvent.click(player.getByRole("button", { name: "Pause" }));
		await waitFor(() => expect(video.paused).toBe(true));
		await expect(video.muted).toBe(true);
		await expect(player.getByRole("button", { name: "Play" })).toBeVisible();
	},
};

const BufferingPlayer = () => {
	let started = false;

	return (
		<div
			ref={(element) => {
				queueMicrotask(() => {
					if (started) return;

					started = true;

					setTimeout(() => {
						element.querySelector("video")?.dispatchEvent(new Event("waiting"));
					}, 800);
				});
			}}
		>
			<ClipPlayer label="A clip that is still loading" />
		</div>
	);
};

export const Buffering: Story = {
	parameters: iphone,
	render: () => (
		<Screen>
			<Section title="Buffering">
				<BufferingPlayer />
			</Section>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const { root, video } = await playerIn(canvasElement);

		video.dispatchEvent(new Event("waiting"));

		await waitFor(() =>
			expect(root.querySelector("[data-video-buffering]")).not.toBeNull(),
		);

		await expect(
			within(root).getByRole("img", { name: "Loading video" }),
		).toBeInTheDocument();
	},
};

export const PlaybackError: Story = {
	name: "Error",
	parameters: iphone,
	render: () => (
		<Screen>
			<Section title="A file that cannot be decoded">
				<ClipPlayer broken label="A broken clip" />
			</Section>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		videoError.mockClear();

		const canvas = within(canvasElement);
		const alert = await canvas.findByRole("alert", {}, { timeout: 3000 });

		await expect(alert).toHaveTextContent("This video can't be played");
		await expect(videoError).toHaveBeenCalledTimes(1);

		await userEvent.click(
			within(alert).getByRole("button", { name: "Try again" }),
		);

		await waitFor(() => expect(videoError).toHaveBeenCalledTimes(2), {
			timeout: 3000,
		});

		await expect(
			await canvas.findByRole("alert", {}, { timeout: 3000 }),
		).toHaveTextContent("This video can't be played");
	},
};

const ResignedPlayer = () => {
	const clip = createStoryClip(3);
	const [signature, setSignature] = createSignal<string>();

	return (
		<Show when={clip()}>
			{(value) => (
				<>
					<button type="button" onClick={() => setSignature("c41d")}>
						Re-sign link
					</button>
					<VideoPlayer
						src={
							signature()
								? `${value().src}?exp=1&sig=${signature()}`
								: value().src
						}
						mimeType="video/webm"
						poster={value().poster}
						width={640}
						height={360}
						muted
						label="A clip whose link gets re-signed"
						class="w-full rounded-control-lg"
					/>
				</>
			)}
		</Show>
	);
};

export const ResignedSourceKeepsPlayback: Story = {
	parameters: iphone,
	render: () => (
		<Screen>
			<Section title="A new signature on the same file">
				<ResignedPlayer />
			</Section>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const { video } = await playerIn(canvasElement);

		video.currentTime = 1.2;
		await waitFor(() => expect(video.currentTime).toBeCloseTo(1.2, 1));

		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Re-sign link" }),
		);

		await new Promise((resolve) => setTimeout(resolve, 300));

		await expect(video.querySelector("source")?.getAttribute("src")).toContain(
			"sig=c41d",
		);

		await expect(video.currentTime).toBeCloseTo(1.2, 1);
		await expect(video.error).toBeNull();
		await expect(canvasElement.querySelector("[data-video-error]")).toBeNull();
	},
};
