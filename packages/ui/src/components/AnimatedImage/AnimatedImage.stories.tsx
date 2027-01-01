import { createSignal, Show } from "solid-js";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { sniffLoopDuration } from "../../utils/animation-sniff";
import { GifAutoplayContext, GifLoopContext } from "../../utils/gif-loops";
import { setAppActive } from "../../utils/playback";
import { MediaGrid } from "../Attachments/MediaGrid";
import { Avatar } from "../Avatar/Avatar";
import { Banner } from "../Banner/Banner";
import { Lightbox } from "../Lightbox/Lightbox";
import { MemberRow } from "../Members/MemberRow";
import { MessageRow } from "../Message/MessageRow";
import { SpaceCard } from "../Space/SpaceCard";
import { SpaceIcon } from "../Space/SpaceIcon";
import { SpaceRail, SpaceRailItem } from "../SpaceRail/SpaceRail";
import { StatusText } from "../StatusField/StatusText";
import { AnimatedImage } from "./AnimatedImage";
import { bouncingDotGif, bouncingDotWebp } from "./fixtures";

const staticImage =
	"data:image/svg+xml;utf8," +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#8e51ff"/></svg>',
	);

const meta = {
	title: "Primitives/Animated image",
	component: AnimatedImage,
	parameters: { layout: "centered" },
} satisfies Meta<typeof AnimatedImage>;

export default meta;

type Story = StoryObj<typeof meta>;

const Frame = (props: { label: string; src: string; animated?: boolean }) => {
	return (
		<figure class="flex flex-col items-center gap-2">
			<span
				data-host=""
				class="relative block size-32 overflow-hidden rounded-surface bg-muted"
			>
				<AnimatedImage
					src={props.src}
					animated={props.animated}
					alt={props.label}
					class="absolute inset-0 size-full object-cover"
				/>
			</span>
			<figcaption class="text-sm text-muted-foreground">
				{props.label}
			</figcaption>
		</figure>
	);
};

const visibleMedia = (root: HTMLElement) => {
	return Array.from(
		root.querySelectorAll<HTMLElement>("[data-animated-image]"),
	).filter((element) => getComputedStyle(element).display !== "none");
};

const withReducedMotion = async (run: () => Promise<void>) => {
	const root = document.documentElement;
	const previous = root.dataset.reducedMotion;

	root.dataset.reducedMotion = "true";

	try {
		await run();
	} finally {
		root.dataset.reducedMotion = previous ?? "false";
	}
};

const withAppInactive = async (run: () => Promise<void>) => {
	setAppActive(false);

	try {
		await run();
	} finally {
		setAppActive(undefined);
	}
};

const loaded = async (root: HTMLElement) => {
	await waitFor(
		() => {
			const image = root.querySelector("img");

			expect(image?.complete && image.naturalWidth > 0).toBe(true);
		},
		{ timeout: 3000 },
	);
};

export const Gallery: Story = {
	render: () => (
		<div class="flex gap-6">
			<Frame label="Animated GIF" src={bouncingDotGif} />
			<Frame label="Static image" src={staticImage} />
		</div>
	),
};

export const PausesWhenAppInactive: Story = {
	render: () => <Frame label="Animated GIF" src={bouncingDotGif} />,
	play: async ({ canvasElement }) => {
		await loaded(canvasElement);

		const host = canvasElement.querySelector<HTMLElement>("[data-host]");

		if (!host) throw new Error("Missing host");

		const playingBox = host
			.querySelector("[data-animated-image]")
			?.getBoundingClientRect();

		await expect(visibleMedia(host)[0]).toHaveAttribute(
			"data-animated-image",
			"playing",
		);

		await withAppInactive(async () => {
			await waitFor(() =>
				expect(visibleMedia(host)[0]).toHaveAttribute(
					"data-animated-image",
					"paused",
				),
			);

			const frame = visibleMedia(host)[0];

			await expect(visibleMedia(host)).toHaveLength(1);
			await expect(frame.tagName).toBe("CANVAS");
			await expect(frame).toHaveAttribute("role", "img");
			await expect(frame).toHaveAttribute("aria-label", "Animated GIF");

			const box = frame.getBoundingClientRect();

			await expect(box.width).toBe(playingBox?.width);
			await expect(box.height).toBe(playingBox?.height);
			await expect(box.top).toBe(playingBox?.top);
			await expect(box.left).toBe(playingBox?.left);
		});

		await waitFor(() =>
			expect(visibleMedia(host)[0]).toHaveAttribute(
				"data-animated-image",
				"playing",
			),
		);

		await expect(host.querySelector("canvas")).toBeNull();
	},
};

