import type { ColibriRichTextFacet } from "@colibri-social/lib";
import { createSignal } from "solid-js";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { RichTextProvider, type TextWithFacets } from "./context";
import { build, encoder, FACET, f, feature, mark } from "./fixtures";
import { RichTextRenderer } from "./RichText";
import {
	Frame,
	onChannelOpen,
	onLinkOpen,
	onLockedChannel,
	resolvers,
} from "./story-setup";

const meta = {
	title: "Messaging/Rich text",
	parameters: { viewport: { defaultViewport: "iphone" } },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const MARKS = build([
	mark("Bold", f.bold),
	", ",
	mark("italic", f.italic),
	", ",
	mark("underline", f.underline),
	", ",
	mark("struck", f.strike),
	", ",
	mark("inline code", f.code),
	" and ",
	mark("bold italic link", f.bold, f.italic, f.link("https://colibri.social")),
	".\nSecond line with 🐦 and a keycap 1️⃣.",
]);

export const Marks: Story = {
	render: () => <Frame value={MARKS} />,
	play: async ({ canvasElement }) => {
		const root = canvasElement.querySelector("[data-rich-text]");

		await expect(root?.querySelector("strong")).toHaveTextContent("Bold");
		await expect(root?.querySelector("em")).toHaveTextContent("italic");
		await expect(root?.querySelector("u")).toHaveTextContent("underline");
		await expect(root?.querySelector("s")).toHaveTextContent("struck");
		await expect(root?.querySelector("code")).toHaveTextContent("inline code");

		const nested = root?.querySelector("a[data-facet-type='link'] em strong");

		await expect(nested).toHaveTextContent("bold italic link");
		await expect(root?.querySelectorAll("img").length).toBe(0);
		await expect(root?.textContent).toContain("Second line with 🐦");
	},
};

const CHIPS = build([
	"Hey ",
	mark("@Lou", f.mention("did:plc:lou")),
	" and ",
	mark("@Ghost", f.mention("did:plc:ghost")),
	", ",
	mark("@remote", f.bridged("chat")),
	" ping ",
	mark("@Mods", f.role("mods")),
	", ",
	mark("@Plain", f.role("plain")),
	", ",
	mark("@Gone", f.role("gone")),
	".\nSee ",
	mark("#general", f.channel("general")),
	", ",
	mark("#rules", f.channel("rules")),
	", ",
	mark("#showcase", f.channel("foreign")),
	", ",
	mark("#secret", f.channel("secret")),
	" and ",
	mark("#pending", f.channel("pending")),
	".\nStarts ",
	mark("t", f.time("2026-10-07T09:00:00.000Z", "relative")),
	", on ",
	mark("d", f.time("2026-10-07T09:00:00.000Z", "date-long")),
	", broken ",
	mark("[bad time]", f.time("not a date")),
	".",
]);

export const MentionsAndChips: Story = {
	render: () => <Frame value={CHIPS} />,
	play: async ({ canvasElement }) => {
		onChannelOpen.mockClear();
		onLockedChannel.mockClear();

		const canvas = within(canvasElement);
		const lou = canvasElement.querySelector("[data-did='did:plc:lou']");

		await expect(lou).toHaveAttribute("data-mention-kind", "user");

		await expect(
			canvasElement.querySelector("[data-did='did:plc:ghost']"),
		).toHaveAttribute("data-mention-kind", "unknown");

		await expect(
			canvasElement.querySelector("[data-facet-type='bridgedMention']"),
		).toHaveAttribute("title", "On Chat");

		await expect(
			canvasElement.querySelector("[data-role='gone']"),
		).toHaveTextContent("@Unknown role");

		await expect(
			canvasElement.querySelector("[data-role='plain']"),
		).toHaveTextContent("@Plain");

		await userEvent.click(
			canvas.getByRole("button", { name: "Open Lou's profile" }),
		);

		await waitFor(() =>
			expect(screen.getByRole("dialog")).toHaveTextContent("Lou"),
		);

		await userEvent.keyboard("{Escape}");

		const rules = canvasElement.querySelector("[data-channel='rules']");

		await expect(rules).toHaveTextContent("Info#rules");
		await userEvent.click(rules as HTMLElement);

		await expect(onChannelOpen).toHaveBeenCalledWith(
			"rules",
			expect.anything(),
		);

		const foreign = canvasElement.querySelector(
			"[data-channel='foreign']",
		) as HTMLElement;

		await expect(foreign).not.toHaveAttribute("title");
		await userEvent.hover(foreign);

		await waitFor(
			() =>
				expect(screen.getByRole("tooltip")).toHaveTextContent(
					"Hummingbird Club",
				),
			{ timeout: 2000 },
		);

		await userEvent.unhover(foreign);

		await waitFor(() =>
			expect(screen.queryByRole("tooltip")).not.toBeInTheDocument(),
		);

		const locked = canvas.getByRole("button", { name: "No access" });

		locked.focus();
		await userEvent.keyboard("{Enter}");
		await expect(onLockedChannel).toHaveBeenCalledWith("secret");

		await expect(
			canvasElement.querySelector("[data-channel='pending']"),
		).toHaveAttribute("data-loading");

		const times = canvasElement.querySelectorAll("time");

		await expect(times.length).toBe(2);

		await expect(times[0]).toHaveAttribute(
			"datetime",
			"2026-10-07T09:00:00.000Z",
		);

		await expect(canvasElement.textContent).toContain("broken [bad time]");
	},
};

const MARKED_TIME = f.time("2026-10-07T09:00:00.000Z", "date-long");

const MARKED_CHIPS = build([
	mark("This maintenance will start ", f.strike),
	mark("t", f.strike, MARKED_TIME),
	mark("!", f.strike),
	"\n",
	mark("@Lou", f.strike, f.mention("did:plc:lou")),
	mark(" ", f.strike),
	mark("@Mods", f.strike, f.role("mods")),
	mark(" ", f.strike),
	mark("#general", f.strike, f.channel("general")),
	mark(" ", f.strike),
	mark("#secret", f.strike, f.channel("secret")),
	"\n",
	mark("t", f.bold, f.italic, MARKED_TIME),
	" and ",
	mark("#secret", f.underline, f.channel("secret")),
	"\nHidden: ",
	mark("t", f.spoiler, f.strike, MARKED_TIME),
]);

export const MarkedChips: Story = {
	render: () => <Frame value={MARKED_CHIPS} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		for (const chip of [
			"time",
			"[data-did='did:plc:lou']",
			"[data-role='mods']",
			"[data-channel='general']",
			"[data-channel='secret']",
		]) {
			await expect(canvasElement.querySelector(`s ${chip}`)).not.toBeNull();
		}

		const lineOf = (selector: string) => {
			const element = canvasElement.querySelector(selector);

			return element && getComputedStyle(element).textDecorationLine;
		};

		await expect(lineOf("s button[data-locked]")).toBe("line-through");
		await expect(lineOf("u button[data-locked]")).toBe("underline");
		await expect(canvasElement.querySelector("em strong time")).not.toBeNull();

		const spoiler = canvas.getByRole("button", {
			name: "Spoiler, press to reveal",
		});

		await expect(spoiler.querySelector("s time")).not.toBeNull();
		await userEvent.click(spoiler);

		await expect(
			canvasElement.querySelector("[data-revealed='true'] s time"),
		).not.toBeNull();
	},
};

