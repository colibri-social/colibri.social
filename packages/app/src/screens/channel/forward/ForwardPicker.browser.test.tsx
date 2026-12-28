import type {
	ChannelView,
	CommunityView,
	MemberView,
	MessageView,
	RoleView,
	SpaceRef,
	ThreadView,
} from "@colibri-social/sdk";
import { toastState } from "@colibri-social/ui";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { expectNoLayoutIssues } from "../../../../../ui/src/foundations/layout-test";
import { DataContext, type DataStore } from "../../../data/store";
import {
	createForwardPicker,
	type ForwardPickerOptions,
} from "./ForwardPicker";
import { type ForwardTarget, forwardChannelList } from "./forward-targets";

const TEXT = "social.colibri.beta.channel.text";
const VOICE = "social.colibri.beta.channel.voice";
const THREAD = "social.colibri.beta.channel.thread";

const ref = (did: string, skey: string, type = TEXT) => {
	return `at://${did}/space/${type}/${skey}` as SpaceRef;
};

const community = (did: string, name: string) => {
	return {
		did,
		name,
		handle: `${did.slice(8)}.test`,
		viewer: { isMember: true, isOwner: false, permissions: ["message.attach"] },
	} as unknown as CommunityView;
};

const channel = (
	did: string,
	skey: string,
	name: string,
	extra: { type?: string; canPost?: boolean; visibleToRoles?: string[] } = {},
) => {
	return {
		space: ref(did, skey, extra.type ?? TEXT),
		type: extra.type ?? TEXT,
		name,
		...(extra.visibleToRoles
			? {
					private: true,
					permissionOverrides: [
						{ role: "everyone", allow: [], deny: ["channel.view"] },
						...extra.visibleToRoles.map((rkey) => ({
							role: rkey,
							allow: ["channel.view"],
							deny: [],
						})),
					],
				}
			: {}),
		viewer: { canRead: true, canPost: extra.canPost ?? true },
	} as unknown as ChannelView;
};

const hq = community("did:plc:hq", "Colibri HQ");
const owls = community("did:plc:owls", "Night Owls Art Club");

const LONG_NAME =
	"a-channel-with-an-extremely-long-name-that-keeps-going-and-going-forever";

const channels: Record<string, ChannelView[]> = {
	"did:plc:hq": [
		channel("did:plc:hq", "general", "general"),
		channel("did:plc:hq", "design", "design", { visibleToRoles: ["core"] }),
		channel("did:plc:hq", "lounge", "Lounge", { type: VOICE }),
		channel("did:plc:hq", "announcements", "announcements", {
			canPost: false,
		}),
		channel("did:plc:hq", "long", LONG_NAME),
	],
	"did:plc:owls": [channel("did:plc:owls", "showcase", "showcase")],
};

const member = (did: string, name: string, roles: string[] = []) => {
	return {
		actor: { did, handle: `${name.toLowerCase()}.test`, displayName: name },
		roles,
	} as unknown as MemberView;
};

const members: Record<string, MemberView[]> = {
	"did:plc:hq": [
		member("did:plc:lena", "Lena", ["core"]),
		member("did:plc:mo", "Mo"),
	],
	"did:plc:owls": [
		member("did:plc:lena", "Lena"),
		member("did:plc:sam", "Sam"),
	],
};

const role = (rkey: string, name: string) => {
	return { rkey, name, mentionable: true } as unknown as RoleView;
};

const roles: Record<string, RoleView[]> = {
	"did:plc:hq": [
		role("core", "Core"),
		role("mods", "Moderators"),
		{
			rkey: "everyone",
			name: "Members",
			permissions: ["channel.view"],
			position: 0,
			default: true,
		} as RoleView,
	],
	"did:plc:owls": [role("artists", "Artists")],
};

const PARTY = "at://did:plc:hq/social.colibri.beta.emoji/party";
const HOOT = "at://did:plc:owls/social.colibri.beta.emoji/hoot";

const customEmoji = [
	{ id: PARTY, name: "party", src: "data:image/png;base64,AA==" },
	{ id: HOOT, name: "parrot_hoot", src: "data:image/png;base64,AA==" },
];

