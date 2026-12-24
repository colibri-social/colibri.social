import { createSignal, type JSX, onCleanup, onMount, Show } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { findSettledDrawer } from "../../foundations/drawer-test";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { BlueskyPostEmbed } from "../Attachments/BlueskyPostEmbed";
import { LinkEmbed } from "../Attachments/LinkEmbed";
import type { MediaItem } from "../Attachments/MediaGrid";
import { MediaGrid } from "../Attachments/MediaGrid";
import { fixtureImage, fixtureImages } from "../Attachments/story-fixtures";
import { sharedClip } from "../Media/story-clip";
import { MessageRow } from "../Message/MessageRow";
import { createLightbox, Lightbox, mediaTileOrigin } from "./Lightbox";

const meta = {
	title: "Messaging/Lightbox",
	parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const iphone = { viewport: { defaultViewport: "iphone" } };
const NOW = new Date("2026-10-07T14:30:00");
const AT = new Date("2026-10-07T14:02:00");
const SHARE_URL = "https://colibri.social/m/3kz2example";

const withDownloads = (items: MediaItem[]) => {
	return items.map((item) => ({ ...item, downloadHref: item.src }));
};

const Screen = (props: { children: JSX.Element; desktop?: boolean }) => {
	return (
		<div
			class={
				props.desktop
					? "min-h-dvh max-w-[960px] bg-background py-4 text-foreground"
					: "min-h-dvh bg-background py-2 text-foreground"
			}
		>
			{props.children}
		</div>
	);
};

const Gallery = (props: {
	items: MediaItem[];
	text: string;
	desktop?: boolean;
}) => {
	const lightbox = createLightbox();
	let grid: HTMLDivElement | undefined;

	return (
		<Screen desktop={props.desktop}>
			<MessageRow
				author={{ name: "Lou" }}
				timestamp={AT}
				now={NOW}
				locale="en-GB"
				attachments={
					<div ref={grid}>
						<MediaGrid items={props.items} onOpen={lightbox.show} />
					</div>
				}
			>
				{props.text}
			</MessageRow>
			<Lightbox
				{...lightbox.props}
				items={props.items}
				getOriginElement={mediaTileOrigin(() => grid)}
				author={{ name: "Lou" }}
				timestamp={AT}
				now={NOW}
				locale="en-GB"
				shareUrl={SHARE_URL}
			/>
		</Screen>
	);
};

const galleryItems = withDownloads(fixtureImages(5));

const linkImage = withDownloads([fixtureImage(0, 1200, 630)]);
const blueskyImages = withDownloads(fixtureImages(3));

const EmbedGallery = (props: { desktop?: boolean }) => {
	const link = createLightbox();
	const bluesky = createLightbox();
	let linkBox: HTMLDivElement | undefined;
	let blueskyBox: HTMLDivElement | undefined;

	return (
		<Screen desktop={props.desktop}>
			<MessageRow
				author={{ name: "Lou" }}
				timestamp={AT}
				now={NOW}
				locale="en-GB"
				attachments={
					<div ref={linkBox}>
						<LinkEmbed
							url="https://atproto.com/guides/overview"
							siteName="AT Protocol"
							title="Protocol overview"
							description="The AT Protocol is an open, decentralized network for building social applications."
							image={linkImage[0]}
							accent="#1185fe"
							onOpenImage={() => link.show(0)}
						/>
					</div>
				}
			>
				This is how the firehose works
			</MessageRow>
			<MessageRow
				author={{ name: "Lis" }}
				timestamp={AT}
				now={NOW}
				locale="en-GB"
				attachments={
					<div ref={blueskyBox}>
						<BlueskyPostEmbed
							post={{
								url: "https://bsky.app/profile/lis.example/post/3kz2",
								author: { name: "Lis", handle: "lis.example" },
								text: "Three birds on the canal this morning.",
								media: blueskyImages,
								time: "2h",
							}}
							onOpenImage={bluesky.show}
						/>
					</div>
				}
			/>
			<Lightbox
				{...link.props}
				items={linkImage}
				getOriginElement={mediaTileOrigin(() => linkBox)}
				author={{ name: "Lou" }}
				timestamp={AT}
				now={NOW}
				locale="en-GB"
				shareUrl={SHARE_URL}
			/>
			<Lightbox
				{...bluesky.props}
				items={blueskyImages}
				getOriginElement={mediaTileOrigin(() => blueskyBox)}
				author={{ name: "Lis" }}
				timestamp={AT}
				now={NOW}
				locale="en-GB"
				shareUrl={SHARE_URL}
			/>
		</Screen>
	);
};

const stubClipboard = () => {
	const writes: string[] = [];

	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: {
			writeText: async (text: string) => {
				writes.push(text);
			},
		},
	});

	return writes;
};

const dialog = () => {
	return screen.findByRole("dialog");
};

const touch = (
	type: string,
	target: Element,
	x: number,
	y: number,
	pointerId = 1,
) => {
	return target.dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			cancelable: true,
			pointerType: "touch",
			pointerId,
			isPrimary: pointerId === 1,
			button: 0,
			clientX: x,
			clientY: y,
		}),
	);
};

const wait = (ms: number) => {
	return new Promise((resolve) => setTimeout(resolve, ms));
};

