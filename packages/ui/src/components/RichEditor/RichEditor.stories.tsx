import type { ColibriRichTextFacet } from "@colibri-social/lib";
import { createSignal, type JSX } from "solid-js";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { setAppActive } from "../../utils/playback";
import {
	setNativeTouchKeyboardRestart,
	setTouchKeyboardVisible,
} from "../../utils/touch-keyboard";
import { storyImages } from "../Banner/story-images";
import { buildClipboardHtml } from "./clipboard-facets";
import { RichEditorProvider } from "./context";
import {
	RichEditor,
	type RichEditorHandle,
	type RichEditorPlatform,
} from "./RichEditor";
import type {
	ChannelSuggestion,
	LinkMatch,
	MemberSuggestion,
	RichEditorSources,
	RichText,
	RoleSuggestion,
} from "./types";

const meta = {
	title: "Messaging/Rich editor",
	parameters: { viewport: { defaultViewport: "iphone" } },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const members: MemberSuggestion[] = [
	{
		did: "did:plc:lou",
		name: "Lou",
		handle: "lou.gg",
		avatarSrc: storyImages.violetIcon(),
		presence: "online",
		owner: true,
		role: {
			name: "Admins",
			color: "#f97316",
			badge: { kind: "icon", name: "shield-star" },
		},
	},
	{
		did: "did:plc:lena",
		name: "Lena",
		handle: "lena.bsky.social",
		avatarSrc: storyImages.amberIcon(),
		presence: "idle",
		role: { name: "Moderators", color: "#5cadff" },
	},
	{ did: "did:plc:kris", name: "Kris", handle: "kris.dev", presence: "dnd" },
	{
		did: "did:plc:courier",
		name: "Courier",
		handle: "courier.bots.colibri.social",
		presence: "online",
		bot: true,
	},
	{
		did: "did:plc:maximiliane",
		name: "Maximiliane Theodora von Hohenstein-Wartenberg the Third",
		handle: "maximiliane.hohenstein-wartenberg.example.com",
		presence: "offline",
		role: {
			name: "Bird watchers",
			color: "#4ade80",
			badge: { kind: "icon", name: "star" },
		},
	},
];

const roles: RoleSuggestion[] = [
	{ id: "3lkmods", name: "Moderators", color: "#5cadff" },
	{ id: "3lkbirds", name: "Bird watchers", color: "#4ade80" },
];

const GENERAL_URI =
	"at:space/did:plc:space/social.colibri.beta.channel.text/general";

const channels: ChannelSuggestion[] = [
	{ id: "general", name: "general", spaceUri: GENERAL_URI },
	{ id: "gallery", name: "gallery" },
	{ id: "lounge", name: "lounge", kind: "voice" },
];

const customEmojiSrc = (fill: string) => {
	return `data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="${fill}"/></svg>`,
	)}`;
};

const customEmoji = [
	{
		id: "at://did:plc:hq/blue.moji.collection.item/shipit",
		name: "shipit",
		src: customEmojiSrc("#2f6fed"),
		source: "Colibri HQ",
		cid: "bafyshipit",
		alt: "A rocket",
		fallback: "🚀",
	},
	{
		id: "at://did:plc:owls/blue.moji.collection.item/ship_of_theseus_with_an_unreasonably_long_name",
		name: "ship_of_theseus_with_an_unreasonably_long_name",
		src: customEmojiSrc("#d9467a"),
		source: "The Night Owls Art Club and Friends Collective",
	},
];

const MIRA_DID = "did:plc:m6236qev4xq3sjzvvrqc5mhz";
const STRANGER_DID = "did:plc:abcdefghijklmnopqrstuvwx";
const LINK_BASE = "https://colibri.social/app/c/did:plc:space/t/general";
const CHANNEL_LINK = LINK_BASE;
const THREAD_LINK = `${LINK_BASE}/t/3kthread`;
const MESSAGE_LINK = `${LINK_BASE}/m/3kmsg`;
const PACK_LINK = "https://moji.blue/packs/did:plc:lou/3kowls";

const mira: MemberSuggestion = {
	did: MIRA_DID,
	name: "Mira",
	handle: "mira.example",
};

const storyLinks: Record<string, LinkMatch> = {
	[CHANNEL_LINK]: { kind: "channel", uri: CHANNEL_LINK, channelId: "general" },
	[THREAD_LINK]: {
		kind: "thread",
		uri: THREAD_LINK,
		chip: { label: "Plans", category: "general" },
	},
	[MESSAGE_LINK]: {
		kind: "message",
		uri: MESSAGE_LINK,
		chip: { label: "Message", category: "#general" },
	},
	[PACK_LINK]: { kind: "pack", uri: PACK_LINK, chip: { label: "Owls" } },
};

const sources: RichEditorSources = {
	searchCustomEmoji: (query, limit) =>
		customEmoji
			.filter((emoji) => emoji.name.includes(query.toLowerCase()))
			.slice(0, limit),
	customEmojiByName: (name) => customEmoji.find((emoji) => emoji.name === name),
	resolveCustomEmoji: ({ uri }) =>
		customEmoji.find((emoji) => emoji.id === uri),
	searchMembers: (query, limit) =>
		members
			.filter((member) =>
				member.name.toLowerCase().startsWith(query.toLowerCase()),
			)
			.slice(0, limit),
	searchBridged: (query, limit) =>
		"nelly".startsWith(query.toLowerCase())
			? [
					{
						remoteId: "123",
						registration: "3lkbridge",
						platform: "chat",
						platformName: "Chat",
						name: "Nelly",
					},
				].slice(0, limit)
			: [],
	roles: () => roles,
	channels: () => channels,
	resolveMember: (did) =>
		[...members, mira].find((member) => member.did === did),
	matchLink: (uri) => storyLinks[uri] ?? null,
	resolveProfile: async (did) =>
		did === STRANGER_DID
			? { did, name: "stranger.example", handle: "stranger.example" }
			: undefined,
	resolveRole: (id) => roles.find((role) => role.id === id),
	resolveChannel: (id) => {
		const channel = channels.find((item) => item.id === id);

		return channel ? { label: channel.name } : undefined;
	},
};

const onSubmit = fn();
const onEscape = fn();

let readyHandle: RichEditorHandle | undefined;

const Screen = (props: {
	platform?: RichEditorPlatform;
	children: JSX.Element;
}) => {
	return (
		<RichEditorProvider sources={sources}>
			<div
				class="flex min-h-[520px] flex-col justify-end bg-background p-4"
				classList={{ "bg-card": props.platform === "desktop" }}
			>
				<div class="rounded-control-lg border border-popover-highlight bg-popover p-3">
					{props.children}
				</div>
			</div>
		</RichEditorProvider>
	);
};

const Harness = (props: {
	platform?: RichEditorPlatform;
	initialValue?: RichText | string;
	maxLength?: number;
	autofocus?: boolean;
	pasteAsFileOver?: number;
	onPasteFiles?: (files: File[]) => void;
	onReady?: (handle: RichEditorHandle) => void;
	onUserInput?: (value: RichText) => void;
}) => {
	const [value, setValue] = createSignal<RichText>({ text: "", facets: [] });

	return (
		<Screen platform={props.platform}>
			<RichEditor
				platform={props.platform}
				placeholder="Message #general"
				initialValue={props.initialValue}
				maxLength={props.maxLength}
				autofocus={props.autofocus}
				pasteAsFileOver={props.pasteAsFileOver}
				onPasteFiles={props.onPasteFiles}
				onSubmit={(next) => {
					onSubmit(next);

					return undefined;
				}}
				onEscape={onEscape}
				onChange={setValue}
				onUserInput={props.onUserInput}
				ref={(handle) => {
					props.onReady?.(handle);
					queueMicrotask(() => setValue(handle.getValue()));
				}}
			/>
			<output
				data-testid="value"
				class="mt-3 block border-t border-border pt-2 font-mono text-xs break-all whitespace-pre-wrap text-muted-foreground"
			>
				{JSON.stringify(value())}
			</output>
		</Screen>
	);
};

const field = (canvasElement: HTMLElement) => {
	return within(canvasElement).getByRole("textbox", {
		name: "Message #general",
	});
};

const currentValue = (canvasElement: HTMLElement): RichText => {
	return JSON.parse(
		within(canvasElement).getByTestId("value").textContent || "{}",
	) as RichText;
};

const featureTypes = (value: RichText) => {
	return value.facets.flatMap((facet) =>
		facet.features.map((feature) => feature.$type.split("#")[1]),
	);
};

const resetSpies = () => {
	onSubmit.mockClear();
	onEscape.mockClear();
};

const onUserInput = fn();

export const UserInputOnly: Story = {
	render: () => {
		return (
			<Harness
				platform="desktop"
				initialValue="A saved draft"
				onUserInput={onUserInput}
				onReady={(handle) => {
					readyHandle = handle;
				}}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		onUserInput.mockClear();
		await waitFor(() => expect(readyHandle).toBeDefined());

		readyHandle?.clear();

		await waitFor(() => expect(currentValue(canvasElement).text).toBe(""));
		await expect(onUserInput).not.toHaveBeenCalled();

		await userEvent.click(field(canvasElement));
		await userEvent.keyboard("hi");

		await waitFor(() =>
			expect(onUserInput).toHaveBeenLastCalledWith(
				expect.objectContaining({ text: "hi" }),
			),
		);

		const calls = onUserInput.mock.calls.length;

		await new Promise((resolve) => setTimeout(resolve, 1_100));
		readyHandle?.clear();

		await waitFor(() => expect(currentValue(canvasElement).text).toBe(""));
		await expect(onUserInput).toHaveBeenCalledTimes(calls);
	},
};

export const MarkdownShortcuts: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);

		await userEvent.keyboard(
			"Some **bold**, *soft*, ~~gone~~ and `code` with ||secrets||",
		);

		await waitFor(() =>
			expect(featureTypes(currentValue(canvasElement))).toEqual(
				expect.arrayContaining([
					"bold",
					"italic",
					"strikethrough",
					"code",
					"spoiler",
				]),
			),
		);

		await expect(currentValue(canvasElement).text).toBe(
			"Some bold, soft, gone and code with secrets",
		);

		await expect(editor.querySelector(".font-bold")).toHaveTextContent("bold");

		await expect(editor.querySelector(".line-through")).toHaveTextContent(
			"gone",
		);
	},
};

export const MentionAutocomplete: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("Ping @l");

		const list = await canvas.findByRole("listbox", { name: "Suggestions" });
		const options = within(list).getAllByRole("option");

		await expect(options).toHaveLength(2);

		await expect(editor).toHaveAttribute(
			"aria-activedescendant",
			options[0].id,
		);

		await userEvent.keyboard("{ArrowDown}");

		await expect(editor).toHaveAttribute(
			"aria-activedescendant",
			options[1].id,
		);

		await userEvent.keyboard("{Enter}");

		await waitFor(() =>
			expect(canvas.queryByRole("listbox", { name: "Suggestions" })).toBeNull(),
		);

		const chip = editor.querySelector("[data-mention-type='member']");

		await expect(chip).toHaveTextContent("@Lena");
		await userEvent.keyboard("and @mod");
		await userEvent.keyboard("{Tab}");

		await expect(
			editor.querySelector("[data-mention-type='role']"),
		).toHaveTextContent("@Moderators");

		await userEvent.keyboard("in #ga");

		await userEvent.click(
			await canvas.findByRole("option", { name: /gallery/ }),
		);

		await waitFor(() =>
			expect(featureTypes(currentValue(canvasElement))).toEqual([
				"mention",
				"role",
				"channel",
			]),
		);

		await expect(currentValue(canvasElement).text).toBe(
			"Ping @Lena and @Moderators in #gallery",
		);
	},
};

const memberOption = (list: HTMLElement, name: string) => {
	const option = within(list)
		.getAllByRole("option")
		.find((entry) =>
			entry.querySelector("[data-member-name]")?.textContent?.startsWith(name),
		);

	if (!option) throw new Error(`No suggestion row for ${name}`);

	return option;
};

const nameColorOf = (option: HTMLElement) => {
	return option
		.querySelector<HTMLElement>("[data-member-name]")
		?.style.getPropertyValue("--name-color-dark");
};

export const MentionRowIdentity: Story = {
	render: () => <Harness platform="mobile" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(field(canvasElement));
		await userEvent.keyboard("@");

		const list = await canvas.findByRole("listbox", { name: "Suggestions" });

		await expect(
			list.querySelectorAll("[data-suggestion-kind='member']"),
		).toHaveLength(5);

		const lou = memberOption(list, "Lou");

		await expect(nameColorOf(lou)).toBeTruthy();
		await expect(lou.querySelector("[data-role-badge]")).not.toBeNull();
		await expect(lou.querySelector("[data-owner-badge]")).not.toBeNull();

		const lena = memberOption(list, "Lena");

		await expect(nameColorOf(lena)).toBeTruthy();
		await expect(lena.querySelector("[data-role-badge]")).toBeNull();
		await expect(lena.querySelector("[data-user-badge]")).toBeNull();

		const kris = memberOption(list, "Kris");

		await expect(nameColorOf(kris)).toBeFalsy();
		await expect(kris.querySelector("[data-user-badge]")).toBeNull();

		await expect(
			memberOption(list, "Courier").querySelector("[data-user-badge='bot']"),
		).not.toBeNull();

		const long = memberOption(list, "Maximiliane");
		const box = long.getBoundingClientRect();

		const name = long.querySelector<HTMLElement>(
			"[data-member-name]",
		) as HTMLElement;

		const badges = long.querySelectorAll<HTMLElement>(
			"[data-role-badge], [data-user-badge]",
		);

		await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
		await expect(badges).toHaveLength(1);

		for (const badge of badges) {
			const rect = badge.getBoundingClientRect();

			await expect(rect.width).toBeGreaterThan(0);

			await expect(rect.left).toBeGreaterThanOrEqual(
				name.getBoundingClientRect().right,
			);

			await expect(rect.right).toBeLessThanOrEqual(box.right);
		}

		await expect(
			within(long).getByText("maximiliane.hohenstein-wartenberg.example.com"),
		).toBeVisible();

		await expectNoLayoutIssues(list);
	},
};

export const MentionEscape: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		resetSpies();

		const canvas = within(canvasElement);

		await userEvent.click(field(canvasElement));
		await userEvent.keyboard("@zz");

		await expect(
			await canvas.findByText("No matching members"),
		).toHaveAttribute("role", "status");

		await userEvent.keyboard("{Escape}");

		await waitFor(() =>
			expect(canvasElement.querySelector("[data-suggestions]")).toBeNull(),
		);

		await expect(onEscape).not.toHaveBeenCalled();
		await userEvent.keyboard("{Escape}");
		await expect(onEscape).toHaveBeenCalledOnce();
	},
};

export const EmojiShortcodes: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("Hi :");
		await expect(canvasElement.querySelector("[data-suggestions]")).toBeNull();
		await userEvent.keyboard("wave");

		const list = await canvas.findByRole("listbox", { name: "Suggestions" });

		await expect(within(list).getAllByRole("option")[0]).toHaveTextContent(
			"👋:wave:",
		);

		await userEvent.keyboard("{Enter}");
		await waitFor(() => expect(currentValue(canvasElement).text).toBe("Hi 👋"));
		await userEvent.keyboard(":tada:");

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe("Hi 👋 🎉"),
		);

		await expect(currentValue(canvasElement).facets).toEqual([]);
		await userEvent.keyboard(" `:tada:`");

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe("Hi 👋 🎉 :tada:"),
		);
	},
};

export const EmojiSuggestionsStayInPlace: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard(":ey");

		await canvas.findByRole("listbox", { name: "Suggestions" });

		const panel =
			canvasElement.querySelector<HTMLElement>("[data-suggestions]");

		await expect(panel).toHaveStyle({ "overflow-x": "hidden" });

		const options = within(panel as HTMLElement).getAllByRole("option");

		for (const option of options) {
			option.style.width = "calc(100% + 48px)";
		}

		const ancestors: HTMLElement[] = [];

		for (
			let node = panel?.parentElement;
			node && node !== canvasElement.parentElement;
			node = node.parentElement
		) {
			ancestors.push(node);
		}

		for (let step = 0; step < options.length + 2; step++) {
			await userEvent.keyboard("{ArrowDown}");
			await expect(panel?.scrollLeft).toBe(0);

			for (const node of ancestors) await expect(node.scrollLeft).toBe(0);

			const active = panel?.querySelector("[data-active]");
			const panelRect = panel?.getBoundingClientRect();
			const activeRect = active?.getBoundingClientRect();

			await expect(activeRect?.top).toBeGreaterThanOrEqual(
				(panelRect?.top ?? 0) - 1,
			);

			await expect(activeRect?.bottom).toBeLessThanOrEqual(
				(panelRect?.bottom ?? 0) + 1,
			);
		}
	},
};

export const ShortcodesAfterText: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("Coming soon:tm: to a device near you:joy:");

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe(
				"Coming soon\u2122 to a device near you😂",
			),
		);

		await userEvent.keyboard(" at 10:100: and :notanemoji:");

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe(
				"Coming soon\u2122 to a device near you😂 at 10:100: and :notanemoji:",
			),
		);
	},
};

export const CustomEmojiShortcodes: Story = {
	render: () => <Harness platform="mobile" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("Go :ship");

		const list = await canvas.findByRole("listbox", { name: "Suggestions" });
		const options = within(list).getAllByRole("option");

		await expect(options[0]).toHaveTextContent(":shipit:");

		await expect(
			options[0].querySelector("img[data-custom-emoji-suggestion='shipit']"),
		).not.toBeNull();

		await expect(options[1]).toHaveTextContent(
			":ship_of_theseus_with_an_unreasonably_long_name:",
		);

		await expectNoLayoutIssues(list);
		await userEvent.keyboard("{Enter}");

		await waitFor(() =>
			expect(
				editor.querySelector(
					"[data-mention-type='customEmoji'][data-custom-emoji='shipit'] img",
				),
			).toHaveAttribute("alt", "A rocket"),
		);

		await waitFor(() => expect(currentValue(canvasElement).text).toBe("Go 🚀"));

		await expect(currentValue(canvasElement).facets).toEqual([
			expect.objectContaining({
				index: expect.objectContaining({ byteStart: 3, byteEnd: 7 }),
				features: [
					{
						$type: "social.colibri.beta.richtext.facet#customEmoji",
						uri: "at://did:plc:hq/blue.moji.collection.item/shipit",
						cid: "bafyshipit",
					},
				],
			}),
		]);
	},
};

let inlineEditor: RichEditorHandle | undefined;

export const CustomEmojiInline: Story = {
	render: () => (
		<Harness
			platform="mobile"
			onReady={(handle) => {
				inlineEditor = handle;
			}}
			initialValue={{
				text: "Ship it 🚀",
				facets: [
					{
						index: { byteStart: 8, byteEnd: 12 },
						features: [
							{
								$type: "social.colibri.beta.richtext.facet#customEmoji",
								uri: "at://did:plc:hq/blue.moji.collection.item/shipit",
							} as never,
						],
					},
				],
			}}
		/>
	),
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await waitFor(() =>
			expect(
				editor.querySelector("[data-custom-emoji='shipit'] img"),
			).not.toBeNull(),
		);

		await userEvent.click(editor);
		inlineEditor?.focus("end");
		await waitFor(() => expect(editor).toHaveFocus());
		await new Promise((resolve) => setTimeout(resolve, 50));

		await userEvent.keyboard(
			" :ship_of_theseus_with_an_unreasonably_long_name:",
		);

		await waitFor(() =>
			expect(
				editor.querySelectorAll("[data-mention-type='customEmoji'] img"),
			).toHaveLength(2),
		);

		await expectNoLayoutIssues(editor);

		await expect(currentValue(canvasElement).text).toBe(
			"Ship it 🚀 :ship_of_theseus_with_an_unreasonably_long_name:",
		);

		await expect(featureTypes(currentValue(canvasElement))).toEqual([
			"customEmoji",
			"customEmoji",
		]);

		await userEvent.keyboard("{Backspace}");

		await waitFor(() =>
			expect(
				editor.querySelectorAll("[data-mention-type='customEmoji']"),
			).toHaveLength(1),
		);

		await expect(currentValue(canvasElement).text).toBe("Ship it 🚀");
	},
};

let backspaceHandle: RichEditorHandle | undefined;

export const DeleteBackward: Story = {
	render: () => (
		<Harness
			platform="mobile"
			onReady={(handle) => {
				backspaceHandle = handle;
			}}
		/>
	),
	play: async ({ canvasElement }) => {
		const handle = backspaceHandle as RichEditorHandle;

		const text = () => {
			return handle.getValue().text;
		};

		handle.insertText("a\nb👍🏽👨‍👩‍👧", { focus: false });

		handle.insertCustomEmoji(
			{ id: "at://did:plc:a/blue.moji.collection.item/a", name: "a", src: "" },
			{ focus: false },
		);

		for (const expected of [
			"a\nb👍🏽👨‍👩‍👧",
			"a\nb👍🏽",
			"a\nb",
			"a\n",
			"a",
			"",
			"",
		]) {
			handle.deleteBackward();
			await expect(text().trimEnd()).toBe(expected.trimEnd());
		}

		await expect(within(canvasElement).getByRole("textbox")).not.toHaveFocus();
	},
};

export const TimestampPicker: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("Meet @ti");

		const option = await canvas.findByRole("option", { name: /Time/ });

		await expect(option).toHaveAttribute("data-suggestion-kind", "time");
		await userEvent.keyboard("{Enter}");

		const when = await canvas.findByRole("combobox", { name: "When" });

		await waitFor(() => expect(when).toHaveFocus());
		await userEvent.keyboard("tomorrow at 3pm");

		const formats = within(
			canvas.getByRole("listbox", { name: "Time formats" }),
		).getAllByRole("option");

		await expect(formats).toHaveLength(7);
		await userEvent.keyboard("{ArrowDown}{Enter}");

		await waitFor(() =>
			expect(editor.querySelector("[data-mention-type='time']")).not.toBeNull(),
		);

		await waitFor(() =>
			expect(featureTypes(currentValue(canvasElement))).toEqual(["time"]),
		);

		const time = currentValue(canvasElement).facets[0].features[0] as {
			datetime: string;
			style: string;
		};

		await expect(time.style).toBe("time-short");
		await expect(new Date(time.datetime).getHours()).toBe(15);
	},
};

export const TimestampCancel: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("Meet @time");
		await userEvent.click(await canvas.findByRole("option", { name: /Time/ }));
		await canvas.findByRole("combobox", { name: "When" });
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(editor).toHaveFocus());
		await waitFor(() => expect(currentValue(canvasElement).text).toBe("Meet"));
	},
};

const pastedFacets: ColibriRichTextFacet[] = [
	{
		index: { byteStart: 0, byteEnd: 4 },
		features: [
			{
				$type: "social.colibri.beta.richtext.facet#mention",
				did: "did:plc:lou",
			},
		],
	},
	{
		index: { byteStart: 11, byteEnd: 15 },
		features: [{ $type: "social.colibri.beta.richtext.facet#bold" }],
	},
];

const pasteInto = (element: HTMLElement, data: Record<string, string>) => {
	const transfer = new DataTransfer();

	for (const [type, value] of Object.entries(data)) {
		transfer.setData(type, value);
	}

	element.dispatchEvent(
		new ClipboardEvent("paste", {
			clipboardData: transfer,
			bubbles: true,
			cancelable: true,
		}),
	);
};

export const PasteWithFacets: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);

		pasteInto(editor, {
			"text/plain": "@Lou feeds **them**",
			"text/html": buildClipboardHtml("@Lou feeds them", pastedFacets),
		});

		await waitFor(() =>
			expect(
				editor.querySelector("[data-mention-type='member']"),
			).toHaveTextContent("@Lou"),
		);

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe("@Lou feeds them"),
		);

		await expect(featureTypes(currentValue(canvasElement))).toEqual([
			"mention",
			"bold",
		]);
	},
};

export const PasteAddressBarUrl: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);

		pasteInto(editor, {
			"text/plain": "https://mu.social/",
			"text/html": '<a href="https://mu.social/">Following [mu]</a>',
		});

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe("Following [mu]"),
		);

		await expect(currentValue(canvasElement).facets).toEqual([
			expect.objectContaining({
				features: [expect.objectContaining({ uri: "https://mu.social/" })],
			}),
		]);
	},
};

export const PasteDisguisedAddressBarUrl: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);

		pasteInto(editor, {
			"text/plain": "https://mu.social/",
			"text/html": '<a href="https://mu.social/">google.com</a>',
		});

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe("https://mu.social/"),
		);
	},
};

export const PasteMultiline: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		pasteInto(editor, { "text/plain": "Shopping\n- seeds\n- **suet**" });

		await waitFor(() =>
			expect(featureTypes(currentValue(canvasElement))).toEqual(
				expect.arrayContaining(["list", "bold"]),
			),
		);
	},
};

const lines = (editor: HTMLElement) => {
	return [...editor.querySelectorAll("p")].map((line) => line.textContent);
};

export const QuoteContinuesOnEmptyLine: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("> test{Shift>}{Enter}{Enter}{/Shift}");

		await waitFor(() => expect(lines(editor)).toEqual(["> test", "> ", "> "]));
	},
};

export const QuoteKeepsGoingOnEmptyLines: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("> test{Shift>}{Enter}{Enter}{Enter}{/Shift}");

		await waitFor(() =>
			expect(lines(editor)).toEqual(["> test", "> ", "> ", "> "]),
		);
	},
};

export const QuoteContinuesFromBareMarker: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("> test{Shift>}{Enter}{/Shift}{Backspace}");
		await waitFor(() => expect(lines(editor)).toEqual(["> test", ">"]));
		await userEvent.keyboard("{Shift>}{Enter}{/Shift}");

		await waitFor(() => expect(lines(editor)).toEqual(["> test", ">", "> "]));
	},
};

export const PasteListLineOnEmptyItem: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("- foo{Shift>}{Enter}{/Shift}");
		await waitFor(() => expect(lines(editor)).toEqual(["- foo", "- "]));
		pasteInto(editor, { "text/plain": "- Test" });
		await waitFor(() => expect(lines(editor)).toEqual(["- foo", "- Test"]));
	},
};

export const PasteOrderedLineOnEmptyItem: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("1. foo{Shift>}{Enter}{/Shift}");
		await waitFor(() => expect(lines(editor)).toEqual(["1. foo", "2. "]));
		pasteInto(editor, { "text/plain": "1. Test\n1. More" });

		await waitFor(() =>
			expect(lines(editor)).toEqual(["1. foo", "2. Test", "3. More"]),
		);
	},
};

export const PasteListLineWithLeadingNewline: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("- foo");
		pasteInto(editor, { "text/plain": "\n- Test" });
		await waitFor(() => expect(lines(editor)).toEqual(["- foo", "- Test"]));
	},
};

export const EnterBeforeListMarker: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("- foo- Test");

		const line = editor.querySelector("p");
		const walker = document.createTreeWalker(line ?? editor, 4);

		let remaining = "- foo".length;

		while (walker.nextNode()) {
			const node = walker.currentNode;
			const length = node.textContent?.length ?? 0;

			if (remaining <= length) {
				window.getSelection()?.collapse(node, remaining);

				break;
			}

			remaining -= length;
		}

		await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
		await waitFor(() => expect(lines(editor)).toEqual(["- foo", "- Test"]));
	},
};

export const PasteLinkOverSelection: Story = {
	render: () => <Harness platform="desktop" initialValue="read the docs" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);

		const text = editor.querySelector("p")?.firstChild as Text;
		const range = document.createRange();

		range.setStart(text, 9);
		range.setEnd(text, 13);

		const selection = window.getSelection();

		selection?.removeAllRanges();
		selection?.addRange(range);
		document.dispatchEvent(new Event("selectionchange"));
		await new Promise((resolve) => setTimeout(resolve, 50));
		pasteInto(editor, { "text/plain": "https://colibri.social/docs" });

		await waitFor(() =>
			expect(featureTypes(currentValue(canvasElement))).toEqual(["link"]),
		);

		await expect(currentValue(canvasElement).text).toBe("read the docs");
	},
};

export const PasteLinkAfterSelectAllOnEmpty: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);
		const mod = /Mac|iP(hone|ad)/.test(navigator.platform) ? "Meta" : "Control";

		await userEvent.click(editor);
		await userEvent.keyboard(`{${mod}>}a{/${mod}}`);

		await expect(window.getSelection()?.isCollapsed).toBe(true);

		pasteInto(editor, { "text/plain": "https://colibri.social/docs" });

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe(
				"https://colibri.social/docs",
			),
		);
	},
};

export const PasteLinkOverLink: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);
		const next = "https://colibri.social/docs";

		await userEvent.click(editor);

		for (const previous of [
			"https://old.example",
			"[docs](https://old.example)",
		]) {
			pasteInto(editor, { "text/plain": previous });
			await selectAll(editor);
			await new Promise((resolve) => setTimeout(resolve, 50));
			pasteInto(editor, { "text/plain": next });

			await waitFor(() => expect(currentValue(canvasElement).text).toBe(next));

			await selectAll(editor);
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
	},
};

const onPasteFiles = fn();

const pastedFile = () => {
	const files = onPasteFiles.mock.calls[0]?.[0] as File[] | undefined;

	return files?.[0];
};

export const PasteLongTextAsFile: Story = {
	render: () => (
		<Harness
			platform="desktop"
			pasteAsFileOver={20}
			onPasteFiles={onPasteFiles}
		/>
	),
	play: async ({ canvasElement }) => {
		onPasteFiles.mockClear();

		const editor = field(canvasElement);
		const long = "# Notes\nthis is longer";

		await userEvent.click(editor);
		pasteInto(editor, { "text/plain": long });
		await waitFor(() => expect(onPasteFiles).toHaveBeenCalledTimes(1));
		await expect(pastedFile()?.name).toBe("message.txt");
		await expect(pastedFile()?.type).toBe("text/plain");
		await expect(await pastedFile()?.text()).toBe(long);
		await expect(currentValue(canvasElement).text).toBe("");
	},
};

export const PasteAtLimitStaysInline: Story = {
	render: () => (
		<Harness
			platform="desktop"
			pasteAsFileOver={20}
			onPasteFiles={onPasteFiles}
		/>
	),
	play: async ({ canvasElement }) => {
		onPasteFiles.mockClear();

		const editor = field(canvasElement);

		await userEvent.click(editor);
		pasteInto(editor, { "text/plain": "exactly twenty chars" });

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe("exactly twenty chars"),
		);

		await expect(onPasteFiles).not.toHaveBeenCalled();
	},
};

export const PasteCountsBytes: Story = {
	render: () => (
		<Harness
			platform="desktop"
			pasteAsFileOver={20}
			onPasteFiles={onPasteFiles}
		/>
	),
	play: async ({ canvasElement }) => {
		onPasteFiles.mockClear();

		const editor = field(canvasElement);

		await userEvent.click(editor);
		pasteInto(editor, { "text/plain": "über straße grüße" });
		await waitFor(() => expect(onPasteFiles).toHaveBeenCalledTimes(1));
		await expect(currentValue(canvasElement).text).toBe("");
	},
};

export const PasteLongTextWithoutFileHandler: Story = {
	render: () => <Harness platform="desktop" pasteAsFileOver={20} />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		pasteInto(editor, { "text/plain": "this paste is longer than twenty" });

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe(
				"this paste is longer than twenty",
			),
		);
	},
};

export const CharacterLimit: Story = {
	render: () => <Harness platform="desktop" maxLength={10} />,
	play: async ({ canvasElement }) => {
		resetSpies();

		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("twelve chars{Enter}");
		await expect(onSubmit).not.toHaveBeenCalled();
		await expect(currentValue(canvasElement).text).toBe("twelve chars");
		await userEvent.keyboard("{Backspace}{Backspace}{Enter}");

		await expect(onSubmit).toHaveBeenCalledWith(
			expect.objectContaining({ text: "twelve cha" }),
		);
	},
};

const selectAll = async (editor: HTMLElement) => {
	const paragraph = editor.querySelector("p");

	if (!paragraph) throw new Error("Paragraph missing");

	const selection = window.getSelection();
	const range = document.createRange();

	range.selectNodeContents(paragraph);
	selection?.removeAllRanges();
	selection?.addRange(range);
	document.dispatchEvent(new Event("selectionchange"));
};

export const FormattingBubble: Story = {
	render: () => <Harness platform="desktop" initialValue="hello world" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await selectAll(editor);

		const bubble = await waitFor(() => {
			const element = document.querySelector<HTMLElement>(
				"[data-format-bubble]",
			);

			if (!element) throw new Error("Bubble missing");

			return element;
		});

		const toolbar = within(bubble);

		await expect(toolbar.getAllByRole("button")).toHaveLength(6);

		const bold = toolbar.getByRole("button", { name: "Bold" });

		await expect(bold).toHaveAttribute("aria-pressed", "false");
		await userEvent.click(bold);

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe("hello world"),
		);

		await expect(featureTypes(currentValue(canvasElement))).toEqual(["bold"]);
		await expect(editor).toHaveFocus();
		await waitFor(() => expect(bold).toHaveAttribute("aria-pressed", "true"));
		await userEvent.click(bold);

		await waitFor(() =>
			expect(featureTypes(currentValue(canvasElement))).toEqual([]),
		);

		await userEvent.click(toolbar.getByRole("button", { name: "Spoiler" }));

		await waitFor(() =>
			expect(featureTypes(currentValue(canvasElement))).toEqual(["spoiler"]),
		);
	},
};

const modKey = () => {
	return /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";
};

const pressMod = (key: string) => {
	return userEvent.keyboard(`{${modKey()}>}${key}{/${modKey()}}`);
};

const boldFacets = (canvasElement: HTMLElement) => {
	return currentValue(canvasElement)
		.facets.filter((facet) =>
			facet.features.some((feature) => feature.$type.endsWith("#bold")),
		)
		.map((facet) => [facet.index.byteStart, facet.index.byteEnd]);
};

export const SelectAllBoldShortcut: Story = {
	render: () => <Harness platform="desktop" initialValue={"hello\nworld"} />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await pressMod("a");
		await pressMod("b");
		await waitFor(() => expect(boldFacets(canvasElement)).toEqual([[0, 11]]));
		await expect(currentValue(canvasElement).text).toBe("hello\nworld");
		await expect(editor.querySelectorAll("p")).toHaveLength(2);
		await pressMod("b");
		await waitFor(() => expect(boldFacets(canvasElement)).toEqual([]));
		await expect(currentValue(canvasElement).text).toBe("hello\nworld");
		await expect(editor.querySelectorAll("p")).toHaveLength(2);
	},
};

export const SelectAllBoldToolbar: Story = {
	render: () => <Harness platform="desktop" initialValue={"hello\nworld"} />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await pressMod("a");

		const bubble = await waitFor(() => {
			const element = document.querySelector<HTMLElement>(
				"[data-format-bubble]",
			);

			if (!element) throw new Error("Bubble missing");

			return element;
		});

		const bold = within(bubble).getByRole("button", { name: "Bold" });

		await expect(bold).toHaveAttribute("aria-pressed", "false");
		await userEvent.click(bold);
		await waitFor(() => expect(boldFacets(canvasElement)).toEqual([[0, 11]]));
		await expect(currentValue(canvasElement).text).toBe("hello\nworld");
		await expect(editor.querySelectorAll("p")).toHaveLength(2);
		await waitFor(() => expect(bold).toHaveAttribute("aria-pressed", "true"));
		await userEvent.click(bold);
		await waitFor(() => expect(boldFacets(canvasElement)).toEqual([]));
		await expect(currentValue(canvasElement).text).toBe("hello\nworld");
		await waitFor(() => expect(bold).toHaveAttribute("aria-pressed", "false"));
	},
};

export const SelectAllBoldAcrossBlankLine: Story = {
	render: () => (
		<Harness platform="desktop" initialValue={"one\ntwo\n\nthree"} />
	),
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await pressMod("a");
		await pressMod("b");

		await waitFor(() =>
			expect(boldFacets(canvasElement)).toEqual([
				[0, 7],
				[9, 14],
			]),
		);

		await expect(currentValue(canvasElement).text).toBe("one\ntwo\n\nthree");
		await expect(editor.querySelectorAll("p")).toHaveLength(4);
		await pressMod("b");
		await waitFor(() => expect(boldFacets(canvasElement)).toEqual([]));
		await expect(currentValue(canvasElement).text).toBe("one\ntwo\n\nthree");
	},
};

export const NoBubbleOnMobile: Story = {
	render: () => <Harness platform="mobile" initialValue="hello world" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await selectAll(editor);
		await new Promise((resolve) => setTimeout(resolve, 100));
		await expect(document.querySelector("[data-format-bubble]")).toBeNull();
	},
};

export const EnterVersusShiftEnter: Story = {
	render: () => (
		<div class="flex flex-col gap-4">
			<Harness platform="desktop" />
		</div>
	),
	play: async ({ canvasElement }) => {
		resetSpies();

		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("- seeds{Shift>}{Enter}{/Shift}suet");
		await expect(onSubmit).not.toHaveBeenCalled();

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe("seeds\nsuet"),
		);

		await userEvent.keyboard("{Enter}");

		await expect(onSubmit).toHaveBeenCalledWith(
			expect.objectContaining({ text: "seeds\nsuet" }),
		);

		await waitFor(() =>
			expect(canvasElement.querySelector("[data-rich-editor]")).toHaveAttribute(
				"data-empty",
			),
		);
	},
};

export const MobileEnterAddsLine: Story = {
	render: () => <Harness platform="mobile" />,
	play: async ({ canvasElement }) => {
		resetSpies();

		const editor = field(canvasElement);

		await expect(editor).toHaveAttribute("enterkeyhint", "enter");
		await userEvent.click(editor);
		await userEvent.keyboard("1. seeds{Enter}suet");
		await expect(onSubmit).not.toHaveBeenCalled();

		await waitFor(() =>
			expect(featureTypes(currentValue(canvasElement))).toEqual([
				"list",
				"list",
			]),
		);
	},
};

const withPointer = async (coarse: boolean, run: () => Promise<void>) => {
	const original = window.matchMedia;

	window.matchMedia = (query: string) => {
		const result = original.call(window, query);

		if (query !== "(pointer: coarse)") return result;

		return {
			matches: coarse,
			media: query,
			onchange: null,
			addEventListener: result.addEventListener.bind(result),
			removeEventListener: result.removeEventListener.bind(result),
			addListener: result.addListener.bind(result),
			removeListener: result.removeListener.bind(result),
			dispatchEvent: result.dispatchEvent.bind(result),
		};
	};

	try {
		await run();
	} finally {
		window.matchMedia = original;
	}
};

const submitAndCountBlurs = async (
	canvasElement: HTMLElement,
	handle: () => RichEditorHandle | undefined,
	text = "seed 42",
) => {
	const editor = field(canvasElement);

	await userEvent.click(editor);
	await userEvent.keyboard(text);
	await waitFor(() => expect(currentValue(canvasElement).text).toBe(text));

	let blurs = 0;

	const count = () => {
		blurs += 1;
	};

	editor.addEventListener("blur", count);

	try {
		handle()?.submit();
	} finally {
		editor.removeEventListener("blur", count);
	}

	await expect(onSubmit).toHaveBeenCalledWith(
		expect.objectContaining({ text }),
	);

	await expect(document.activeElement).toBe(editor);

	await waitFor(() =>
		expect(canvasElement.querySelector("[data-rich-editor]")).toHaveAttribute(
			"data-empty",
		),
	);

	return blurs;
};

let keyboardHandle: RichEditorHandle | undefined;

export const TouchKeyboardResetsAfterSend: Story = {
	name: "Touch keyboard restarts after send",
	render: () => (
		<Harness
			platform="mobile"
			onReady={(handle) => {
				keyboardHandle = handle;
			}}
		/>
	),
	play: async ({ canvasElement }) => {
		resetSpies();

		const nativeRestart = fn(() => true);

		setNativeTouchKeyboardRestart(nativeRestart);

		try {
			await withPointer(true, async () => {
				const blurs = await submitAndCountBlurs(
					canvasElement,
					() => keyboardHandle,
				);

				await expect(blurs).toBe(0);
			});
		} finally {
			setNativeTouchKeyboardRestart(undefined);
		}

		await expect(nativeRestart).toHaveBeenCalledOnce();

		const missingBridge = fn(() => false);

		setNativeTouchKeyboardRestart(missingBridge);

		try {
			await withPointer(true, async () => {
				const blurs = await submitAndCountBlurs(
					canvasElement,
					() => keyboardHandle,
					"seed 43",
				);

				await expect(blurs).toBe(1);
			});
		} finally {
			setNativeTouchKeyboardRestart(undefined);
		}

		await expect(missingBridge).toHaveBeenCalledOnce();

		await withPointer(true, async () => {
			const blurs = await submitAndCountBlurs(
				canvasElement,
				() => keyboardHandle,
				"seed 44",
			);

			await expect(blurs).toBe(1);
		});

		await userEvent.keyboard("next");
		await waitFor(() => expect(currentValue(canvasElement).text).toBe("next"));
	},
};

export const HiddenTouchKeyboardStaysClosedAfterSend: Story = {
	name: "Hidden touch keyboard stays closed after send",
	render: () => (
		<Harness
			platform="mobile"
			onReady={(handle) => {
				keyboardHandle = handle;
			}}
		/>
	),
	play: async ({ canvasElement }) => {
		resetSpies();

		const nativeRestart = fn(() => true);

		setNativeTouchKeyboardRestart(nativeRestart);
		setTouchKeyboardVisible(false);

		try {
			await withPointer(true, async () => {
				const blurs = await submitAndCountBlurs(
					canvasElement,
					() => keyboardHandle,
				);

				await expect(blurs).toBe(0);
			});
		} finally {
			setNativeTouchKeyboardRestart(undefined);
			setTouchKeyboardVisible(undefined);
		}

		await expect(nativeRestart).not.toHaveBeenCalled();
	},
};

export const FinePointerKeepsFocusAfterSend: Story = {
	name: "Fine pointer keeps focus after send",
	render: () => (
		<Harness
			platform="desktop"
			onReady={(handle) => {
				keyboardHandle = handle;
			}}
		/>
	),
	play: async ({ canvasElement }) => {
		resetSpies();

		await withPointer(false, async () => {
			const blurs = await submitAndCountBlurs(
				canvasElement,
				() => keyboardHandle,
			);

			await expect(blurs).toBe(0);
		});
	},
};

export const SubtextCaretHeight: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		resetSpies();

		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("-# quiet note");

		const lineHeightOf = (element: Element) => {
			return Number.parseFloat(getComputedStyle(element).lineHeight);
		};

		const paragraphWith = (text: string) => {
			return [...editor.querySelectorAll("p")].find((paragraph) =>
				paragraph.textContent?.includes(text),
			);
		};

		await waitFor(() =>
			expect(paragraphWith("quiet note")).toHaveClass("subtext-block"),
		);

		const subtext = paragraphWith("quiet note");

		if (!subtext) throw new Error("subtext paragraph missing");

		await expect(lineHeightOf(subtext)).toBeLessThan(lineHeightOf(editor));

		await expect(lineHeightOf(subtext)).toBeCloseTo(
			Number.parseFloat(getComputedStyle(subtext).fontSize) / 0.75,
		);

		await userEvent.keyboard("{Shift>}{Enter}{/Shift}loud line");

		await waitFor(() =>
			expect(paragraphWith("loud line")).not.toHaveClass("subtext-block"),
		);

		const mixed = paragraphWith("loud line");

		if (!mixed) throw new Error("plain paragraph missing");

		await expect(lineHeightOf(mixed)).toBe(lineHeightOf(editor));
	},
};

export const SubtextLineAfterText: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		resetSpies();

		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard("loud line{Shift>}{Enter}{/Shift}-# quiet note");

		const paragraphWith = (text: string) => {
			return [...editor.querySelectorAll("p")].find((paragraph) =>
				paragraph.textContent?.includes(text),
			);
		};

		await waitFor(() =>
			expect(paragraphWith("quiet note")).toHaveClass("subtext-block"),
		);

		const loud = paragraphWith("loud line");
		const quiet = paragraphWith("quiet note");

		if (!loud || !quiet) throw new Error("line paragraphs missing");

		await expect(loud).not.toBe(quiet);
		await expect(loud).not.toHaveClass("subtext-block");

		await expect(
			editor.querySelectorAll("br:not(.ProseMirror-trailingBreak)"),
		).toHaveLength(0);

		const lineHeight = (element: Element) => {
			return Number.parseFloat(getComputedStyle(element).lineHeight);
		};

		const quietBox = quiet.getBoundingClientRect();

		await expect(quietBox.height).toBeCloseTo(lineHeight(quiet), 0);
		await expect(lineHeight(quiet)).toBeLessThan(lineHeight(loud));

		const selection = window.getSelection();

		if (!selection?.rangeCount) throw new Error("no caret");

		const caret = selection.getRangeAt(0).getBoundingClientRect();

		await expect(caret.top).toBeGreaterThanOrEqual(quietBox.top - 0.5);
		await expect(caret.bottom).toBeLessThanOrEqual(quietBox.bottom + 0.5);

		await userEvent.keyboard("{Enter}");

		await expect(onSubmit).toHaveBeenCalledWith(
			expect.objectContaining({ text: "loud line\nquiet note" }),
		);
	},
};

const LONG_PLACEHOLDER =
	"Message #kingfisher-sightings-along-the-river-path-behind-the-old-mill";

export const PlaceholderInEmptyEditor: Story = {
	name: "Placeholder in an empty editor",
	render: () => (
		<RichEditorProvider sources={sources}>
			<div class="flex min-h-[520px] flex-col justify-end bg-background p-4">
				<div
					data-testid="frame"
					class="w-56 rounded-control-lg border border-popover-highlight bg-popover p-3"
				>
					<RichEditor platform="desktop" placeholder={LONG_PLACEHOLDER} />
				</div>
			</div>
		</RichEditorProvider>
	),
	play: async ({ canvasElement }) => {
		const editor = within(canvasElement).getByRole("textbox", {
			name: LONG_PLACEHOLDER,
		});

		await expect(editor).not.toHaveAttribute("autocomplete");
		await expect(editor).not.toHaveAttribute("autocorrect");
		await expect(editor).toHaveAttribute("spellcheck", "true");

		const paragraph = await waitFor(() => {
			const found = editor.querySelector<HTMLElement>("p.is-editor-empty");

			if (!found) throw new Error("empty paragraph missing");

			return found;
		});

		await expect(paragraph).toHaveAttribute(
			"data-placeholder",
			LONG_PLACEHOLDER,
		);

		const placeholder = getComputedStyle(paragraph, "::before");

		await expect(placeholder.content).toBe(`"${LONG_PLACEHOLDER}"`);
		await expect(placeholder.position).toBe("absolute");
		await expect(placeholder.whiteSpace).toBe("nowrap");
		await expect(placeholder.textOverflow).toBe("ellipsis");
		await expect(placeholder.overflowX).toBe("hidden");
		await expect(placeholder.overflowY).toBe("hidden");
		await expect(placeholder.pointerEvents).toBe("none");
		await expect(getComputedStyle(paragraph).position).toBe("relative");

		await expect(Number.parseFloat(placeholder.height)).toBeCloseTo(
			paragraph.getBoundingClientRect().height,
			0,
		);

		await expect(Number.parseFloat(placeholder.width)).toBeCloseTo(
			paragraph.getBoundingClientRect().width,
			0,
		);

		await expect(getComputedStyle(editor).userSelect).toBe("text");
		await expect(getComputedStyle(paragraph).userSelect).toBe("text");

		const lineHeight = Number.parseFloat(getComputedStyle(editor).lineHeight);
		const box = paragraph.getBoundingClientRect();

		await expect(box.height).toBeCloseTo(lineHeight, 0);

		const frame = within(canvasElement).getByTestId("frame");

		await expect(editor.scrollWidth).toBeLessThanOrEqual(editor.clientWidth);
		await expectNoLayoutIssues(frame);

		await userEvent.click(editor);

		const selection = window.getSelection();

		if (!selection?.rangeCount) throw new Error("no caret");

		await expect(paragraph.contains(selection.anchorNode)).toBe(true);

		const lineStart = paragraph.querySelector("br");

		if (!lineStart) throw new Error("trailing break missing");

		const caret = lineStart.getBoundingClientRect();

		await expect(caret.height).toBeGreaterThan(0);
		await expect(caret.left).toBeCloseTo(box.left, 0);
		await expect(caret.top).toBeGreaterThanOrEqual(box.top - 0.5);
		await expect(caret.bottom).toBeLessThanOrEqual(box.bottom + 0.5);
	},
};

export const CaretAfterAppActivation: Story = {
	name: "Caret after the app becomes active",
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		resetSpies();

		const editor = field(canvasElement);

		await userEvent.click(editor);
		await waitFor(() => expect(document.activeElement).toBe(editor));

		let changes = 0;

		const count = () => {
			changes += 1;
		};

		document.addEventListener("selectionchange", count);

		try {
			setAppActive(false);
			await new Promise((resolve) => requestAnimationFrame(resolve));
			changes = 0;
			setAppActive(true);
			await waitFor(() => expect(changes).toBeGreaterThan(0));
		} finally {
			document.removeEventListener("selectionchange", count);
			setAppActive(undefined);
		}

		await expect(document.activeElement).toBe(editor);

		const selection = window.getSelection();

		if (!selection?.rangeCount) throw new Error("no caret");

		await expect(selection.isCollapsed).toBe(true);
		await expect(editor.contains(selection.anchorNode)).toBe(true);
		await userEvent.keyboard("still here");

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe("still here"),
		);
	},
};

const editedFacets: ColibriRichTextFacet[] = [
	{
		index: { byteStart: 0, byteEnd: 5 },
		features: [
			{
				$type: "social.colibri.beta.richtext.facet#mention",
				did: "did:plc:lena",
			},
		],
	},
	{
		index: { byteStart: 6, byteEnd: 10 },
		features: [{ $type: "social.colibri.beta.richtext.facet#bold" }],
	},
	{
		index: { byteStart: 24, byteEnd: 29 },
		features: [
			{
				$type: "social.colibri.beta.richtext.facet#mention",
				did: "did:plc:gone",
			},
		],
	},
];

export const EditingExistingMessage: Story = {
	render: () => (
		<Harness
			platform="desktop"
			initialValue={{
				text: "@Lena feed them, thanks @Olaf",
				facets: editedFacets,
			}}
			autofocus
		/>
	),
	play: async ({ canvasElement }) => {
		resetSpies();

		const editor = field(canvasElement);
		const chips = editor.querySelectorAll("[data-mention-type='member']");

		await expect(chips).toHaveLength(2);
		await expect(chips[0]).toHaveTextContent("@Lena");
		await expect(chips[1]).toHaveTextContent("@Olaf");
		await expect(editor).toHaveTextContent("**feed**");
		await waitFor(() => expect(editor).toHaveFocus());
		await userEvent.keyboard("!{Enter}");

		await expect(onSubmit).toHaveBeenCalledWith({
			text: "@Lena feed them, thanks @Olaf!",
			facets: expect.arrayContaining([
				expect.objectContaining({
					index: expect.objectContaining({ byteStart: 0, byteEnd: 5 }),
				}),
				expect.objectContaining({
					index: expect.objectContaining({ byteStart: 24, byteEnd: 29 }),
				}),
			]),
			suppressedEmbeds: [],
		});

		await userEvent.keyboard("{Escape}");
		await expect(onEscape).toHaveBeenCalledOnce();
	},
};

const mentionDids = (value: RichText) => {
	return value.facets.flatMap((facet) =>
		facet.features.flatMap((feature) =>
			"did" in feature ? [String(feature.did)] : [],
		),
	);
};

export const DidMentionTyped: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard(`Hi @${MIRA_DID} and @${STRANGER_DID}`);

		await waitFor(() =>
			expect(
				editor.querySelectorAll("[data-mention-type='member']"),
			).toHaveLength(2),
		);

		const chips = editor.querySelectorAll("[data-mention-type='member']");

		await expect(chips[0]).toHaveTextContent("@Mira");

		await waitFor(() =>
			expect(chips[1]).toHaveTextContent("@stranger.example"),
		);

		await waitFor(() =>
			expect(mentionDids(currentValue(canvasElement))).toEqual([
				MIRA_DID,
				STRANGER_DID,
			]),
		);
	},
};

export const DidMentionBare: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard(`@${MIRA_DID}`);

		await waitFor(() =>
			expect(
				editor.querySelector("[data-mention-type='member']"),
			).toHaveTextContent("@Mira"),
		);

		await userEvent.keyboard(" @did:web:example.com");

		await expect(
			editor.querySelectorAll("[data-mention-type='member']"),
		).toHaveLength(1);

		await userEvent.keyboard(" ");

		await waitFor(() =>
			expect(mentionDids(currentValue(canvasElement))).toEqual([
				MIRA_DID,
				"did:web:example.com",
			]),
		);
	},
};

export const DidMentionPasted: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);

		pasteInto(editor, {
			"text/plain": `ask @${MIRA_DID} or @did:web:example.com today`,
		});

		await waitFor(() =>
			expect(mentionDids(currentValue(canvasElement))).toEqual([
				MIRA_DID,
				"did:web:example.com",
			]),
		);

		await expect(currentValue(canvasElement).text).toBe(
			"ask @Mira or @did:web:example.com today",
		);
	},
};

export const DidMentionEscapedAndInCode: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard(`\\@${MIRA_DID} \` @${MIRA_DID}\` `);

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe(
				`@${MIRA_DID}  @${MIRA_DID}`,
			),
		);

		await expect(editor.querySelector("[data-mention-type]")).toBeNull();
		await expect(mentionDids(currentValue(canvasElement))).toEqual([]);
	},
};