export const PausesForReducedMotion: Story = {
	render: () => <Frame label="Animated GIF" src={bouncingDotGif} />,
	play: async ({ canvasElement }) => {
		await loaded(canvasElement);

		const host = canvasElement.querySelector<HTMLElement>("[data-host]");

		if (!host) throw new Error("Missing host");

		await withReducedMotion(async () => {
			await waitFor(() =>
				expect(visibleMedia(host)[0]).toHaveAttribute(
					"data-animated-image",
					"paused",
				),
			);

			await userEvent.hover(host);

			await waitFor(() =>
				expect(visibleMedia(host)[0]).toHaveAttribute(
					"data-animated-image",
					"playing",
				),
			);

			await userEvent.unhover(host);

			await waitFor(() =>
				expect(visibleMedia(host)[0]).toHaveAttribute(
					"data-animated-image",
					"paused",
				),
			);
		});

		await waitFor(() =>
			expect(visibleMedia(host)[0]).toHaveAttribute(
				"data-animated-image",
				"playing",
			),
		);
	},
};

export const StaticImagesAreUntouched: Story = {
	render: () => <Frame label="Static image" src={staticImage} />,
	play: async ({ canvasElement }) => {
		await loaded(canvasElement);

		await withAppInactive(async () => {
			const image = within(canvasElement).getByRole("img", {
				name: "Static image",
			});

			await expect(image.tagName).toBe("IMG");
			await expect(image).not.toHaveAttribute("data-animated-image");
			await expect(canvasElement.querySelector("canvas")).toBeNull();
		});
	},
};

const mediaState = (root: HTMLElement) => {
	return visibleMedia(root)[0]?.getAttribute("data-animated-image");
};

export const ChatGifToggle: Story = {
	render: () => (
		<div class="w-80">
			<MediaGrid
				items={[
					{
						src: bouncingDotGif,
						kind: "gif",
						width: 64,
						height: 64,
						alt: "Bouncing dot",
					},
				]}
			/>
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await loaded(canvasElement);
		await expect(canvas.queryByRole("button", { name: "Play GIF" })).toBeNull();

		await withReducedMotion(async () => {
			await waitFor(() => expect(mediaState(canvasElement)).toBe("paused"));

			const toggle = await canvas.findByRole("button", { name: "Play GIF" });

			await expect(toggle).toHaveAttribute("aria-pressed", "false");
			await userEvent.click(toggle);
			await waitFor(() => expect(mediaState(canvasElement)).toBe("playing"));

			await expect(
				canvas.getByRole("button", { name: "Pause GIF" }),
			).toHaveAttribute("aria-pressed", "true");

			await withAppInactive(async () => {
				await waitFor(() => expect(mediaState(canvasElement)).toBe("paused"));
			});

			await waitFor(() => expect(mediaState(canvasElement)).toBe("playing"));
			await userEvent.click(canvas.getByRole("button", { name: "Pause GIF" }));
			await waitFor(() => expect(mediaState(canvasElement)).toBe("paused"));
		});
	},
};

const dotGrid = (label: string) => {
	return (
		<MediaGrid
			items={[
				{
					src: bouncingDotGif,
					kind: "gif",
					width: 64,
					height: 64,
					alt: label,
				},
			]}
		/>
	);
};