const hoursAgo = (hours: number) => {
	return new Date(Date.now() - hours * 3_600_000).toISOString();
};

const thread = (
	channelSkey: string,
	skey: string,
	name: string,
	extra: { hours?: number; canPost?: boolean; closed?: boolean } = {},
) => {
	return {
		space: ref("did:plc:hq", skey, THREAD),
		channel: ref("did:plc:hq", channelSkey),
		name,
		lastActivityAt: hoursAgo(extra.hours ?? 1),
		...(extra.closed ? { closedAt: hoursAgo(0) } : {}),
		viewer: { canPost: extra.canPost ?? true },
	} as unknown as ThreadView;
};

const threads: Record<string, ThreadView[]> = {
	[ref("did:plc:hq", "general")]: [
		thread("general", "launch", "Launch checklist", { hours: 2 }),
	],
	[ref("did:plc:hq", "design")]: [
		thread("design", "icons", "Icon review", { hours: 30 }),
		thread("design", "old", "Old plans", { closed: true }),
		thread("design", "release", "Release prep", { hours: 3 }),
		thread("design", "locked", "Locked notes", { canPost: false }),
	],
};

const SHOWCASE = ref("did:plc:owls", "showcase");

threads[SHOWCASE] = [
	{
		space: ref("did:plc:owls", "sketch", THREAD),
		channel: SHOWCASE,
		name: "Sketch swap",
		lastActivityAt: hoursAgo(5),
		viewer: { canPost: true },
	} as unknown as ThreadView,
];

const BROKEN = ref("did:plc:hq", "long");

let dispose: (() => void) | undefined;
let host: HTMLDivElement | undefined;

afterEach(() => {
	dispose?.();
	host?.remove();

	for (const node of document.querySelectorAll("[role=dialog]")) {
		node.closest("body > div")?.remove();
	}
});

const frames = (count = 3) => {
	return new Promise<void>((resolve) => {
		const step = (left: number) => {
			return left <= 0
				? resolve()
				: requestAnimationFrame(() => step(left - 1));
		};

		step(count);
	});
};

const until = async (check: () => boolean, timeout = 3000) => {
	const start = performance.now();

	while (!check()) {
		if (performance.now() - start > timeout) throw new Error("Timed out");

		await frames(1);
	}
};

type Mounted = { retry: ReturnType<typeof vi.fn>; threadLists: SpaceRef[] };

const mount = (
	forwardMessage: (input: unknown) => Promise<MessageView>,
	options: ForwardPickerOptions = {},
	from: { channel: SpaceRef; parent?: SpaceRef } = {
		channel: ref("did:plc:hq", "general"),
	},
	cached: readonly SpaceRef[] = [],
	original?: MessageView,
): Mounted => {
	const retry = vi.fn();
	const threadLists: SpaceRef[] = [];

	host = document.createElement("div");
	document.body.append(host);

	const store = {
		communities: { value: () => [hq, owls], loading: () => false },
		space: (space: CommunityView) => ({
			channels: { value: () => channels[space.did], loading: () => false },
			categories: { value: () => [], loading: () => false },
			members: { value: () => members[space.did], loading: () => false },
			roles: { value: () => roles[space.did], loading: () => false },
		}),
		presenceOf: () => undefined,
		preferences: {
			composer: () => ({ emojiUsage: {}, skinTone: 0 }),
			recordEmoji: vi.fn(),
			setSkinTone: vi.fn(),
			isBlocked: () => false,
		},
		threadsOf: (channel: SpaceRef) => {
			if (!threadLists.includes(channel)) threadLists.push(channel);

			const broken = channel === BROKEN;

			return {
				value: () => (broken ? undefined : (threads[channel] ?? [])),
				loading: () => false,
				error: () => (broken ? new Error("offline") : undefined),
				retry,
			};
		},
		cachedThreads: (channel: SpaceRef) =>
			cached.includes(channel) ? threads[channel] : undefined,
		forward: forwardMessage,
		emoji: {
			withFacets: (_community: string, text: string, facets: unknown[]) => ({
				text,
				facets: [...facets],
			}),
			allows: (space: string, uri: string) =>
				space === "did:plc:hq" || uri.startsWith(`at://${space}/`),
			search: (_space: string, query: string) =>
				customEmoji.filter((emoji) => emoji.name.includes(query)),
			find: (_space: string, name: string) =>
				customEmoji.find((emoji) => emoji.name === name),
			resolve: () => undefined,
			lookup: () => undefined,
			suggestion: (emoji: unknown) => emoji,
			packs: () => [{ id: "pack", name: "Pack", emojis: customEmoji }],
		},
		peekMessage: (channel: SpaceRef, rkey: string) =>
			original && channel === from.channel && rkey === "3abc"
				? original
				: undefined,
	} as unknown as DataStore;

	const picker = createForwardPicker(options);

	dispose = render(
		() => (
			<DataContext.Provider value={store}>
				<picker.Sheet />
			</DataContext.Provider>
		),
		host,
	);

	picker.open({
		...from,
		rkey: "3abc",
		preview: "Heads up: the beta API moved",
	});

	return { retry, threadLists };
};