const pickEscaped = async (
	canvasElement: HTMLElement,
	typed: string,
	option: RegExp,
) => {
	const canvas = within(canvasElement);

	await userEvent.click(field(canvasElement));
	await userEvent.keyboard(typed);
	await userEvent.click(await canvas.findByRole("option", { name: option }));

	await waitFor(() =>
		expect(canvas.queryByRole("listbox", { name: "Suggestions" })).toBeNull(),
	);
};

export const EscapeMemberId: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		await pickEscaped(canvasElement, "id \\@Lou", /Lou/);

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe("id did:plc:lou"),
		);

		await expect(currentValue(canvasElement).facets).toEqual([]);
	},
};

export const EscapeRoleId: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		await pickEscaped(canvasElement, "\\@mod", /Moderators/);

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe("3lkmods"),
		);
	},
};

export const EscapeBridgedId: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		await pickEscaped(canvasElement, "\\@nel", /Nelly/);

		await waitFor(() => expect(currentValue(canvasElement).text).toBe("123"));
	},
};

export const EscapeChannelUri: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		await pickEscaped(canvasElement, "\\#gen", /general/);

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe(GENERAL_URI),
		);

		await expect(currentValue(canvasElement).facets).toEqual([]);
	},
};

export const EscapeEmojiShortcode: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await pickEscaped(canvasElement, "\\:wav", /:wave:/);
		await expect(editor).toHaveTextContent("\\:wave:");
		await userEvent.keyboard(" \\:tada:");

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe(":wave: :tada:"),
		);

		await expect(featureTypes(currentValue(canvasElement))).toEqual([
			"literalShortcode",
			"literalShortcode",
		]);
	},
};