export const ChatGifLoopLimit: Story = {
	render: () => (
		<div class="flex w-80 flex-col gap-4">
			<div data-limited="">
				<GifLoopContext.Provider value={() => 2}>
					{dotGrid("Limited dot")}
				</GifLoopContext.Provider>
			</div>
			<div data-unlimited="">{dotGrid("Unlimited dot")}</div>
		</div>
	),
	play: async ({ canvasElement }) => {
		const limited = canvasElement.querySelector<HTMLElement>("[data-limited]");

		const unlimited =
			canvasElement.querySelector<HTMLElement>("[data-unlimited]");

		if (!limited || !unlimited) throw new Error("Missing grids");

		await loaded(limited);
		await loaded(unlimited);
		await expect(mediaState(limited)).toBe("playing");

		await waitFor(() => expect(mediaState(limited)).toBe("paused"), {
			timeout: 3000,
		});

		await expect(mediaState(unlimited)).toBe("playing");

		const tile = within(limited).getByRole("button", {
			name: "Open GIF: Limited dot",
		});

		await userEvent.hover(tile);
		await waitFor(() => expect(mediaState(limited)).toBe("playing"));
		await userEvent.unhover(tile);
		await waitFor(() => expect(mediaState(limited)).toBe("paused"));
	},
};

export const ChatGifLimitWaitsForScroll: Story = {
	render: () => (
		<div data-scroller="" class="h-80 w-80 overflow-y-auto">
			<div class="h-[200vh]" />
			<GifLoopContext.Provider value={() => 1}>
				{dotGrid("Limited dot")}
			</GifLoopContext.Provider>
		</div>
	),
	play: async ({ canvasElement }) => {
		const scroller =
			canvasElement.querySelector<HTMLElement>("[data-scroller]");

		if (!scroller) throw new Error("Missing scroller");

		await loaded(canvasElement);

		const loopMs = await sniffLoopDuration(bouncingDotGif);

		if (!loopMs) throw new Error("Missing loop duration");

		await new Promise((resolve) => setTimeout(resolve, loopMs + 300));
		await expect(mediaState(canvasElement)).toBe("playing");

		const revealedAt = performance.now();

		scroller.scrollTop = scroller.scrollHeight;

		await waitFor(() => expect(mediaState(canvasElement)).toBe("paused"), {
			timeout: loopMs + 3000,
		});

		await expect(performance.now() - revealedAt).toBeGreaterThanOrEqual(loopMs);
	},
};

const openClickToPlay = fn();

export const ChatGifClickToPlay: Story = {
	render: () => (
		<div class="w-80">
			<GifAutoplayContext.Provider value={() => false}>
				<MediaGrid
					items={[
						{
							src: bouncingDotGif,
							kind: "gif",
							width: 64,
							height: 64,
							alt: "Bouncing dot",
						},
					]}
					onOpen={openClickToPlay}
				/>
			</GifAutoplayContext.Provider>
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		openClickToPlay.mockClear();
		await loaded(canvasElement);
		await waitFor(() => expect(mediaState(canvasElement)).toBe("paused"));

		const toggle = canvas.getByRole("button", { name: "Play GIF" });
		const pill = toggle.getBoundingClientRect();

		const alt = [...canvasElement.querySelectorAll("span")].find(
			(span) => span.textContent === "ALT",
		);

		const altBox = alt?.getBoundingClientRect();

		await expect(
			!altBox || altBox.width === 0 || pill.right <= altBox.left,
		).toBe(true);

		await userEvent.click(toggle);
		await waitFor(() => expect(mediaState(canvasElement)).toBe("playing"));

		await waitFor(() => expect(mediaState(canvasElement)).toBe("paused"), {
			timeout: 3000,
		});

		await expect(
			canvas.getByRole("button", { name: "Play GIF" }),
		).toHaveAttribute("aria-pressed", "false");

		const tile = canvas.getByRole("button", { name: "Open GIF: Bouncing dot" });

		await userEvent.hover(tile);
		await expect(mediaState(canvasElement)).toBe("paused");
		await userEvent.unhover(tile);

		tile.click();
		await expect(openClickToPlay).toHaveBeenCalledWith(0);
	},
};

const avatarImage = (root: HTMLElement) => {
	const image = root.querySelector<HTMLElement>("[data-avatar-image]");

	if (!image) throw new Error("Missing avatar image");

	return image;
};

const expectAvatarState = (root: HTMLElement, state: string) => {
	return waitFor(() => expect(mediaState(avatarImage(root))).toBe(state), {
		timeout: 3000,
	});
};

