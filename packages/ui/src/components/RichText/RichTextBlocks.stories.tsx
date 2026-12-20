import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { build, f, mark } from "./fixtures";
import { Frame } from "./story-setup";

const meta = {
	title: "Messaging/Rich text/Blocks",
	parameters: { viewport: { defaultViewport: "iphone" } },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const BLOCKS = build([
	{ block: [f.heading(1)], parts: ["Release notes"] },
	"\n",
	{
		block: [f.quote],
		parts: [
			{ block: [f.heading(2)], parts: ["Quoted heading"] },
			"\n",
			{ block: [f.list()], parts: ["first point"] },
			"\n",
			{ block: [f.list()], parts: [mark("second", f.bold), " point"] },
		],
	},
	"\nAfter the quote\n",
	{ block: [f.list(true)], parts: ["one"] },
	"\n",
	{ block: [f.list(true, 1)], parts: ["nested"] },
	"\n",
	{ block: [f.list(true)], parts: ["two"] },
	"\n",
	{ block: [f.heading(3)], parts: ["Small heading"] },
	"\n",
	{ block: [f.subtext], parts: ["Subtext under it"] },
]);

export const Blocks: Story = {
	render: () => <Frame value={BLOCKS} />,
	play: async ({ canvasElement }) => {
		const quote = canvasElement.querySelector("blockquote");

		await expect(quote?.querySelector("h2")).toHaveTextContent(
			"Quoted heading",
		);

		const items = quote?.querySelectorAll("ul > li") ?? [];

		await expect(items.length).toBe(2);
		await expect(items[1]?.querySelector("strong")).toHaveTextContent("second");

		await expect(canvasElement.querySelector("h1")).toHaveTextContent(
			"Release notes",
		);

		const ordered = canvasElement.querySelector("ol");

		await expect(ordered?.querySelector("li ol li")).toHaveTextContent(
			"nested",
		);

		const subtext = canvasElement.querySelector<HTMLElement>(
			"[data-facet-type='subtext']",
		);

		await expect(subtext).toHaveTextContent("Subtext under it");

		const style = subtext ? getComputedStyle(subtext) : undefined;

		await expect(style?.fontSize).toBe("14px");
		await expect(style?.lineHeight).toBe("24px");

		await expect(
			canvasElement.querySelectorAll("[data-blank-line]").length,
		).toBe(0);
	},
};

const BLANK_LINES = build([
	{ block: [f.heading(2)], parts: ["Test"] },
	"\n",
	{ block: [f.list()], parts: ["List item 1"] },
	"\n",
	{ block: [f.list()], parts: ["List item 2"] },
	"\n\n",
	{ block: [f.heading(2)], parts: ["Test 2"] },
	"\n",
	{ block: [f.list()], parts: ["Test more"] },
	"\nA paragraph\n\n",
	{ block: [f.heading(3)], parts: ["After a paragraph"] },
	"\nOne\n\n\n\nTwo\n\n\n",
	{ block: [f.list()], parts: ["After three blank lines"] },
]);

export const BlankLines: Story = {
	render: () => <Frame value={BLANK_LINES} />,
	play: async ({ canvasElement }) => {
		const root = canvasElement.querySelector("[data-rich-text]");
		const blanks = root?.querySelectorAll("[data-blank-line]") ?? [];

		await expect(blanks.length).toBe(4);
		await expect(blanks[0]?.previousElementSibling?.tagName).toBe("UL");
		await expect(blanks[0]?.nextElementSibling).toHaveTextContent("Test 2");
		await expect(blanks[1]?.nextElementSibling?.tagName).toBe("H3");
		await expect(blanks[3]?.nextElementSibling?.tagName).toBe("UL");
		await expect(root?.textContent).toContain("One\n\n\n\nTwo");

		for (const blank of blanks) {
			await expect(blank.getBoundingClientRect().height).toBeGreaterThan(0);
		}
	},
};

const QUOTE_BLANK_LINES = build([
	{ block: [f.quote], parts: ["Quoted feedback"] },
	"\n\nA reply\n\n",
	{ block: [f.quote], parts: ["More feedback"] },
	"\n\nAnother reply",
]);

const QUOTE_SINGLE_LINES = build([
	{ block: [f.quote], parts: ["Quoted feedback"] },
	"\nA reply\n",
	{ block: [f.quote], parts: ["More feedback"] },
	"\nAnother reply",
]);

const quoteGaps = (canvasElement: HTMLElement) => {
	const [first, second] = [...canvasElement.querySelectorAll("blockquote")];
	const range = document.createRange();

	const reply = [...canvasElement.querySelectorAll("[data-rich-text]")]
		.flatMap((root) => [...root.childNodes])
		.find((node) => node.textContent?.includes("A reply"));

	if (!first || !second || !reply) return undefined;

	range.selectNodeContents(reply);

	const text = range.getBoundingClientRect();

	return {
		afterQuote: text.top - first.getBoundingClientRect().bottom,
		beforeQuote: second.getBoundingClientRect().top - text.bottom,
	};
};

export const QuoteBlankLines: Story = {
	render: () => <Frame value={QUOTE_BLANK_LINES} />,
	play: async ({ canvasElement }) => {
		const blanks = canvasElement.querySelectorAll("[data-blank-line]");

		await expect(blanks.length).toBe(3);

		const gaps = quoteGaps(canvasElement);

		await expect(gaps?.afterQuote).toBeGreaterThanOrEqual(24);
		await expect(gaps?.beforeQuote).toBeGreaterThanOrEqual(24);
	},
};

export const QuoteSingleLines: Story = {
	render: () => <Frame value={QUOTE_SINGLE_LINES} />,
	play: async ({ canvasElement }) => {
		await expect(
			canvasElement.querySelectorAll("[data-blank-line]").length,
		).toBe(0);

		const gaps = quoteGaps(canvasElement);

		await expect(gaps?.afterQuote).toBeLessThan(24);
		await expect(gaps?.beforeQuote).toBeLessThan(24);
	},
};

const CODE = build([
	"Try this:\n",
	{
		block: [f.codeblock("ts")],
		parts: ["const nest = () => {\n  return 1 < 2;\n};"],
	},
]);

export const CodeBlockCopy: Story = {
	render: () => <Frame value={CODE} />,
	play: async ({ canvasElement }) => {
		const writeText = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);

		const canvas = within(canvasElement);

		const block = canvasElement.querySelector(
			"[data-facet-type='codeblock']",
		) as HTMLElement;

		await expect(getComputedStyle(block).position).toBe("relative");

		await waitFor(() =>
			expect(block.querySelector("code span")).toHaveTextContent("const"),
		);

		await expect(block.querySelector("code")?.textContent).toContain("1 < 2");
		await userEvent.click(canvas.getByRole("button", { name: "Copy code" }));

		await expect(writeText).toHaveBeenCalledWith(
			"const nest = () => {\n  return 1 < 2;\n};",
		);

		await expect(
			canvas.getByRole("button", { name: "Copied" }),
		).toBeInTheDocument();

		writeText.mockRestore();
	},
};