const chipFor = (editor: HTMLElement, type: string) => {
	return editor.querySelector(`[data-mention-type='${type}']`);
};

export const PastedChannelLink: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		pasteInto(editor, { "text/plain": CHANNEL_LINK });

		await waitFor(() =>
			expect(chipFor(editor, "channel")).toHaveTextContent("#general"),
		);

		await waitFor(() =>
			expect(featureTypes(currentValue(canvasElement))).toEqual(["channel"]),
		);
	},
};

export const PastedThreadLink: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		pasteInto(editor, { "text/plain": THREAD_LINK });

		await waitFor(() =>
			expect(chipFor(editor, "channel")).toHaveTextContent("general›#Plans"),
		);

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe("#Plans"),
		);

		await expect(currentValue(canvasElement).facets[0]?.features).toEqual([
			{ $type: "social.colibri.beta.richtext.facet#link", uri: THREAD_LINK },
		]);
	},
};

export const PastedMessageLink: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		pasteInto(editor, { "text/plain": MESSAGE_LINK });

		await waitFor(() =>
			expect(chipFor(editor, "link")).toHaveTextContent("#general›Message"),
		);

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe(MESSAGE_LINK),
		);

		await expect(featureTypes(currentValue(canvasElement))).toEqual(["link"]);
	},
};