const hoverCycle = async (root: HTMLElement, target: HTMLElement) => {
	await expectAvatarState(root, "paused");
	await userEvent.hover(target);
	await expectAvatarState(root, "playing");
	await userEvent.unhover(target);
	await expectAvatarState(root, "paused");
};

export const AvatarHover: Story = {
	render: () => <Avatar name="Lou Escher" size="xl" src={bouncingDotGif} />,
	play: async ({ canvasElement }) => {
		await loaded(canvasElement);

		const host = avatarImage(canvasElement);

		await hoverCycle(canvasElement, host);
		await withReducedMotion(() => hoverCycle(canvasElement, host));
		await hoverCycle(canvasElement, host);

		await withAppInactive(async () => {
			await userEvent.hover(host);
			await expectAvatarState(canvasElement, "paused");
			await userEvent.unhover(host);
		});
	},
};

const bouncingDotBlobUrl = (() => {
	const binary = atob(bouncingDotGif.slice(bouncingDotGif.indexOf(",") + 1));
	const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));

	return URL.createObjectURL(new Blob([bytes], { type: "image/gif" }));
})();

export const AvatarPlaysWithHost: Story = {
	render: () => (
		<div
			data-media-play-host=""
			data-row=""
			class="flex w-72 items-center gap-3 rounded-control bg-card p-3"
		>
			<Avatar name="Lou Escher" size="md" src={bouncingDotBlobUrl} />
			<span data-row-label="" class="text-sm">
				Hover anywhere on this row
			</span>
		</div>
	),
	play: async ({ canvasElement }) => {
		await loaded(canvasElement);

		const row = canvasElement.querySelector<HTMLElement>("[data-row]");
		const label = canvasElement.querySelector<HTMLElement>("[data-row-label]");

		if (!row || !label) throw new Error("Missing row");

		await hoverCycle(canvasElement, row);
		await hoverCycle(canvasElement, label);
		await withReducedMotion(() => hoverCycle(canvasElement, row));
	},
};

const bouncingDotWebpBlobUrl = (() => {
	const binary = atob(bouncingDotWebp.slice(bouncingDotWebp.indexOf(",") + 1));
	const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));

	return URL.createObjectURL(new Blob([bytes], { type: "image/webp" }));
})();

export const BannerAndSpaceIconFollowAutoplay: Story = {
	render: () => (
		<GifAutoplayContext.Provider value={() => false}>
			<div class="flex w-72 flex-col gap-3">
				<div data-banner-host="">
					<Banner src={bouncingDotWebpBlobUrl} />
				</div>
				<div data-space-icon-host="">
					<SpaceIcon name="Animated Space" src={bouncingDotWebpBlobUrl} />
				</div>
			</div>
		</GifAutoplayContext.Provider>
	),
	play: async ({ canvasElement }) => {
		for (const host of ["[data-banner-host]", "[data-space-icon-host]"]) {
			const root = canvasElement.querySelector<HTMLElement>(host);

			if (!root) throw new Error(`Missing ${host}`);

			await waitFor(() => expect(mediaState(root)).toBe("paused"), {
				timeout: 3000,
			});
		}
	},
};

const expectMediaState = (root: HTMLElement, state: string) => {
	return waitFor(() => expect(mediaState(root)).toBe(state), {
		timeout: 3000,
	});
};

export const SpaceImagesPlayOnHover: Story = {
	render: () => (
		<div class="w-72">
			<SpaceCard
				name="Night Owls"
				iconSrc={bouncingDotWebpBlobUrl}
				bannerSrc={bouncingDotBlobUrl}
				memberCount={12}
			/>
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const name = canvas.getByText("Night Owls");

		const images = ["[data-banner]", "[data-space-icon]"].map((selector) => {
			return canvasElement.querySelector(selector) as HTMLElement;
		});

		for (const image of images) await expectMediaState(image, "paused");

		await userEvent.hover(name);

		for (const image of images) await expectMediaState(image, "playing");

		await userEvent.unhover(name);

		for (const image of images) await expectMediaState(image, "paused");
	},
};