const SPOILER = build([
	"The ending: ",
	mark("the bird ", f.spoiler),
	mark("was a hummingbird", f.spoiler, f.link("https://colibri.social")),
	" all along.",
]);

export const SpoilerReveal: Story = {
	render: () => <Frame value={SPOILER} />,
	play: async ({ canvasElement }) => {
		onLinkOpen.mockClear();

		const canvas = within(canvasElement);

		const spoilers = canvas.getAllByRole("button", {
			name: "Spoiler, press to reveal",
		});

		await expect(spoilers.length).toBe(2);
		await expect(canvas.queryByRole("link")).toBeNull();
		await userEvent.click(spoilers[1]);
		await expect(onLinkOpen).not.toHaveBeenCalled();
		await userEvent.tab();
		await expect(document.activeElement).toBe(spoilers[0]);
		await userEvent.keyboard("{Enter}");

		await expect(
			canvasElement.querySelectorAll("[data-revealed='true']").length,
		).toBe(2);

		await expect(
			canvas.getByRole("link", { name: "was a hummingbird" }),
		).toBeInTheDocument();
	},
};

const SPOILER_MENTION = build([
	"Guess who: ",
	{
		block: [f.spoiler],
		parts: ["it was ", mark("@Lou", f.mention("did:plc:lou")), " all along"],
	},
	".",
]);

