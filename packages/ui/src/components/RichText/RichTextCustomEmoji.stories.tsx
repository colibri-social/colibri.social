import { createSignal } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import {
	CUSTOM_EMOJI_FEATURE,
	RichTextProvider,
	type TextWithFacets,
} from "./context";
import { build, encoder, FACET, f, mark } from "./fixtures";
import { RichTextRenderer } from "./RichText";
import { resolvers } from "./story-setup";

const meta = {
	title: "Messaging/Rich text/Custom emoji",
	parameters: { viewport: { defaultViewport: "iphone" } },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const CUSTOM_EMOJI: Record<string, string> = {
	party_parrot: `data:image/svg+xml,${encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="#9c66ff"/></svg>',
	)}`,
};

const CustomFrame = (props: { value: TextWithFacets }) => {
	return (
		<RichTextProvider
			value={{
				...resolvers,
				customEmoji: (name) =>
					CUSTOM_EMOJI[name] ? { name, src: CUSTOM_EMOJI[name] } : undefined,
			}}
		>
			<div class="bg-background p-4 text-base leading-message text-foreground">
				<RichTextRenderer value={props.value} />
			</div>
		</RichTextProvider>
	);
};

export const CustomEmoji: Story = {
	render: () => (
		<>
			<CustomFrame
				value={build([
					"Ship it :party_parrot: but not :unknown: or ",
					mark(":party_parrot:", f.code),
					" 🐦",
				])}
			/>
			<CustomFrame
				value={{ text: ":party_parrot::party_parrot:", facets: [] }}
			/>
		</>
	),
	play: async ({ canvasElement }) => {
		const [inline, jumbo] = Array.from(
			canvasElement.querySelectorAll("[data-rich-text]"),
		);

		const images = inline.querySelectorAll("img[data-custom-emoji]");

		await expect(images.length).toBe(1);
		await expect(images[0]).toHaveAttribute("alt", ":party_parrot:");
		await expect(inline.textContent).toContain(":unknown:");

		await expect(inline.querySelector("code")?.textContent).toBe(
			":party_parrot:",
		);

		await expect(inline.querySelectorAll("[data-emoji-button]").length).toBe(1);
		await expect(inline).not.toHaveAttribute("data-jumbo");
		await expect(jumbo).toHaveAttribute("data-jumbo");

		await expect(jumbo.querySelectorAll("img[data-custom-emoji]").length).toBe(
			2,
		);

		await expect(images[0]).not.toHaveAttribute("title");

		const trigger = images[0].closest<HTMLElement>(
			"[data-custom-emoji-tooltip]",
		);

		await expect(trigger).not.toBeNull();

		if (!trigger) return;

		await userEvent.hover(trigger);

		const tip = await screen.findByRole("tooltip", {}, { timeout: 2000 });

		await expect(tip).toHaveTextContent(":party_parrot:");
		await userEvent.unhover(trigger);

		await waitFor(() =>
			expect(screen.queryByRole("tooltip")).not.toBeInTheDocument(),
		);
	},
};

const OWL_URI = "at://did:plc:owls/blue.moji.collection.item/owl";

const openedEmoji = fn();

const ForeignFrame = (props: { value: TextWithFacets }) => {
	return (
		<RichTextProvider
			value={{
				...resolvers,
				customEmojiFeature: (feature) =>
					feature.$type === CUSTOM_EMOJI_FEATURE && feature.uri === OWL_URI
						? {
								id: OWL_URI,
								name: "owl",
								src: CUSTOM_EMOJI.party_parrot as string,
								alt: "An owl",
							}
						: undefined,
			}}
		>
			<div class="bg-background p-4 text-base leading-message text-foreground">
				<RichTextRenderer value={props.value} />
			</div>
		</RichTextProvider>
	);
};

const foreignFacet = (text: string, token: string, uri = OWL_URI) => {
	const byteStart = encoder.encode(text.slice(0, text.indexOf(token))).length;

	return {
		$type: FACET,
		index: { byteStart, byteEnd: byteStart + encoder.encode(token).length },
		features: [{ $type: CUSTOM_EMOJI_FEATURE, uri }],
	} as unknown as NonNullable<TextWithFacets["facets"]>[number];
};

export const CustomEmojiPendingJumbo: Story = {
	render: () => {
		const [ready, setReady] = createSignal(false);

		return (
			<RichTextProvider
				value={{
					...resolvers,
					customEmojiFeature: (feature) =>
						feature.$type === CUSTOM_EMOJI_FEATURE && feature.uri === OWL_URI
							? ready()
								? {
										id: OWL_URI,
										name: "owl",
										src: CUSTOM_EMOJI.party_parrot as string,
									}
								: { id: OWL_URI, name: "", src: "", pending: true }
							: undefined,
				}}
			>
				<div class="bg-background p-4 text-base leading-message text-foreground">
					<RichTextRenderer
						value={{
							text: ":owl:",
							facets: [foreignFacet(":owl:", ":owl:")],
						}}
					/>
				</div>
				<button type="button" onClick={() => setReady(true)}>
					Resolve
				</button>
			</RichTextProvider>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(canvasElement.querySelector("[data-jumbo]")).not.toBeNull();

		const skeleton = canvasElement.querySelector<HTMLElement>(
			"[data-custom-emoji-pending]",
		);

		const pending = skeleton?.getBoundingClientRect();

		await userEvent.click(canvas.getByRole("button", { name: "Resolve" }));

		await waitFor(() =>
			expect(
				canvasElement.querySelector("img[data-custom-emoji='owl']"),
			).not.toBeNull(),
		);

		const image = canvasElement
			.querySelector("img[data-custom-emoji='owl']")
			?.getBoundingClientRect();

		await expect(Math.round(pending?.width ?? 0)).toBeGreaterThan(22);

		await expect(Math.round(pending?.width ?? 0)).toBe(
			Math.round(image?.width ?? -1),
		);

		await expect(Math.round(pending?.height ?? 0)).toBe(
			Math.round(image?.height ?? -1),
		);
	},
};

export const CustomEmojiPending: Story = {
	render: () => {
		const [ready, setReady] = createSignal(false);

		return (
			<RichTextProvider
				value={{
					...resolvers,
					customEmojiFeature: (feature) =>
						feature.$type === CUSTOM_EMOJI_FEATURE && feature.uri === OWL_URI
							? ready()
								? {
										id: OWL_URI,
										name: "owl",
										src: CUSTOM_EMOJI.party_parrot as string,
									}
								: { id: OWL_URI, name: "", src: "", pending: true }
							: undefined,
				}}
			>
				<div class="bg-background p-4 text-base leading-message text-foreground">
					<RichTextRenderer
						value={{
							text: "hoot :owl: hoot",
							facets: [foreignFacet("hoot :owl: hoot", ":owl:")],
						}}
					/>
				</div>
				<button type="button" onClick={() => setReady(true)}>
					Resolve
				</button>
			</RichTextProvider>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const skeleton = canvasElement.querySelector<HTMLElement>(
			"[data-custom-emoji-pending]",
		);

		await expect(skeleton).toHaveAttribute("aria-label", ":owl:");
		await expect(skeleton).toHaveAttribute("data-skeleton");

		const box = skeleton?.getBoundingClientRect();

		await expect(Math.round(box?.width ?? 0)).toBe(22);
		await expect(Math.round(box?.height ?? 0)).toBe(22);
		await expect(canvasElement.textContent).not.toContain(":owl:");
		await userEvent.click(canvas.getByRole("button", { name: "Resolve" }));

		await waitFor(() =>
			expect(
				canvasElement.querySelector("img[data-custom-emoji='owl']"),
			).not.toBeNull(),
		);

		await expect(
			canvasElement.querySelector("[data-custom-emoji-pending]"),
		).toBeNull();

		await waitFor(() =>
			expect(
				canvasElement.querySelector("img[data-custom-emoji='owl']"),
			).not.toHaveAttribute("data-skeleton"),
		);
	},
};

export const CustomEmojiTap: Story = {
	render: () => (
		<RichTextProvider
			value={{
				...resolvers,
				customEmoji: (name) =>
					CUSTOM_EMOJI[name]
						? { id: `emoji:${name}`, name, src: CUSTOM_EMOJI[name] }
						: undefined,
				onCustomEmojiOpen: openedEmoji,
			}}
		>
			<div class="bg-background p-4 text-base leading-message text-foreground">
				<RichTextRenderer value={build(["Party :party_parrot: time"])} />
			</div>
		</RichTextProvider>
	),
	play: async ({ canvasElement }) => {
		openedEmoji.mockClear();

		const button = canvasElement.querySelector<HTMLElement>(
			"[data-custom-emoji-button]",
		);

		await expect(button).toHaveAttribute("aria-label", ":party_parrot:");
		await userEvent.click(button as HTMLElement);

		await expect(openedEmoji).toHaveBeenCalledWith(
			expect.objectContaining({
				id: "emoji:party_parrot",
				name: "party_parrot",
			}),
			button,
		);

		button?.focus();
		await userEvent.keyboard("{Enter}");
		await expect(openedEmoji).toHaveBeenCalledTimes(2);
	},
};

export const CustomEmojiFacet: Story = {
	render: () => (
		<>
			<ForeignFrame
				value={{
					text: "Grüße 🦉 from the owls",
					facets: [foreignFacet("Grüße 🦉 from the owls", "🦉")],
				}}
			/>
			<ForeignFrame
				value={{
					text: ":owl:",
					facets: [foreignFacet(":owl:", ":owl:")],
				}}
			/>
			<ForeignFrame
				value={{
					text: "lost :unicorn: here",
					facets: [
						foreignFacet(
							"lost :unicorn: here",
							":unicorn:",
							"at://did:plc:owls/blue.moji.collection.item/unicorn",
						),
					],
				}}
			/>
		</>
	),
	play: async ({ canvasElement }) => {
		const [inline, jumbo, unresolved] = Array.from(
			canvasElement.querySelectorAll("[data-rich-text]"),
		);

		const image = inline.querySelector("img[data-custom-emoji]");

		await expect(image).toHaveAttribute("data-custom-emoji", "owl");
		await expect(image).toHaveAttribute("alt", "An owl");
		await expect(inline.textContent).not.toContain("🦉");
		await expect(inline).not.toHaveAttribute("data-jumbo");
		await expect(jumbo).toHaveAttribute("data-jumbo");
		await expect(unresolved.querySelector("img[data-custom-emoji]")).toBeNull();
		await expect(unresolved.textContent).toContain(":unicorn:");
	},
};