export const PastedPackLink: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		pasteInto(editor, { "text/plain": PACK_LINK });

		await waitFor(() =>
			expect(chipFor(editor, "link")).toHaveTextContent("Owls"),
		);

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe(PACK_LINK),
		);
	},
};

export const PlainPastedLinkStaysText: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);

		editor.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "V",
				shiftKey: true,
				metaKey: true,
				bubbles: true,
			}),
		);

		pasteInto(editor, { "text/plain": `${MESSAGE_LINK} ` });

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe(MESSAGE_LINK),
		);

		await expect(editor.querySelector("[data-mention-type]")).toBeNull();
	},
};

export const TypedLinkChip: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await userEvent.click(editor);
		await userEvent.keyboard(`see ${MESSAGE_LINK}`);
		await expect(chipFor(editor, "link")).toBeNull();
		await userEvent.keyboard(" ");

		await waitFor(() =>
			expect(chipFor(editor, "link")).toHaveTextContent("Message"),
		);

		await waitFor(() =>
			expect(currentValue(canvasElement).text).toBe(`see ${MESSAGE_LINK}`),
		);
	},
};

const linkFacet = (text: string, uri: string): ColibriRichTextFacet => {
	const byteStart = new TextEncoder().encode(
		text.slice(0, text.indexOf(uri)),
	).length;

	return {
		index: {
			byteStart,
			byteEnd: byteStart + new TextEncoder().encode(uri).length,
		},
		features: [
			{
				$type: "social.colibri.beta.richtext.facet#link",
				uri: uri as `${string}:${string}`,
			},
		],
	};
};

const SAVED_LINKS = `${CHANNEL_LINK} ${MESSAGE_LINK} ${PACK_LINK}`;

export const EditMessageWithLinks: Story = {
	render: () => (
		<Harness
			platform="desktop"
			initialValue={{
				text: SAVED_LINKS,
				facets: [CHANNEL_LINK, MESSAGE_LINK, PACK_LINK].map((uri) =>
					linkFacet(SAVED_LINKS, uri),
				),
			}}
		/>
	),
	play: async ({ canvasElement }) => {
		const editor = field(canvasElement);

		await waitFor(() =>
			expect(chipFor(editor, "channel")).toHaveTextContent("#general"),
		);

		const links = editor.querySelectorAll("[data-mention-type='link']");

		await expect(links).toHaveLength(2);
		await expect(links[0]).toHaveTextContent("Message");
		await expect(links[1]).toHaveTextContent("Owls");
	},
};

export const Playground: Story = {
	render: () => <Harness platform="desktop" />,
};
