import { expect, userEvent, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { build, f, mark } from "./fixtures";
import { Frame, onLinkOpen, onNavigate } from "./story-setup";

const meta = {
	title: "Messaging/Rich text/Link pills",
	parameters: { viewport: { defaultViewport: "iphone" } },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const pill = (label: string, uri: string) => {
	return [`${label}: `, mark(uri, f.link(uri)), "\n"];
};

const LINK_PILLS = build([
	...pill("Channel", "https://colibri.social/c/general"),
	...pill("Channel in a category", "https://colibri.social/c/rules"),
	...pill("Thread", "https://colibri.social/c/general/t/spring-tuning"),
	...pill("Message", "https://colibri.social/c/general/m/3kmsg"),
	...pill(
		"Message in a thread",
		"https://colibri.social/c/general/t/spring-tuning/m/3kreply",
	),
	...pill(
		"Other Space channel",
		"https://colibri.social/s/did:plc:club/c/showcase",
	),
	...pill(
		"Other Space message",
		"https://colibri.social/s/did:plc:club/c/showcase/m/3kmsg",
	),
	...pill(
		"Other Space without icon",
		"https://colibri.social/s/did:plc:garden/c/general/m/3kmsg",
	),
	...pill(
		"Other Space thread message",
		"https://colibri.social/s/did:plc:club/c/showcase/t/spring-tuning/m/3kreply",
	),
	...pill(
		"Channel you can't read",
		"https://colibri.social/s/did:plc:club/c/staff/m/3kmsg",
	),
	...pill(
		"Space you haven't joined",
		"https://colibri.social/s/did:plc:stranger/c/general/m/3kmsg",
	),
	...pill("Loading", "https://colibri.social/s/did:plc:club/c/pending/m/3kmsg"),
	...pill("Emoji pack", "https://colibri.social/emoji/owls"),
	"Inline: check ",
	mark(
		"this",
		f.link("https://colibri.social/s/did:plc:club/c/showcase/m/3kmsg"),
	),
	" before replying in ",
	mark("general", f.link("https://colibri.social/c/general")),
	".",
]);

export const LinkPills: Story = {
	render: () => <Frame value={LINK_PILLS} platform="desktop" />,
	play: async ({ canvasElement }) => {
		const foreign = Array.from(
			canvasElement.querySelectorAll<HTMLElement>("[data-space]"),
		);

		await expect(foreign.length).toBeGreaterThan(0);

		const canvas = within(canvasElement);

		await expect(
			canvas.getAllByRole("link", { name: "#showcase Message" }),
		).toHaveLength(2);

		const offCenter: string[] = [];

		for (const chip of canvasElement.querySelectorAll<HTMLElement>(
			"[data-chip]",
		)) {
			const rects = chip.getClientRects();
			const box = rects[0];

			if (!box || rects.length > 1) continue;

			for (const icon of chip.querySelectorAll<Element>(
				"[aria-hidden='true'], img",
			)) {
				const rect = icon.getBoundingClientRect();
				const top = rect.top - box.top;
				const bottom = box.bottom - rect.bottom;

				if (Math.abs(top - bottom) > 0.5 || top < 2) {
					offCenter.push(
						`${chip.dataset.facetType} ${icon.tagName} ${top} ${bottom}`,
					);
				}
			}
		}

		await expect(offCenter).toEqual([]);

		const locked = canvasElement.querySelectorAll("[data-locked]");

		await expect(locked).toHaveLength(2);

		for (const chip of locked) {
			await expect(chip).toHaveTextContent("No access");
		}
	},
};

const PACK_LINKS = build([
	"Grab ",
	mark(
		"https://colibri.social/emoji/owls",
		f.link("https://colibri.social/emoji/owls"),
	),
	", ",
	mark(
		"https://colibri.social/emoji/plain",
		f.link("https://colibri.social/emoji/plain"),
	),
	" and ",
	mark(
		"https://colibri.social/emoji/loading",
		f.link("https://colibri.social/emoji/loading"),
	),
	".",
]);

export const PackLinks: Story = {
	render: () => <Frame value={PACK_LINKS} platform="desktop" />,
	play: async ({ canvasElement }) => {
		onNavigate.mockClear();

		const chips = Array.from(
			canvasElement.querySelectorAll<HTMLElement>("[data-facet-type='pack']"),
		);

		await expect(chips).toHaveLength(3);

		const [owls, plain, loading] = chips;

		await expect(owls).toHaveTextContent("Night owls");
		await expect(owls.querySelector("[data-pack-cover]")).toBeNull();
		await expect(owls.querySelector("svg")).not.toBeNull();
		await expect(owls).not.toHaveAttribute("data-loading");
		await expect(plain).toHaveTextContent("Plain pack");
		await expect(plain.querySelector("[data-pack-cover]")).toBeNull();
		await expect(plain.querySelector("svg")).not.toBeNull();
		await expect(loading).toHaveTextContent("Emoji pack");
		await expect(loading).toHaveAttribute("data-loading");
		await userEvent.click(owls);

		await expect(onNavigate).toHaveBeenCalledWith(
			"/app/emoji/did:plc:lou/owls",
			expect.anything(),
		);
	},
};

const AT_URI = "at://did:plc:abc/app.bsky.feed.post/3kpost";

const AT_URI_LINKS = build([
	"Record ",
	mark(AT_URI, f.link(AT_URI)),
	"\n",
	mark("the post", f.link(AT_URI)),
]);

export const AtUriLinks: Story = {
	render: () => <Frame value={AT_URI_LINKS} />,
	play: async ({ canvasElement }) => {
		onLinkOpen.mockClear();

		const canvas = within(canvasElement);
		const bare = canvas.getByRole("link", { name: AT_URI });

		await expect(bare).toHaveAttribute("href", `https://pdsls.dev/${AT_URI}`);
		await expect(bare).toHaveAttribute("target", "_blank");

		await expect(
			canvas.getByRole("link", { name: "the post" }),
		).toHaveAttribute("href", `https://pdsls.dev/${AT_URI}`);

		await expect(
			canvasElement.querySelector("[data-facet-type='unsafe-link']"),
		).toBeNull();

		await userEvent.click(bare);

		await expect(onLinkOpen).toHaveBeenCalledWith(
			`https://pdsls.dev/${AT_URI}`,
			expect.anything(),
		);
	},
};