const dialog = () => {
	return document.querySelector<HTMLElement>(
		'[role="dialog"][data-full-screen-sheet]',
	) as HTMLElement;
};

const rowFor = (name: string) => {
	return (
		[...dialog().querySelectorAll<HTMLElement>("[data-forward-channel]")]
			.find((element) => element.textContent === name)
			?.closest<HTMLElement>("div") ?? undefined
	);
};

const refFor = (name: string) => {
	return Object.values(channels)
		.flat()
		.find((entry) => entry.name === name)?.space;
};

const checkboxFor = (name: string) => {
	return (
		[...dialog().querySelectorAll<HTMLElement>("[data-forward-channel]")]
			.find((element) => element.textContent === name)
			?.closest("[data-destination-main]")
			?.querySelector<HTMLInputElement>("input[type=checkbox]") ?? undefined
	);
};

const isChecked = (name: string) => {
	return checkboxFor(name)?.checked === true;
};

const threadRefFor = (name: string) => {
	return Object.values(threads)
		.flat()
		.find((entry) => entry.name === name)?.space;
};

const threadCheckbox = (name: string) => {
	return (
		dialog().querySelector<HTMLInputElement>(
			`input[type=checkbox][value="${threadRefFor(name)}"]`,
		) ?? undefined
	);
};

const channelNames = () => {
	return [...dialog().querySelectorAll("[data-forward-channel]")].map(
		(element) => element.textContent,
	);
};

const threadNames = () => {
	return [...dialog().querySelectorAll("[data-forward-thread]")].map(
		(element) => element.textContent,
	);
};

const expandThreads = async (name: string) => {
	const toggle = dialog().querySelector<HTMLButtonElement>(
		`button[aria-label="Threads in #${name}"]`,
	);

	if (!toggle) throw new Error(`No thread toggle for ${name}`);

	toggle.click();
	await frames();
};

const groupOf = (name: string) => {
	return checkboxFor(name)?.closest<HTMLElement>("[data-destination-channel]");
};

const forwardButton = () => {
	return dialog()
		.querySelector("[data-forward-submit]")
		?.closest("button") as HTMLButtonElement;
};

const type = (input: HTMLInputElement, value: string) => {
	input.value = value;
	input.dispatchEvent(new InputEvent("input", { bubbles: true }));
};

const select = async (name: string) => {
	const input = checkboxFor(name);

	if (!input) throw new Error(`No checkbox for ${name}`);

	input.click();
	await frames();
};

const selectThread = async (name: string) => {
	const input = threadCheckbox(name);

	if (!input) throw new Error(`No checkbox for ${name}`);

	input.click();
	await frames();
};

const noteEditor = () => {
	return dialog().querySelector<HTMLElement>(
		"[data-forward-note] [contenteditable]",
	) as HTMLElement;
};

const typeNote = async (text: string) => {
	await userEvent.click(noteEditor());
	await userEvent.keyboard(text);
	await frames();
};

const options = (kind: string) => {
	return [
		...dialog().querySelectorAll<HTMLElement>(
			`[data-suggestion-kind="${kind}"]`,
		),
	].map((element) => element.textContent ?? "");
};

const suggestedNames = async (trigger: string, kind: string) => {
	await typeNote(trigger);

	const names = options(kind);

	await userEvent.keyboard("{Escape}");

	for (const _ of trigger) await userEvent.keyboard("{Backspace}");

	await frames();

	return names;
};