export const Gallery5: Story = {
	name: "Gallery",
	parameters: iphone,
	render: () => (
		<Gallery
			items={galleryItems}
			text="The canal was frozen over this morning."
		/>
	),
	play: async ({ canvasElement }) => {
		const tiles = within(canvasElement).getAllByRole("button", {
			name: /^Open image/,
		});

		const second = tiles[1] as HTMLElement;

		await userEvent.click(second);

		const viewer = await dialog();

		await expect(viewer).toHaveAccessibleName("Image 2 of 5 from Lou");
		await waitFor(() => expect(viewer).toHaveAttribute("data-phase", "open"));

		await expect(
			viewer.querySelector("[data-lightbox-counter]")?.textContent,
		).toBe("2 / 5");

		await userEvent.keyboard("{ArrowRight}");
		await waitFor(() => expect(viewer).toHaveAttribute("data-index", "2"));
		await expect(viewer).toHaveAccessibleName("Image 3 of 5 from Lou");

		const download = within(viewer).getByRole("link", { name: "Download" });

		await expect(download).toHaveAttribute(
			"href",
			galleryItems[2]?.downloadHref,
		);

		const writes = stubClipboard();

		await userEvent.click(
			within(viewer).getByRole("button", { name: "Copy link" }),
		);

		await waitFor(() =>
			expect(within(viewer).getByRole("status")).toHaveTextContent("Copied"),
		);

		await expect(writes).toEqual([SHARE_URL]);

		await userEvent.keyboard("{ArrowLeft}");
		await waitFor(() => expect(viewer).toHaveAttribute("data-index", "1"));
		await userEvent.keyboard("{Escape}");

		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);

		await waitFor(() => expect(second).toHaveFocus());
	},
};

const pointer = (
	type: string,
	target: Element,
	x: number,
	y: number,
	pointerType = "mouse",
	pointerId = 1,
) => {
	return target.dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			cancelable: true,
			pointerType,
			pointerId,
			isPrimary: pointerId === 1,
			button: 0,
			buttons: type === "pointerup" ? 0 : 1,
			clientX: x,
			clientY: y,
		}),
	);
};

const openFirst = async (canvasElement: HTMLElement) => {
	await userEvent.click(
		within(canvasElement).getAllByRole("button", {
			name: /^Open image/,
		})[0] as HTMLElement,
	);

	const viewer = await dialog();

	await waitFor(() => expect(viewer).toHaveAttribute("data-phase", "open"));

	return viewer;
};

export const ClickZoom: Story = {
	render: () => (
		<Gallery
			desktop
			items={galleryItems}
			text="Click a photo to zoom in, click again to zoom out."
		/>
	),
	play: async ({ canvasElement }) => {
		const viewer = await openFirst(canvasElement);

		const media = viewer.querySelector(
			"[data-lightbox-slide='0'] [data-lightbox-media]",
		) as HTMLElement;

		const clickAt = (target: Element, x: number, y: number) => {
			pointer("pointerdown", target, x, y);
			pointer("pointerup", target, x, y);
		};

		const center = () => {
			const rect = media.getBoundingClientRect();

			return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
		};

		clickAt(media, center().x, center().y);
		await waitFor(() => expect(viewer).toHaveAttribute("data-zoomed"));

		const slide = viewer.querySelector<HTMLElement>(
			'[data-lightbox-slide="0"]',
		);

		const zoomedMedia = slide?.querySelector<HTMLElement>(
			"[data-lightbox-media]",
		);

		await waitFor(() =>
			expect(zoomedMedia?.getBoundingClientRect().width ?? 0).toBeGreaterThan(
				(slide?.getBoundingClientRect().width ?? 0) * 2,
			),
		);

		await expect(getComputedStyle(slide as HTMLElement).overflow).toBe(
			"visible",
		);

		await wait(400);
		clickAt(media, center().x, center().y);
		await waitFor(() => expect(viewer).not.toHaveAttribute("data-zoomed"));
		await wait(400);
		clickAt(media, center().x, center().y);
		await wait(60);
		clickAt(media, center().x, center().y);
		await wait(400);
		await expect(viewer).toHaveAttribute("data-zoomed");
		clickAt(media, center().x, center().y);
		await waitFor(() => expect(viewer).not.toHaveAttribute("data-zoomed"));
		await wait(400);

		const stage = viewer.querySelector("[data-lightbox-stage]") as HTMLElement;
		const rect = media.getBoundingClientRect();

		clickAt(stage, Math.max(4, rect.left / 2), rect.top + rect.height - 4);

		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
	},
};

export const SwipeDownToClose: Story = {
	parameters: iphone,
	render: () => (
		<Gallery items={galleryItems.slice(0, 2)} text="Swipe down to close." />
	),
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getAllByRole("button", {
				name: /^Open image/,
			})[0] as HTMLElement,
		);

		const viewer = await dialog();

		await waitFor(() => expect(viewer).toHaveAttribute("data-phase", "open"));

		const stage = viewer.querySelector("[data-lightbox-stage]") as HTMLElement;
		const x = window.innerWidth / 2;
		const y = window.innerHeight / 2;

		touch("pointerdown", stage, x, y);

		for (let step = 1; step <= 10; step++) {
			await wait(16);
			touch("pointermove", stage, x, y + step * 22);
		}

		touch("pointerup", stage, x, y + 220);

		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
	},
};