export const RailIconPlaysOnHover: Story = {
	render: () => (
		<div class="h-60">
			<SpaceRail platform="desktop">
				<SpaceRailItem name="Night Owls" iconSrc={bouncingDotWebpBlobUrl} />
			</SpaceRail>
		</div>
	),
	play: async ({ canvasElement }) => {
		const button = within(canvasElement).getByRole("button", {
			name: "Night Owls",
		});

		await expectMediaState(button, "paused");
		await userEvent.hover(button);
		await expectMediaState(button, "playing");
		await userEvent.unhover(button);
		await expectMediaState(button, "paused");
	},
};

export const UserBannerAutoplays: Story = {
	render: () => (
		<div class="w-72">
			<Banner ratio="user" src={bouncingDotWebpBlobUrl} />
		</div>
	),
	play: async ({ canvasElement }) => {
		await loaded(canvasElement);
		await expectMediaState(canvasElement, "playing");
	},
};

export const AvatarFrameSize: Story = {
	render: () => (
		<div class="flex items-center gap-4">
			<Avatar name="Small" size="sm" src={bouncingDotGif} data-size="sm" />
			<Avatar name="Large" size="xl" src={bouncingDotGif} data-size="xl" />
		</div>
	),
	play: async ({ canvasElement }) => {
		await waitFor(
			() => expect(canvasElement.querySelectorAll("canvas").length).toBe(2),
			{ timeout: 3000 },
		);

		const ratio = Math.max(1, window.devicePixelRatio);

		for (const [size, edge] of [
			["sm", 24],
			["xl", 88],
		] as const) {
			const frame = canvasElement.querySelector<HTMLCanvasElement>(
				`[data-size="${size}"] canvas`,
			);

			if (!frame) throw new Error(`Missing ${size} frame`);

			const expected = Math.min(64, Math.round(edge * ratio));

			await expect(frame.width).toBe(expected);
			await expect(frame.height).toBe(expected);

			const box = frame.getBoundingClientRect();

			await expect(box.width).toBe(edge);
			await expect(box.height).toBe(edge);
		}
	},
};

const crcTable = Array.from({ length: 256 }, (_, index) => {
	let value = index;

	for (let bit = 0; bit < 8; bit++) {
		value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
	}

	return value >>> 0;
});

const crc32 = (bytes: Uint8Array) => {
	let value = 0xffffffff;

	for (const byte of bytes) {
		value = crcTable[(value ^ byte) & 0xff] ^ (value >>> 8);
	}

	return (value ^ 0xffffffff) >>> 0;
};

const uint32 = (value: number) => {
	return [
		(value >>> 24) & 0xff,
		(value >>> 16) & 0xff,
		(value >>> 8) & 0xff,
		value & 0xff,
	];
};

const pngChunk = (type: string, data: number[]) => {
	const body = new Uint8Array([
		...Array.from(type, (char) => char.charCodeAt(0)),
		...data,
	]);

	return new Uint8Array([
		...uint32(data.length),
		...body,
		...uint32(crc32(body)),
	]);
};

const asSingleFrameApng = async (png: Blob, width: number, height: number) => {
	const bytes = new Uint8Array(await png.arrayBuffer());
	const afterHeader = 33;
	const animationControl = pngChunk("acTL", [...uint32(1), ...uint32(0)]);

	const frameControl = pngChunk("fcTL", [
		...uint32(0),
		...uint32(width),
		...uint32(height),
		...uint32(0),
		...uint32(0),
		0,
		1,
		0,
		10,
		0,
		0,
	]);

	return new Blob(
		[
			bytes.subarray(0, afterHeader),
			animationControl,
			frameControl,
			bytes.subarray(afterHeader),
		],
		{ type: "image/png" },
	);
};

const unevenAvatarUrl = (() => {
	const width = 333;
	const height = 251;
	const canvas = document.createElement("canvas");

	canvas.width = width;
	canvas.height = height;

	const context = canvas.getContext("2d");

	if (context) {
		context.fillStyle = "#ff0000";
		context.fillRect(0, 0, width / 2, height);
		context.fillStyle = "#0000ff";
		context.fillRect(width / 2, 0, width / 2, height);
	}

	return new Promise<Blob>((resolve) =>
		canvas.toBlob((blob) => resolve(blob as Blob), "image/png"),
	)
		.then((png) => asSingleFrameApng(png, width, height))
		.then((apng) => URL.createObjectURL(apng));
})();