export const SpoilerOverMention: Story = {
	render: () => <Frame value={SPOILER_MENTION} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const hidden = "[data-revealed='false']";

		const spoilers = canvas.getAllByRole("button", {
			name: "Spoiler, press to reveal",
		});

		await expect(spoilers.length).toBe(3);

		await expect(
			canvasElement.querySelector(`${hidden} [data-did='did:plc:lou']`),
		).not.toBeNull();

		await expect(
			canvas.queryByRole("button", { name: "Open Lou's profile" }),
		).toBeNull();

		await userEvent.click(spoilers[2]);

		await expect(canvasElement.querySelectorAll(hidden).length).toBe(0);

		await expect(
			canvasElement.querySelectorAll("[data-revealed='true']").length,
		).toBe(3);

		await expect(
			canvas.getByRole("button", { name: "Open Lou's profile" }),
		).toBeInTheDocument();
	},
};

const encodedLength = (value: string) => {
	return encoder.encode(value).length;
};

const MALFORMED: TextWithFacets = {
	text: "Grüße 🐦 overlap end",
	facets: [
		{
			$type: FACET,
			index: { byteStart: 3, byteEnd: 9 },
			features: [f.bold],
		},
		{
			$type: FACET,
			index: { byteStart: encodedLength("Grüße "), byteEnd: 300 },
			features: [f.italic],
		},
		{
			$type: FACET,
			index: { byteStart: 12, byteEnd: 4 },
			features: [f.underline],
		},
		{
			$type: FACET,
			index: { byteStart: 0, byteEnd: 5 },
			features: [feature("sparkle")],
		},
	] as ColibriRichTextFacet[],
};

export const MalformedFacets: Story = {
	render: () => <Frame value={MALFORMED} />,
	play: async ({ canvasElement }) => {
		const root = canvasElement.querySelector("[data-rich-text]");

		await expect(root?.textContent).toBe("Grüße 🐦 overlap end");
		await expect(root?.textContent).not.toContain("�");
		await expect(root?.textContent).not.toContain("UNKNOWN");

		const italic = Array.from(root?.querySelectorAll("em") ?? [])
			.map((element) => element.textContent)
			.join("");

		await expect(italic).toBe("🐦 overlap end");

		const bold = Array.from(root?.querySelectorAll("strong") ?? [])
			.map((element) => element.textContent)
			.join("");

		await expect(bold).toBe("ße 🐦");
	},
};

export const LiveUpdate: Story = {
	render: () => {
		const [value, setValue] = createSignal<TextWithFacets>({
			text: "Original message",
			facets: [],
		});

		return (
			<div>
				<button
					type="button"
					onClick={() => setValue(build(["Edited ", mark("message", f.bold)]))}
				>
					Edit
				</button>
				<RichTextProvider value={resolvers}>
					<RichTextRenderer value={value()} />
				</RichTextProvider>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(canvas.getByRole("button", { name: "Edit" }));

		const root = canvasElement.querySelector("[data-rich-text]");

		await expect(root).toHaveTextContent("Edited message");
		await expect(root?.querySelector("strong")).toHaveTextContent("message");
	},
};