export const SwipeBetweenImages: Story = {
	parameters: iphone,
	render: () => (
		<Gallery items={galleryItems.slice(0, 3)} text="Swipe sideways." />
	),
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getAllByRole("button", {
				name: /^Open image/,
			})[0] as HTMLElement,
		);

		const viewer = await dialog();

		await waitFor(() => expect(viewer).toHaveAttribute("data-phase", "open"));

		const stage = viewer.querySelector("[data-lightbox-stage]") as HTMLElement;
		const x = window.innerWidth * 0.8;
		const y = window.innerHeight / 2;

		touch("pointerdown", stage, x, y);

		for (let step = 1; step <= 10; step++) {
			await wait(16);
			touch("pointermove", stage, x - step * 25, y);
		}

		touch("pointerup", stage, x - 250, y);
		await waitFor(() => expect(viewer).toHaveAttribute("data-index", "1"));
		await userEvent.keyboard("{Escape}");

		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
	},
};

export const SingleImage: Story = {
	parameters: iphone,
	render: () => (
		<Gallery
			items={withDownloads([fixtureImage(3, 1200, 1600)])}
			text="One tall photo."
		/>
	),
};

const longAlt =
	"A narrow canal at dawn with a thin sheet of ice across the water. Two crows sit on the iron railing in the foreground, one looking straight at the camera, and a cyclist in a yellow jacket crosses the stone bridge in the distance while the street lamps are still on.";

const veryLongAlt = Array.from({ length: 12 }, () => longAlt).join(" ");

const altPanel = (viewer: HTMLElement) => {
	return viewer.querySelector("[data-lightbox-alt-panel]") as HTMLElement;
};

const currentMedia = (viewer: HTMLElement) => {
	return viewer.querySelector(
		"[data-lightbox-slide='0'] [data-lightbox-media]",
	) as HTMLElement;
};

const expectCaptionBelowImage = async (viewer: HTMLElement) => {
	const image = currentMedia(viewer).getBoundingClientRect();
	const panel = altPanel(viewer).getBoundingClientRect();

	await expect(image.height).toBeGreaterThan(window.innerHeight / 2);
	await expect(panel.top).toBeGreaterThanOrEqual(image.bottom);
};

const expandCaption = async (viewer: HTMLElement) => {
	const before = currentMedia(viewer).getBoundingClientRect();
	const more = within(viewer).getByRole("button", { name: "Show more" });

	await userEvent.click(more);
	await expect(more).toHaveAttribute("aria-expanded", "true");

	const after = currentMedia(viewer).getBoundingClientRect();
	const panel = altPanel(viewer).getBoundingClientRect();
	const caption = viewer.querySelector("[data-lightbox-alt]") as HTMLElement;
	const captionBox = caption.getBoundingClientRect();

	await expect(after.top).toBe(before.top);
	await expect(after.height).toBe(before.height);
	await expect(captionBox.top).toBeGreaterThanOrEqual(panel.top);

	await expect(more.getBoundingClientRect().bottom).toBeLessThanOrEqual(
		panel.bottom,
	);

	return caption;
};

const closeWithEscape = async () => {
	await userEvent.keyboard("{Escape}");

	await waitFor(() =>
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
	);
};

const playLongAlt: Story["play"] = async ({ canvasElement }) => {
	const viewer = await openFirst(canvasElement);

	await expectCaptionBelowImage(viewer);

	const caption = await expandCaption(viewer);

	await expect(caption.scrollHeight).toBeLessThanOrEqual(caption.clientHeight);
	await closeWithEscape();
};

export const LongAltText: Story = {
	parameters: iphone,
	render: () => (
		<Gallery
			items={withDownloads([fixtureImage(1, 1200, 2600, { alt: longAlt })])}
			text="With a long description."
		/>
	),
	play: playLongAlt,
};

export const LongAltTextDesktop: Story = {
	render: () => (
		<Gallery
			desktop
			items={withDownloads([fixtureImage(1, 1200, 1600, { alt: longAlt })])}
			text="The photo ends above the description."
		/>
	),
	play: playLongAlt,
};

export const ScrollingAltText: Story = {
	parameters: iphone,
	render: () => (
		<Gallery
			items={withDownloads([fixtureImage(1, 1200, 2600, { alt: veryLongAlt })])}
			text="The description scrolls once it fills 40% of the screen."
		/>
	),
	play: async ({ canvasElement }) => {
		const viewer = await openFirst(canvasElement);

		await expectCaptionBelowImage(viewer);

		const caption = await expandCaption(viewer);

		await expect(caption.clientHeight).toBeLessThanOrEqual(
			Math.ceil(window.innerHeight * 0.4),
		);

		await expect(caption.scrollHeight).toBeGreaterThan(caption.clientHeight);
		caption.scrollTop = 40;
		await expect(caption.scrollTop).toBe(40);
		await closeWithEscape();
	},
};