const [unevenAvatar, setUnevenAvatar] = createSignal<string>();

void unevenAvatarUrl.then(setUnevenAvatar);

export const AvatarFrameCentersUnevenImages: Story = {
	render: () => (
		<div data-media-play-host="" class="flex w-72 items-center gap-3 p-3">
			<Show when={unevenAvatar()}>
				{(src) => <Avatar name="Uneven" size="md" src={src()} />}
			</Show>
		</div>
	),
	play: async ({ canvasElement }) => {
		await waitFor(
			() => {
				const frame = canvasElement.querySelector("canvas");

				expect(frame).not.toBeNull();

				const drawn = frame as HTMLCanvasElement;

				expect(drawn.width).toBe(drawn.height);

				const context = drawn.getContext("2d") as CanvasRenderingContext2D;

				const row = context.getImageData(
					0,
					drawn.height / 2,
					drawn.width,
					1,
				).data;

				const middle = drawn.width / 2;

				expect(row[(middle - 2) * 4]).toBeGreaterThan(200);
				expect(row[(middle + 1) * 4 + 2]).toBeGreaterThan(200);
			},
			{ timeout: 8000 },
		);

		await expect(
			canvasElement.querySelector("canvas[data-animated-image='paused']"),
		).not.toBeNull();
	},
};

export const StaticAvatarsStayImages: Story = {
	render: () => (
		<div class="flex items-center gap-4">
			<Avatar name="Static" size="md" src={staticImage} />
			<Avatar name="Feather" seed="did:plc:feather" size="md" />
		</div>
	),
	play: async ({ canvasElement }) => {
		await waitFor(
			() => {
				const images = Array.from(canvasElement.querySelectorAll("img"));

				expect(images).toHaveLength(2);

				for (const image of images) {
					expect(image.complete && image.naturalWidth > 0).toBe(true);
				}
			},
			{ timeout: 3000 },
		);

		await expect(canvasElement.querySelector("canvas")).toBeNull();

		for (const image of canvasElement.querySelectorAll("img")) {
			await expect(image).not.toHaveAttribute("data-animated-image");
		}
	},
};

export const MemberRowHost: Story = {
	render: () => (
		<div class="w-72">
			<MemberRow name="Lou Escher" avatarSrc={bouncingDotBlobUrl} />
		</div>
	),
	play: async ({ canvasElement }) => {
		await loaded(canvasElement);

		const row = canvasElement.querySelector<HTMLElement>("[data-member-row]");
		const name = canvasElement.querySelector<HTMLElement>("[data-member-name]");

		if (!row || !name) throw new Error("Missing member row");

		await expect(row).toHaveAttribute("data-media-play-host");
		await hoverCycle(canvasElement, name);
	},
};

export const MemberRowStatusEmojiOnDemand: Story = {
	render: () => (
		<div class="w-72">
			<MemberRow
				name="Lou Escher"
				presence="online"
				status={
					<StatusText
						text="Out bouncing"
						customEmoji={{
							id: "at://did:plc:lou/blue.moji.collection.item/bounce",
							name: "bounce",
							src: bouncingDotBlobUrl,
						}}
					/>
				}
			/>
		</div>
	),
	play: async ({ canvasElement }) => {
		const status = await waitFor(() => {
			const line =
				canvasElement.querySelector<HTMLElement>("[data-status-line]");

			if (!line) throw new Error("Missing status line");

			return line;
		});

		const name = canvasElement.querySelector<HTMLElement>("[data-member-name]");

		if (!name) throw new Error("Missing member name");

		const expectStatus = (state: string) => {
			return waitFor(() => expect(mediaState(status)).toBe(state), {
				timeout: 3000,
			});
		};

		await expectStatus("paused");

		await expect(
			status.querySelector("img[data-emoji='custom']"),
		).toHaveAttribute("data-animated-image", "hidden");

		await userEvent.hover(name);
		await expectStatus("playing");
		await userEvent.unhover(name);
		await expectStatus("paused");
	},
};