const pick = async (trigger: string, kind: string, name: string) => {
	await typeNote(trigger);

	const option = [
		...dialog().querySelectorAll<HTMLElement>(
			`[data-suggestion-kind="${kind}"]`,
		),
	].find((element) => element.textContent?.includes(name));

	if (!option) throw new Error(`No ${kind} suggestion for ${name}`);

	option.click();
	await frames();
};

const problem = () => {
	return dialog().querySelector<HTMLElement>("[data-forward-note-problem]");
};

const insideBox = (inner: DOMRect, outer: DOMRect) => {
	return (
		inner.left >= outer.left - 0.5 &&
		inner.right <= outer.right + 0.5 &&
		inner.right <= document.documentElement.clientWidth + 0.5
	);
};

describe("forward picker", () => {
	it("lists only channels you can post in, grouped by Space", async () => {
		mount(vi.fn());
		await until(() => !!dialog());
		await frames(6);

		expect(channelNames()).toEqual([
			"general",
			"design",
			"Lounge",
			LONG_NAME,
			"showcase",
		]);

		expect(dialog().textContent).toContain("Current channel");
		expect(checkboxFor("general")?.disabled).toBe(true);
	});

	it("lists open threads you can post in under their channel, newest first", async () => {
		mount(vi.fn());
		await until(() => !!dialog());
		await frames(6);
		expect(threadNames()).toEqual(["Launch checklist"]);
		expect(threadCheckbox("Launch checklist")?.disabled).toBe(false);
		await expandThreads("design");

		expect(threadNames()).toEqual([
			"Launch checklist",
			"Release prep",
			"Icon review",
		]);

		const release = threadCheckbox("Release prep")?.closest("div");

		expect(release?.textContent).toContain("3h");
	});

	it("loads thread lists for opened channels and searches only the current Space", async () => {
		const mounted = mount(vi.fn());

		await until(() => !!dialog());
		await frames(6);
		expect(mounted.threadLists).toEqual([ref("did:plc:hq", "general")]);

		const search = dialog().querySelector<HTMLInputElement>(
			'input[aria-label="Search channels and threads"]',
		) as HTMLInputElement;

		type(search, "sketch");
		await frames();
		expect(mounted.threadLists).toContain(ref("did:plc:hq", "design"));
		expect(mounted.threadLists).not.toContain(SHOWCASE);
		expect(threadNames()).toEqual([]);
		type(search, "");
		await frames();
		await expandThreads("showcase");
		expect(mounted.threadLists).toContain(SHOWCASE);
		expect(threadNames()).toContain("Sketch swap");
	});

	it("searches thread lists already loaded in other Spaces", async () => {
		const mounted = mount(
			vi.fn(),
			{},
			{ channel: ref("did:plc:hq", "general") },
			[SHOWCASE],
		);

		await until(() => !!dialog());

		const search = dialog().querySelector<HTMLInputElement>(
			'input[aria-label="Search channels and threads"]',
		) as HTMLInputElement;

		type(search, "sketch");
		await frames();
		expect(channelNames()).toEqual(["showcase"]);
		expect(threadNames()).toEqual(["Sketch swap"]);
		expect(mounted.threadLists).not.toContain(SHOWCASE);
	});

	it("matches thread names and opens their channel", async () => {
		mount(vi.fn());
		await until(() => !!dialog());

		const search = dialog().querySelector<HTMLInputElement>(
			'input[aria-label="Search channels and threads"]',
		) as HTMLInputElement;

		type(search, "release");
		await frames();
		expect(channelNames()).toEqual(["design"]);
		expect(threadNames()).toEqual(["Release prep"]);
		expect(groupOf("design")?.hasAttribute("data-expanded")).toBe(true);
		type(search, "locked");
		await frames();
		expect(channelNames()).toEqual([]);
		expect(dialog().textContent).toContain("Nothing matches your search.");
	});

	it("marks the current thread and keeps its channel selectable", async () => {
		mount(
			vi.fn(),
			{},
			{
				channel: threadRefFor("Release prep") as SpaceRef,
				parent: ref("did:plc:hq", "design"),
			},
		);

		await until(() => !!dialog());
		await frames(6);
		expect(groupOf("design")?.hasAttribute("data-expanded")).toBe(true);
		expect(threadCheckbox("Release prep")?.disabled).toBe(true);

		expect(
			threadCheckbox("Release prep")?.closest("div")?.textContent,
		).toContain("Current thread");

		expect(checkboxFor("design")?.disabled).toBe(false);
		expect(checkboxFor("general")?.disabled).toBe(false);
	});

	it("forwards into a thread and opens it from the toast", async () => {
		const forwardMessage = vi.fn(async () => ({}) as MessageView);
		const onOpen = vi.fn();

		mount(forwardMessage, { onOpen });
		await until(() => !!dialog());
		await expandThreads("design");
		await selectThread("Release prep");
		expect(forwardButton().textContent?.trim()).toBe("Send");
		await select("showcase");
		expect(forwardButton().textContent?.trim()).toBe("Send (2)");
		await select("showcase");
		forwardButton().click();
		await until(() => !dialog());

		expect(forwardMessage).toHaveBeenCalledWith({
			from: ref("did:plc:hq", "general"),
			rkey: "3abc",
			to: threadRefFor("Release prep"),
		});

		const sent = toastState.toasts
			.filter((entry) => entry.title === "Forwarded to Release prep")
			.at(-1);

		expect(sent?.action?.label).toBe("View");
		sent?.action?.onClick?.(new MouseEvent("click"));

		expect(onOpen).toHaveBeenCalledWith({
			space: "did:plc:hq",
			channel: "design",
			channelType: TEXT,
			thread: "release",
		});
	});

	it("offers a retry when a thread list fails to load", async () => {
		const mounted = mount(vi.fn());

		await until(() => !!dialog());
		await expandThreads(LONG_NAME);

		const row = [...dialog().querySelectorAll("button")].find(
			(button) => button.textContent === "Couldn't load threads. Try again",
		);

		expect(row).toBeTruthy();
		mounted.retry.mockClear();
		row?.click();
		expect(mounted.retry).toHaveBeenCalledTimes(1);
	});

	it("filters across Spaces", async () => {
		mount(vi.fn());
		await until(() => !!dialog());

		const search = dialog().querySelector<HTMLInputElement>(
			'input[aria-label="Search channels and threads"], input[type=search]',
		) as HTMLInputElement;

		type(search, "show");
		await frames();
		expect(channelNames()).toEqual(["showcase"]);
		type(search, "#des");
		await frames();
		expect(channelNames()).toEqual(["design"]);
		type(search, "owls");
		await frames();
		expect(channelNames()).toEqual(["showcase"]);
	});

	it("forwards with the right refs and note", async () => {
		const forwardMessage = vi.fn(async () => ({}) as MessageView);
		const onOpen = vi.fn();

		mount(forwardMessage, { onOpen });
		await until(() => !!dialog());
		expect(forwardButton().disabled).toBe(true);
		await select("showcase");
		await typeNote("look at this ");
		forwardButton().click();
		await until(() => forwardMessage.mock.calls.length === 1);

		expect(forwardMessage).toHaveBeenCalledWith({
			from: ref("did:plc:hq", "general"),
			rkey: "3abc",
			to: ref("did:plc:owls", "showcase"),
			text: "look at this",
		});
	});

	it("links a URL in the note like a sent message", async () => {
		const forwardMessage = vi.fn(async () => ({}) as MessageView);

		mount(forwardMessage);
		await until(() => !!dialog());
		await select("showcase");
		await typeNote("see https://colibri.social/docs for more");
		forwardButton().click();
		await until(() => forwardMessage.mock.calls.length === 1);

		const [input] = forwardMessage.mock.calls[0] as unknown as [
			{ text: string; facets: unknown[] },
		];

		expect(input.text).toBe("see https://colibri.social/docs for more");

		expect(input.facets).toEqual([
			expect.objectContaining({
				index: expect.objectContaining({ byteStart: 4, byteEnd: 31 }),
				features: [
					expect.objectContaining({
						$type: "social.colibri.beta.richtext.facet#link",
						uri: "https://colibri.social/docs",
					}),
				],
			}),
		]);
	});

	it("offers only people who can read every chosen destination", async () => {
		mount(vi.fn());
		await until(() => !!dialog());
		await select(LONG_NAME);

		const all = await suggestedNames("@", "member");

		expect(all.some((name) => name.includes("Lena"))).toBe(true);
		expect(all.some((name) => name.includes("Mo"))).toBe(true);
		await select("showcase");

		const shared = await suggestedNames("@", "member");

		expect(shared.some((name) => name.includes("Lena"))).toBe(true);
		expect(shared.some((name) => name.includes("Mo"))).toBe(false);
		expect(shared.some((name) => name.includes("Sam"))).toBe(false);
		await select(LONG_NAME);
		await select("design");

		const readers = await suggestedNames("@", "member");

		expect(readers.some((name) => name.includes("Lena"))).toBe(true);
		expect(readers.some((name) => name.includes("Sam"))).toBe(false);
	});

	it("blocks sending while a mention can't reach every destination", async () => {
		const forwardMessage = vi.fn(async () => ({}) as MessageView);

		mount(forwardMessage);
		await until(() => !!dialog());
		await select(LONG_NAME);
		await pick("@Mo", "member", "Mo");
		expect(problem()).toBeNull();
		expect(forwardButton().disabled).toBe(false);
		await select("showcase");

		expect(problem()?.textContent).toBe(
			"@Mo isn't in Night Owls Art Club. Remove the mention to forward this.",
		);

		expect(forwardButton().disabled).toBe(true);
		await select("showcase");
		expect(problem()).toBeNull();
		expect(forwardButton().disabled).toBe(false);
		await select("design");

		expect(problem()?.textContent).toBe(
			"@Mo can't see #design. Remove the mention to forward this.",
		);

		await userEvent.click(noteEditor());
		await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}{Backspace}");
		await frames();
		expect(problem()).toBeNull();
		expect(forwardButton().disabled).toBe(false);
	});

	it("offers roles and channels only inside one Space", async () => {
		mount(vi.fn());
		await until(() => !!dialog());
		await select(LONG_NAME);
		expect(await suggestedNames("@", "role")).toEqual(["@Core", "@Moderators"]);
		expect(await suggestedNames("#", "channel")).toContain("design");
		await select("showcase");
		expect(await suggestedNames("@", "role")).toEqual([]);
		expect(await suggestedNames("#", "channel")).toEqual([]);
		await select(LONG_NAME);
		expect(await suggestedNames("@", "role")).toEqual(["@Artists"]);
		expect(await suggestedNames("#", "channel")).toEqual(["showcase"]);
	});

	it("blocks a role mention once destinations span several Spaces", async () => {
		mount(vi.fn());
		await until(() => !!dialog());
		await select(LONG_NAME);
		await pick("@Mod", "role", "Moderators");
		expect(problem()).toBeNull();
		await select("showcase");
		expect(problem()?.dataset.forwardNoteProblem).toBe("role");

		expect(problem()?.textContent).toBe(
			"@Moderators only works when you forward to one Space. Remove the mention to forward this.",
		);

		expect(forwardButton().disabled).toBe(true);
	});

	it("offers only custom emoji every destination's Space allows", async () => {
		mount(vi.fn());
		await until(() => !!dialog());
		await select(LONG_NAME);

		const both = await suggestedNames(":pa", "customEmoji");

		expect(both).toHaveLength(2);
		await select("showcase");

		const shared = await suggestedNames(":pa", "customEmoji");

		expect(shared).toHaveLength(1);
		expect(shared[0]).toContain("parrot_hoot");
	});

	it("keeps checked channels in place and counts them on the button", async () => {
		mount(vi.fn());
		await until(() => !!dialog());
		await frames(6);

		const before = channelNames();

		expect(forwardButton().textContent?.trim()).toBe("Send");
		await select("showcase");
		expect(forwardButton().textContent?.trim()).toBe("Send");
		await select("design");
		expect(channelNames()).toEqual(before);
		expect(forwardButton().textContent?.trim()).toBe("Send (2)");
		await select("showcase");
		expect(forwardButton().textContent?.trim()).toBe("Send");
		expect(isChecked("design")).toBe(true);
		expect(isChecked("showcase")).toBe(false);
	});

	it("sends one forward per checked channel", async () => {
		const forwardMessage = vi.fn(
			async (_input: unknown) => ({}) as MessageView,
		);

		mount(forwardMessage);
		await until(() => !!dialog());
		await select("showcase");
		await select("design");
		forwardButton().click();
		await until(() => !dialog());
		expect(forwardMessage).toHaveBeenCalledTimes(2);

		expect(forwardMessage.mock.calls.map(([input]) => input)).toEqual([
			{
				from: ref("did:plc:hq", "general"),
				rkey: "3abc",
				to: ref("did:plc:hq", "design"),
			},
			{
				from: ref("did:plc:hq", "general"),
				rkey: "3abc",
				to: ref("did:plc:owls", "showcase"),
			},
		]);
	});

	it("keeps only the failed channels selected after a partial failure", async () => {
		const forwardMessage = vi.fn(async (input: unknown) => {
			if ((input as { to: string }).to === refFor("design")) {
				throw new Error("nope");
			}

			return {} as MessageView;
		});

		mount(forwardMessage);
		await until(() => !!dialog());
		await select("design");
		await select("showcase");
		await select(LONG_NAME);
		forwardButton().click();
		await until(() => forwardMessage.mock.calls.length === 3);
		await until(() => !forwardButton().disabled);
		expect(dialog()).not.toBeNull();
		expect(isChecked("design")).toBe(true);
		expect(isChecked("showcase")).toBe(false);
		expect(isChecked(LONG_NAME)).toBe(false);
		expect(forwardButton().textContent?.trim()).toBe("Send");

		const failedRows = [
			...dialog().querySelectorAll<HTMLElement>("[data-forward-failed]"),
		];

		expect(failedRows).toHaveLength(1);
		expect(failedRows[0]?.textContent).toBe("Couldn't forward");
		forwardButton().click();
		await until(() => forwardMessage.mock.calls.length === 4);

		expect(forwardMessage.mock.calls[3]?.[0]).toMatchObject({
			to: refFor("design"),
		});
	});

	it("names forwarded channels and shortens long lists", () => {
		const targets = ["a", "b", "c", "d", "e"].map(
			(name) => ({ channel: { name } }) as unknown as ForwardTarget,
		);

		expect(forwardChannelList(targets.slice(0, 1))).toBe("#a");
		expect(forwardChannelList(targets.slice(0, 2))).toBe("#a and #b");
		expect(forwardChannelList(targets.slice(0, 3))).toBe("#a, #b, and #c");
		expect(forwardChannelList(targets)).toBe("#a, #b, and 3 more");
	});

	it("stays open when forwarding fails", async () => {
		const forwardMessage = vi.fn(async () => {
			throw new Error("nope");
		});

		mount(forwardMessage);
		await until(() => !!dialog());
		await select("design");
		forwardButton().click();
		await until(() => forwardMessage.mock.calls.length === 1);
		await frames(10);
		expect(dialog()).not.toBeNull();
		expect(forwardButton().disabled).toBe(false);
	});

	it("waits for a closing drawer before opening and then stays open", async () => {
		const blocker = document.createElement("div");

		blocker.setAttribute("role", "dialog");
		blocker.setAttribute("aria-label", "Message actions");
		document.body.append(blocker);
		mount(vi.fn());
		await frames(10);

		expect(
			document.querySelector('[role="dialog"][data-full-screen-sheet]'),
		).toBeNull();

		blocker.remove();

		await until(
			() => !!document.querySelector('[role="dialog"][data-full-screen-sheet]'),
		);

		await new Promise((resolve) => setTimeout(resolve, 600));

		expect(
			document.querySelector('[role="dialog"][data-full-screen-sheet]'),
		).not.toBeNull();
	});

	it("closes when swiped down from the header", async () => {
		mount(vi.fn());
		await until(() => !!dialog());
		await new Promise((resolve) => setTimeout(resolve, 500));

		const grab = dialog().querySelector(
			"[data-full-screen-sheet-grab]",
		) as HTMLElement;

		const box = grab.getBoundingClientRect();

		const send = (type: string, dy: number) => {
			return grab.dispatchEvent(
				new PointerEvent(type, {
					pointerId: 5,
					pointerType: "touch",
					isPrimary: true,
					clientX: box.left + box.width / 2,
					clientY: box.bottom - 8 + dy,
					bubbles: true,
				}),
			);
		};

		send("pointerdown", 0);

		for (const dy of [40, 90, 150]) {
			send("pointermove", dy);
			await new Promise((resolve) => setTimeout(resolve, 8));
		}

		send("pointerup", 150);

		await until(
			() => !document.querySelector('[role="dialog"][data-full-screen-sheet]'),
		);
	});

	it("previews the message with its author and attachments", async () => {
		const original = {
			rkey: "3abc",
			author: {
				did: "did:plc:ada",
				handle: "ada.test",
				displayName: "Ada Lovelace",
			},
			createdAt: hoursAgo(1),
			text: "Here are the new icon sketches for the release",
			attachments: [
				{
					url: "https://cdn.test/sketch.png",
					mimeType: "image/png",
					alt: "Icon sketch",
				},
				{ url: "https://cdn.test/notes.pdf", mimeType: "application/pdf" },
			],
		} as unknown as MessageView;

		mount(vi.fn(), {}, { channel: ref("did:plc:hq", "general") }, [], original);
		await until(() => !!dialog());

		const preview = dialog().querySelector(
			"[data-forward-preview]",
		) as HTMLElement;

		expect(
			preview.querySelector("[data-forward-preview-author]")?.textContent,
		).toBe("Ada Lovelace");

		expect(
			preview.querySelector("[data-forward-preview-text]")?.textContent,
		).toBe("Here are the new icon sketches for the release");

		expect(
			preview.querySelector("[data-forward-preview-summary]")?.textContent,
		).toBe("1 image · 1 file");

		expect(
			preview.querySelector<HTMLImageElement>(
				"[data-forward-preview-thumbnail] img",
			)?.alt,
		).toBe("Icon sketch");

		expect(preview.closest("[data-full-screen-sheet-footer]")).not.toBeNull();
	});

	it("renders the previewed message with its formatting", async () => {
		const original = {
			rkey: "3abc",
			author: { did: "did:plc:ada", handle: "ada.test" },
			createdAt: hoursAgo(1),
			text: "Ship it today",
			facets: [
				{
					index: { byteStart: 0, byteEnd: 4 },
					features: [{ $type: "social.colibri.beta.richtext.facet#bold" }],
				},
			],
			attachments: [],
		} as unknown as MessageView;

		mount(vi.fn(), {}, { channel: ref("did:plc:hq", "general") }, [], original);
		await until(() => !!dialog());

		const text = dialog().querySelector("[data-forward-preview-text]");

		expect(text?.querySelector('[data-facet-type="bold"]')?.textContent).toBe(
			"Ship",
		);

		expect(text?.textContent).toBe("Ship it today");
	});

	it("falls back to the preview text when the message isn't loaded", async () => {
		mount(vi.fn());
		await until(() => !!dialog());

		expect(
			dialog().querySelector("[data-forward-preview-text]")?.textContent,
		).toBe("Heads up: the beta API moved");
	});

	it("keeps buttons and long names inside the drawer", async () => {
		mount(vi.fn());
		await until(() => !!dialog());
		await new Promise((resolve) => setTimeout(resolve, 500));

		const box = dialog().getBoundingClientRect();

		for (const button of dialog().querySelectorAll("button")) {
			const rect = button.getBoundingClientRect();

			if (rect.width === 0) continue;

			expect(insideBox(rect, box)).toBe(true);
		}

		const long = [
			...dialog().querySelectorAll<HTMLElement>("[data-forward-channel]"),
		].find((element) => element.textContent === LONG_NAME) as HTMLElement;

		expect(insideBox(long.getBoundingClientRect(), box)).toBe(true);

		const actions = dialog().querySelector(
			"[data-forward-actions]",
		) as HTMLElement;

		expect(actions.scrollWidth).toBeLessThanOrEqual(actions.clientWidth + 1);
		expect(rowFor("general")).toBeTruthy();
		await expandThreads("design");
		await expectNoLayoutIssues(dialog());
	});
});