export const ZoomedAltText: Story = {
	render: () => (
		<Gallery
			desktop
			items={withDownloads([fixtureImage(1, 1200, 1600, { alt: longAlt })])}
			text="Zoomed in, the whole photo stays reachable."
		/>
	),
	play: async ({ canvasElement }) => {
		const viewer = await openFirst(canvasElement);
		const media = currentMedia(viewer);
		const box = media.getBoundingClientRect();
		const x = box.left + box.width / 2;
		const y = box.top + box.height / 2;

		pointer("pointerdown", media, x, y);
		pointer("pointerup", media, x, y);
		await waitFor(() => expect(viewer).toHaveAttribute("data-zoomed"));
		await wait(500);

		const drag = async (distance: number) => {
			pointer("pointerdown", media, x, y);
			pointer("pointermove", media, x, y + distance / 2);
			pointer("pointermove", media, x, y + distance);
			pointer("pointerup", media, x, y + distance);
			await wait(500);
		};

		await drag(3000);

		await expect(
			Math.abs(media.getBoundingClientRect().top),
		).toBeLessThanOrEqual(1);

		await drag(-6000);

		await expect(
			Math.abs(media.getBoundingClientRect().bottom - window.innerHeight),
		).toBeLessThanOrEqual(1);
	},
};

const VideoGallery = (props: { desktop?: boolean }) => {
	const [items, setItems] = createSignal<MediaItem[]>();

	onMount(async () => {
		const clip = await sharedClip(3);

		setItems([
			fixtureImage(0, 1600, 1000),
			{
				src: clip?.src ?? "",
				poster: clip?.poster,
				kind: "video",
				width: 640,
				height: 360,
				duration: "0:03",
				name: "clip.webm",
				alt: "A purple dot sliding back and forth",
				downloadHref: clip?.src,
			},
		]);
	});

	return (
		<Show when={items()}>
			{(list) => (
				<Gallery
					desktop={props.desktop}
					items={list()}
					text="A photo and a short clip."
				/>
			)}
		</Show>
	);
};

export const Video: Story = {
	parameters: iphone,
	render: () => <VideoGallery />,
};

export const Desktop: Story = {
	render: () => (
		<Gallery
			desktop
			items={withDownloads(fixtureImages(4))}
			text="Desktop shows arrows on the sides and hides the bars when the mouse rests."
		/>
	),
};

const slideShift = (viewer: HTMLElement) => {
	const slide = viewer.querySelector<HTMLElement>('[data-lightbox-slide="0"]');
	const match = slide?.style.transform.match(/translate3d\((-?[\d.]+)px/);

	return match ? Number.parseFloat(match[1] as string) : Number.NaN;
};

export const RapidNavigation: Story = {
	render: () => (
		<Gallery
			desktop
			items={galleryItems}
			text="Spam the arrows: the index and the slide position stay in sync."
		/>
	),
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getAllByRole("button", {
				name: /^Open image/,
			})[0] as HTMLElement,
		);

		const viewer = await dialog();

		await waitFor(() => expect(viewer).toHaveAttribute("data-phase", "open"));

		const next = within(viewer).getByRole("button", { name: "Next" });
		const previous = within(viewer).getByRole("button", { name: "Previous" });
		const limit = window.innerWidth + 32;
		const sequence = [next, next, next, previous, next, next, next, next, next];
		let expected = 0;

		for (const button of sequence) {
			await userEvent.click(button);

			expected = Math.min(
				galleryItems.length - 1,
				Math.max(0, expected + (button === next ? 1 : -1)),
			);

			await expect(viewer).toHaveAttribute("data-index", String(expected));
			await expect(Math.abs(slideShift(viewer))).toBeLessThanOrEqual(limit);
		}

		await expect(viewer).toHaveAttribute(
			"data-index",
			String(galleryItems.length - 1),
		);

		await waitFor(() => expect(slideShift(viewer)).toBe(0), { timeout: 3000 });
		await userEvent.keyboard("{Escape}");

		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
	},
};