export const MessageRowHost: Story = {
	render: () => (
		<div class="w-96">
			<MessageRow
				author={{ name: "Lou Escher", avatarSrc: bouncingDotBlobUrl }}
				timestamp={new Date()}
			>
				Hover the message to play the avatar.
			</MessageRow>
		</div>
	),
	play: async ({ canvasElement }) => {
		await loaded(canvasElement);

		const row = canvasElement.querySelector<HTMLElement>("[data-message]");

		const content = canvasElement.querySelector<HTMLElement>(
			"[data-message-content]",
		);

		if (!row || !content) throw new Error("Missing message row");

		await expect(row).toHaveAttribute("data-media-play-host");
		await hoverCycle(canvasElement, content);
	},
};

export const LightboxPlaysOnDemand: Story = {
	render: () => (
		<Lightbox
			open
			onOpenChange={() => {}}
			items={[
				{
					src: bouncingDotGif,
					kind: "gif",
					width: 64,
					height: 64,
					alt: "Bouncing dot",
				},
			]}
		/>
	),
	play: async () => {
		const dialog = await within(document.body).findByRole("dialog");

		await waitFor(
			() => {
				const image = dialog.querySelector("img");

				expect(image?.complete && image.naturalWidth > 0).toBe(true);
			},
			{ timeout: 3000 },
		);

		await withReducedMotion(async () => {
			await expect(mediaState(dialog)).toBe("playing");

			await withAppInactive(async () => {
				await waitFor(() => expect(mediaState(dialog)).toBe("paused"));
			});

			await waitFor(() => expect(mediaState(dialog)).toBe("playing"));
		});
	},
};

const [unmountSource, setUnmountSource] = createSignal<string>();

export const UnmountsBeforeLoad: Story = {
	render: () => (
		<span
			data-host=""
			class="relative block size-32 overflow-hidden rounded-surface bg-muted"
		>
			<Show when={unmountSource()}>
				{(src) => (
					<AnimatedImage
						src={src()}
						alt="Preview"
						class="absolute inset-0 size-full object-cover"
					/>
				)}
			</Show>
		</span>
	),
	play: async ({ canvasElement }) => {
		const errors: unknown[] = [];

		const record = (event: ErrorEvent) => {
			errors.push(event.error ?? event.message);
			event.preventDefault();
		};

		window.addEventListener("error", record);

		try {
			setUnmountSource(bouncingDotGif);
			await expect(canvasElement.querySelector("img")).not.toBeNull();
			setUnmountSource(undefined);
			await expect(canvasElement.querySelector("img")).toBeNull();
			setUnmountSource(staticImage);
			setUnmountSource(undefined);
			await new Promise((resolve) => setTimeout(resolve, 200));
			await expect(errors).toEqual([]);
		} finally {
			window.removeEventListener("error", record);
			setUnmountSource(undefined);
		}
	},
};

const [cachedSecond, setCachedSecond] = createSignal<string>();
const cachedLoads: string[] = [];

const cachedAlternate =
	"data:image/svg+xml;utf8," +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2dd4bf"/></svg>',
	);

export const ReportsCachedLoads: Story = {
	render: () => (
		<div class="flex gap-4">
			<AnimatedImage src={staticImage} alt="First" class="size-16" />
			<AnimatedImage src={cachedAlternate} alt="Alternate" class="size-16" />
			<Show when={cachedSecond()}>
				{(src) => (
					<AnimatedImage
						src={src()}
						alt="Second"
						class="size-16"
						onLoad={(event) => cachedLoads.push(event.currentTarget.alt)}
					/>
				)}
			</Show>
		</div>
	),
	play: async ({ canvasElement }) => {
		cachedLoads.length = 0;
		setCachedSecond(undefined);

		const canvas = within(canvasElement);

		await waitFor(() => {
			for (const name of ["First", "Alternate"]) {
				const image = canvas.getByRole("img", { name }) as HTMLImageElement;

				expect(image.complete && image.naturalWidth > 0).toBe(true);
			}
		});

		setCachedSecond(staticImage);
		await waitFor(() => expect(cachedLoads).toEqual(["Second"]));
		setCachedSecond(cachedAlternate);
		await waitFor(() => expect(cachedLoads).toEqual(["Second", "Second"]));
		await new Promise((resolve) => setTimeout(resolve, 200));
		await expect(cachedLoads).toEqual(["Second", "Second"]);
		setCachedSecond(undefined);
	},
};