const slideOffsetY = (viewer: HTMLElement) => {
	const slide = viewer.querySelector<HTMLElement>('[data-lightbox-slide="0"]');

	const match = slide?.style.transform.match(
		/translate3d\(-?[\d.]+px, (-?[\d.]+)px/,
	);

	return match ? Number.parseFloat(match[1] as string) : Number.NaN;
};

const dragStart = (target: Element) => {
	const event = new DragEvent("dragstart", {
		bubbles: true,
		cancelable: true,
	});

	target.dispatchEvent(event);

	return event;
};

export const DesktopMouseDrag: Story = {
	render: () => (
		<Gallery
			desktop
			items={galleryItems}
			text="Drag a photo with the mouse to drop it into another app."
		/>
	),
	play: async ({ canvasElement }) => {
		const viewer = await openFirst(canvasElement);

		const media = viewer.querySelector(
			"[data-lightbox-slide='0'] img[data-lightbox-media]",
		) as HTMLImageElement;

		await expect(media.draggable).toBe(true);

		const rect = media.getBoundingClientRect();
		const x = rect.left + rect.width / 2;
		const y = rect.top + rect.height / 2;

		pointer("pointerdown", media, x, y);

		for (let step = 1; step <= 10; step++) {
			await wait(16);
			pointer("pointermove", media, x - step * 25, y);
		}

		pointer("pointerup", media, x - 250, y);
		await expect(viewer).toHaveAttribute("data-index", "0");
		await expect(slideShift(viewer)).toBe(0);
		pointer("pointerdown", media, x, y);

		for (let step = 1; step <= 10; step++) {
			await wait(16);
			pointer("pointermove", media, x, y + step * 22);
		}

		pointer("pointerup", media, x, y + 220);
		await expect(viewer).toHaveAttribute("data-phase", "open");
		await expect(slideOffsetY(viewer)).toBe(0);
		pointer("pointerdown", media, x, y, "mouse", 7);
		pointer("pointermove", media, x + 6, y, "mouse", 7);
		await expect(dragStart(media).defaultPrevented).toBe(false);
		pointer("pointerdown", media, x, y);
		pointer("pointerup", media, x, y);

		await waitFor(() => expect(viewer).toHaveAttribute("data-zoomed"), {
			timeout: 3000,
		});

		await expect(media.draggable).toBe(false);
		await expect(dragStart(media).defaultPrevented).toBe(true);

		const before = media.style.transform;

		pointer("pointerdown", media, x, y);

		for (let step = 1; step <= 5; step++) {
			await wait(16);
			pointer("pointermove", media, x - step * 20, y);
		}

		pointer("pointerup", media, x - 100, y);
		await expect(media.style.transform).not.toBe(before);
		await expect(viewer).toHaveAttribute("data-index", "0");
		await userEvent.keyboard("{ArrowRight}");

		await waitFor(() => expect(viewer).toHaveAttribute("data-index", "1"), {
			timeout: 3000,
		});

		await userEvent.keyboard("{Escape}");

		await waitFor(
			() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
			{ timeout: 3000 },
		);
	},
};

export const DesktopVideo: Story = {
	render: () => <VideoGallery desktop />,
};

export const Embeds: Story = {
	parameters: iphone,
	render: () => <EmbedGallery />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const link = canvas.getByRole("link", { name: /Protocol overview/ });

		await expect(link).toHaveAttribute(
			"href",
			"https://atproto.com/guides/overview",
		);

		const image = canvas.getByRole("button", {
			name: "Open image from AT Protocol",
		});

		await userEvent.click(image);

		const viewer = await dialog();

		await waitFor(() => expect(viewer).toHaveAttribute("data-phase", "open"));
		await expect(viewer).toHaveAccessibleName("Image from Lou");
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		await waitFor(() => expect(image).toHaveFocus());
	},
};

const playerVideo = (container: Element) => {
	return container.querySelector(
		"[data-video-player] video",
	) as HTMLVideoElement;
};

export const VideoHandoff: Story = {
	parameters: iphone,
	render: () => <VideoGallery />,
	play: async ({ canvasElement }) => {
		const inlineVideo = await waitFor(
			() => {
				const video = playerVideo(canvasElement);

				expect(video).not.toBeNull();

				return video;
			},
			{ timeout: 8000 },
		);

		inlineVideo.muted = true;

		const inline = inlineVideo.closest("[data-video-player]") as HTMLElement;

		await waitFor(() =>
			expect(Number.isFinite(inlineVideo.duration)).toBe(true),
		);

		await userEvent.click(
			inline.querySelector("[data-video-surface]") as HTMLElement,
		);

		await waitFor(() => expect(inlineVideo.currentTime).toBeGreaterThan(0.6), {
			timeout: 3000,
		});

		await expect(
			within(inline).getByRole("button", { name: "Fullscreen" }),
		).toBeInTheDocument();

		await expect(
			within(inline).queryByRole("button", { name: "Expand video" }),
		).toBeNull();

		await userEvent.click(
			within(canvasElement).getByRole("button", { name: /^Open image/ }),
		);

		const viewer = await dialog();

		await waitFor(() => expect(viewer).toHaveAttribute("data-phase", "open"));
		await userEvent.keyboard("{ArrowRight}");
		await waitFor(() => expect(viewer).toHaveAttribute("data-index", "1"));

		const viewerVideo = await waitFor(() => {
			const video = playerVideo(viewer);

			expect(video).not.toBeNull();

			return video;
		});

		await waitFor(() => expect(inlineVideo.paused).toBe(true));

		await waitFor(() =>
			expect(Number.isFinite(viewerVideo.duration)).toBe(true),
		);

		viewerVideo.currentTime = 1.5;
		await waitFor(() => expect(viewerVideo.currentTime).toBeCloseTo(1.5, 1));
		viewerVideo.pause();

		const closedAt = viewerVideo.currentTime;

		await userEvent.keyboard("{Escape}");

		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);

		await waitFor(() =>
			expect(Math.abs(inlineVideo.currentTime - closedAt)).toBeLessThan(0.5),
		);
	},
};

const WHITE_IMAGE = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="2400"><rect width="1200" height="2400" fill="#ffffff"/></svg>',
)}`;

const onCopyImage = fn();
const onDownloadImage = fn();

export const ImageActionsAndScrims: Story = {
	name: "Image actions and alt text over a white image",
	parameters: iphone,
	render: () => {
		const [open, setOpen] = createSignal(true);

		return (
			<Lightbox
				items={[
					{
						src: WHITE_IMAGE,
						width: 1200,
						height: 2400,
						kind: "image",
						name: "white.png",
						alt: "A plain white page that fills the whole screen.",
					},
				]}
				open={open()}
				onOpenChange={setOpen}
				onCopyImage={onCopyImage}
				onDownloadImage={onDownloadImage}
			/>
		);
	},
	play: async () => {
		onCopyImage.mockClear();
		onDownloadImage.mockClear();

		const top = await waitFor(() => {
			const element = document.querySelector<HTMLElement>(
				'[data-lightbox-scrim="top"]',
			);

			if (!element) throw new Error("no top scrim");

			return element;
		});

		const panel = document.querySelector<HTMLElement>(
			"[data-lightbox-alt-panel]",
		);

		const copy = await screen.findByRole("button", { name: "Copy image" });
		const download = screen.getByRole("button", { name: "Download image" });
		const caption = document.querySelector<HTMLElement>("[data-lightbox-alt]");

		if (!caption || !panel) throw new Error("missing caption or panel");

		await waitFor(() => expect(getComputedStyle(top).opacity).toBe("1"));

		const topBox = top.getBoundingClientRect();
		const copyBox = copy.getBoundingClientRect();

		await expect(topBox.top).toBeLessThanOrEqual(copyBox.top);
		await expect(topBox.bottom).toBeGreaterThanOrEqual(copyBox.bottom);

		const panelBox = panel.getBoundingClientRect();
		const captionBox = caption.getBoundingClientRect();

		await expect(panelBox.top).toBeLessThanOrEqual(captionBox.top);
		await expect(panelBox.bottom).toBeGreaterThanOrEqual(captionBox.bottom);

		await expect(getComputedStyle(panel).backgroundColor).not.toBe(
			"rgba(0, 0, 0, 0)",
		);

		const onCopy = document.elementFromPoint(
			copyBox.left + copyBox.width / 2,
			copyBox.top + copyBox.height / 2,
		);

		await expect(!!onCopy && copy.contains(onCopy)).toBe(true);

		const onCaption = document.elementFromPoint(
			captionBox.left + 4,
			captionBox.top + captionBox.height / 2,
		);

		await expect(!!onCaption && caption.contains(onCaption)).toBe(true);

		const stage = document.querySelector<HTMLElement>("[data-lightbox-stage]");
		const toolbar = copy.closest<HTMLElement>("[data-lightbox-chrome]");

		const captionChrome = caption.closest<HTMLElement>(
			"[data-lightbox-chrome]",
		);

		if (!stage || !toolbar || !captionChrome) throw new Error("missing layers");

		const after = (a: Node, b: Node) => {
			return !!(
				a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
			);
		};

		await expect(after(stage, top)).toBe(true);
		await expect(after(top, toolbar)).toBe(true);
		await expect(after(stage, captionChrome)).toBe(true);

		for (const layer of [top, toolbar, captionChrome]) {
			await expect(getComputedStyle(layer).zIndex).toBe("auto");
		}

		await expect(getComputedStyle(top).pointerEvents).toBe("none");

		for (const element of [
			top,
			panel,
			...document.querySelectorAll<HTMLElement>("[data-lightbox-chrome]"),
		]) {
			await expect(getComputedStyle(element).backdropFilter).toMatch(
				/^(none|)$/,
			);
		}

		await expect(getComputedStyle(top).backgroundImage).toContain(
			"linear-gradient",
		);

		await userEvent.click(copy);
		await expect(onCopyImage).toHaveBeenCalledWith(0);
		await userEvent.click(download);
		await expect(onDownloadImage).toHaveBeenCalledWith(0);
	},
};

const onDownload = fn();

const DownloadHandlerGallery = () => {
	const [items, setItems] = createSignal<MediaItem[]>();
	const [open, setOpen] = createSignal(true);

	onMount(async () => {
		const clip = await sharedClip(3);

		setItems([
			{
				src: clip?.src ?? "",
				poster: clip?.poster,
				kind: "video",
				width: 640,
				height: 360,
				name: "clip.webm",
				alt: "A purple dot sliding back and forth",
			},
		]);
	});

	return (
		<Show when={items()}>
			{(list) => (
				<Lightbox
					items={list()}
					open={open()}
					onOpenChange={setOpen}
					onDownload={onDownload}
				/>
			)}
		</Show>
	);
};

export const DownloadHandler: Story = {
	name: "Download handler for a video",
	parameters: iphone,
	render: () => <DownloadHandlerGallery />,
	play: async () => {
		onDownload.mockClear();

		const download = await screen.findByRole("button", { name: "Download" });
		const toolbar = download.closest<HTMLElement>("[data-lightbox-chrome]");

		await expect(document.querySelector("a[download]")).toBeNull();
		await userEvent.click(download);
		await expect(onDownload).toHaveBeenCalledWith(0);

		if (toolbar) await expectNoLayoutIssues(toolbar);
	},
};

export const ImageMenuOnRightClick: Story = {
	name: "Image menu on right-click",
	render: () => {
		const [open, setOpen] = createSignal(true);

		return (
			<Lightbox
				items={[{ src: WHITE_IMAGE, width: 1200, height: 2400, kind: "image" }]}
				open={open()}
				onOpenChange={setOpen}
				onCopyImage={onCopyImage}
				onDownloadImage={onDownloadImage}
			/>
		);
	},
	play: async () => {
		onCopyImage.mockClear();

		const media = await waitFor(() => {
			const element = document.querySelector<HTMLElement>(
				'[data-lightbox-slide="0"] [data-lightbox-media]',
			);

			if (!element) throw new Error("no media");

			return element;
		});

		await new Promise((resolve) => setTimeout(resolve, 400));

		const box = media.getBoundingClientRect();

		const event = new MouseEvent("contextmenu", {
			bubbles: true,
			cancelable: true,
			clientX: box.left + box.width / 2,
			clientY: box.top + box.height / 2,
		});

		const hit = document.elementFromPoint(
			box.left + box.width / 2,
			box.top + box.height / 2,
		);

		if (!hit) throw new Error("nothing under the pointer");

		hit.dispatchEvent(event);
		await expect(event.defaultPrevented).toBe(true);

		const menu = await screen.findByRole("menu", { name: "Image options" });
		const copyItem = within(menu).getByRole("menuitem", { name: "Copy image" });
		const itemBox = copyItem.getBoundingClientRect();

		const topmost = document.elementFromPoint(
			itemBox.left + itemBox.width / 2,
			itemBox.top + itemBox.height / 2,
		);

		await expect(!!topmost && copyItem.contains(topmost)).toBe(true);

		await userEvent.click(
			within(menu).getByRole("menuitem", { name: "Copy image" }),
		);

		await expect(onCopyImage).toHaveBeenCalledWith(0);
	},
};

const ImageActionsViewer = () => {
	const [open, setOpen] = createSignal(true);

	return (
		<Lightbox
			items={[
				{ src: WHITE_IMAGE, width: 1200, height: 2400, kind: "image" },
				{ src: WHITE_IMAGE, width: 1200, height: 2400, kind: "image" },
			]}
			open={open()}
			onOpenChange={setOpen}
			onCopyImage={onCopyImage}
			onDownloadImage={onDownloadImage}
		/>
	);
};

const openViewerMedia = async () => {
	const viewer = await dialog();

	await waitFor(() => expect(viewer).toHaveAttribute("data-phase", "open"));

	const media = viewer.querySelector<HTMLElement>(
		'[data-lightbox-slide="0"] [data-lightbox-media]',
	);

	if (!media) throw new Error("no media");

	const box = media.getBoundingClientRect();
	const x = box.left + box.width / 2;
	const y = box.top + box.height / 2;
	const hit = document.elementFromPoint(x, y);

	if (!hit || !media.contains(hit)) throw new Error("media is not on top");

	return { viewer, hit, x, y };
};

export const ImageActionsOnLongPress: Story = {
	name: "Image actions drawer on long press",
	parameters: iphone,
	render: () => <ImageActionsViewer />,
	play: async () => {
		onCopyImage.mockClear();

		const { viewer, hit, x, y } = await openViewerMedia();

		touch("pointerdown", hit, x, y);

		const nativeMenu = new MouseEvent("contextmenu", {
			bubbles: true,
			cancelable: true,
			clientX: x,
			clientY: y,
		});

		hit.dispatchEvent(nativeMenu);
		await expect(nativeMenu.defaultPrevented).toBe(true);
		await wait(600);
		touch("pointerup", hit, x, y);

		const drawer = await findSettledDrawer("Image actions");

		await expect(screen.queryByRole("menu")).not.toBeInTheDocument();
		await expect(viewer).toHaveAttribute("data-phase", "open");
		await expectNoLayoutIssues(drawer);

		const copy = within(drawer).getByRole("button", { name: "Copy image" });

		within(drawer).getByRole("button", { name: "Download image" });

		const copyBox = copy.getBoundingClientRect();

		const topmost = document.elementFromPoint(
			copyBox.left + copyBox.width / 2,
			copyBox.top + copyBox.height / 2,
		);

		await expect(!!topmost && copy.contains(topmost)).toBe(true);
		await userEvent.click(copy);
		await expect(onCopyImage).toHaveBeenCalledWith(0);

		await waitFor(() =>
			expect(
				screen.queryByRole("dialog", { name: "Image actions" }),
			).not.toBeInTheDocument(),
		);

		await expect(screen.queryByRole("menu")).not.toBeInTheDocument();
		await expect(viewer).toHaveAttribute("data-phase", "open");
	},
};

const onDownloadVideo = fn();

const VideoActionsViewer = () => {
	const [open, setOpen] = createSignal(true);
	const [items, setItems] = createSignal<MediaItem[]>();

	onMount(async () => {
		const clip = await sharedClip(3);

		setItems([
			{
				src: clip?.src ?? "",
				poster: clip?.poster,
				kind: "video",
				width: 640,
				height: 360,
				name: "clip.webm",
			},
		]);
	});

	return (
		<Show when={items()}>
			{(list) => (
				<Lightbox
					items={list()}
					open={open()}
					onOpenChange={setOpen}
					onCopyImage={onCopyImage}
					onDownloadImage={onDownloadImage}
					onDownload={onDownloadVideo}
				/>
			)}
		</Show>
	);
};

export const VideoActionsOnLongPress: Story = {
	name: "Video actions drawer on long press",
	parameters: iphone,
	render: () => <VideoActionsViewer />,
	play: async () => {
		onDownloadVideo.mockClear();
		onCopyImage.mockClear();

		const viewer = await dialog();

		await waitFor(() => expect(viewer).toHaveAttribute("data-phase", "open"));

		const player = await waitFor(() => {
			const element = viewer.querySelector<HTMLElement>(
				'[data-lightbox-slide="0"] [data-video-player]',
			);

			expect(element).not.toBeNull();

			return element as HTMLElement;
		});

		const video = player.querySelector("video") as HTMLVideoElement;
		const box = player.getBoundingClientRect();
		const x = box.left + box.width / 2;
		const y = box.top + box.height / 3;
		const hit = document.elementFromPoint(x, y) as Element;

		await expect(player.contains(hit)).toBe(true);

		touch("pointerdown", hit, x, y);
		await wait(600);
		touch("pointerup", hit, x, y);

		const drawer = await findSettledDrawer("Video actions");

		await expectNoLayoutIssues(drawer);

		await expect(
			within(drawer).queryByRole("button", { name: "Copy image" }),
		).not.toBeInTheDocument();

		const download = within(drawer).getByRole("button", {
			name: "Download video",
		});

		await userEvent.click(download);
		await expect(onDownloadVideo).toHaveBeenCalledWith(0);
		await expect(onCopyImage).not.toHaveBeenCalled();
		await expect(video.paused).toBe(true);

		await waitFor(() =>
			expect(
				screen.queryByRole("dialog", { name: "Video actions" }),
			).not.toBeInTheDocument(),
		);

		await expect(viewer).toHaveAttribute("data-phase", "open");
	},
};

export const NoImageActionsWhileDragging: Story = {
	name: "No image actions during swipe or pinch",
	parameters: iphone,
	render: () => <ImageActionsViewer />,
	play: async () => {
		const { viewer, hit, x, y } = await openViewerMedia();

		const drawerShown = () => {
			return screen.queryByRole("dialog", { name: "Image actions" });
		};

		touch("pointerdown", hit, x, y);

		for (let step = 1; step <= 3; step++) {
			await wait(16);
			touch("pointermove", hit, x + step * 4, y);
		}

		await wait(600);
		touch("pointerup", hit, x + 12, y);
		await expect(drawerShown()).not.toBeInTheDocument();
		await waitFor(() => expect(viewer).toHaveAttribute("data-index", "0"));

		await wait(400);
		touch("pointerdown", hit, x, y, 1);
		touch("pointerdown", hit, x + 60, y + 60, 2);
		await wait(600);
		touch("pointerup", hit, x + 60, y + 60, 2);
		await wait(300);
		touch("pointerup", hit, x, y, 1);
		await expect(drawerShown()).not.toBeInTheDocument();
		await expect(screen.queryByRole("menu")).not.toBeInTheDocument();

		const toolbar = viewer.querySelector<HTMLElement>("[data-lightbox-chrome]");

		if (!toolbar) throw new Error("missing toolbar");

		await expectNoLayoutIssues(toolbar);
	},
};

const SIDE_COLUMN_TOP = 174;
const SIDE_COLUMN_CENTER = 48;

const SideColumn = (props: { children: JSX.Element }) => {
	const root = document.documentElement;

	root.dataset.sideColumn = "";
	root.style.setProperty("--side-column-top", `${SIDE_COLUMN_TOP}px`);
	root.style.setProperty("--side-column-center", `${SIDE_COLUMN_CENTER}px`);

	onCleanup(() => {
		delete root.dataset.sideColumn;
		root.style.removeProperty("--side-column-top");
		root.style.removeProperty("--side-column-center");
	});

	return props.children;
};

export const SideColumnActions: Story = {
	name: "Actions in the side column",
	parameters: iphone,
	render: () => {
		const [open, setOpen] = createSignal(true);

		return (
			<SideColumn>
				<Lightbox
					items={withDownloads(fixtureImages(3))}
					open={open()}
					onOpenChange={setOpen}
					author={{ name: "Lou" }}
					timestamp={AT}
					now={NOW}
					shareUrl={SHARE_URL}
					onCopyImage={onCopyImage}
					onDownloadImage={onDownloadImage}
				/>
			</SideColumn>
		);
	},
	play: async () => {
		const close = await screen.findByRole("button", { name: "Close" });

		const actions = Array.from(
			document.querySelectorAll<HTMLElement>("[data-lightbox-actions] > *"),
		).filter((element) => element.getBoundingClientRect().width > 1);

		const center = window.innerWidth - SIDE_COLUMN_CENTER;
		const tops = actions.map((element) => element.getBoundingClientRect().top);

		await expect(close.getBoundingClientRect().top).toBe(SIDE_COLUMN_TOP);
		await expect(Math.min(...tops)).toBe(SIDE_COLUMN_TOP);
		await expect(actions.length).toBe(4);

		for (const element of actions) {
			const rect = element.getBoundingClientRect();

			await expect(rect.left + rect.width / 2).toBe(center);
			await expect(rect.width).toBe(44);
		}

		const next = screen.queryByRole("button", { name: "Next" });

		if (next) {
			const arrow = next.getBoundingClientRect();

			await expect(arrow.right).toBeLessThanOrEqual(center - 22 - 16);
		}

		const chrome = document.querySelector<HTMLElement>(
			"[data-lightbox-chrome]",
		);

		if (chrome) await expectNoLayoutIssues(chrome);
	},
};
