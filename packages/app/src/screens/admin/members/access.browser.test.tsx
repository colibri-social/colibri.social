import "../../../app.css";
import { ColibriError } from "@colibri-social/lib";
import { render } from "solid-js/web";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { expectNoLayoutIssues } from "../../../../../ui/src/foundations/layout-test";
import { createMockSource, setLatency } from "../../../data/mock/source";
import { createDataStore, DataContext } from "../../../data/store";
import { Providers } from "../../../providers";
import { MobileShell } from "../../../shell/MobileShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d";
const PIXEL = "did:plc:pixelgardenspace5n7p9q";
const READERS = "did:plc:quietreadersclub6r8s2t";
const NIGHT = "did:plc:nightowlsartclub3e5f7g9h";

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const wait = (ms: number) => {
	return new Promise((resolve) => setTimeout(resolve, ms));
};

let stop: (() => void) | undefined;
let host: HTMLDivElement | undefined;
let originalPath = "/";

beforeEach(() => {
	originalPath = location.pathname + location.search;
});

afterEach(() => {
	stop?.();
	host?.remove();
	history.replaceState(null, "", originalPath);
});

const mount = async (
	path: string,
	prepare?: (source: ReturnType<typeof createMockSource>) => void,
) => {
	setLatency(0);
	history.replaceState(null, "", path);

	const source = createMockSource({ live: false });

	prepare?.(source);

	const store = createDataStore(source);

	host = document.createElement("div");
	host.style.cssText = "position:fixed;inset:0;width:402px;height:874px";
	document.body.append(host);

	stop = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<MobileShell />
				</Providers>
			</DataContext.Provider>
		),
		host,
	);

	await until(() => !store.communities.loading());

	return { store, source, root: host };
};

const buttonNamed = (scope: ParentNode, name: string | RegExp) => {
	return Array.from(scope.querySelectorAll<HTMLElement>("button")).find(
		(element) => {
			const label =
				element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "";

			return typeof name === "string" ? label === name : name.test(label);
		},
	);
};

const topPane = (root: HTMLElement) => {
	const top = Math.max(
		...Array.from(root.querySelectorAll<HTMLElement>("[data-pane-index]")).map(
			(element) => Number(element.dataset.paneIndex),
		),
	);

	return root.querySelector(`[data-pane-index="${top}"]`)
		?.lastElementChild as HTMLElement;
};

const dialog = () => {
	return document.querySelector<HTMLElement>(
		'[role="dialog"], [role="alertdialog"]',
	);
};

const typeInto = (
	input: HTMLInputElement | HTMLTextAreaElement,
	value: string,
) => {
	input.value = value;
	input.dispatchEvent(new InputEvent("input", { bubbles: true }));
	input.dispatchEvent(new Event("change", { bubbles: true }));
};

const holdRail = async (root: HTMLElement, name: string) => {
	await until(() =>
		Array.from(
			root.querySelectorAll<HTMLElement>("[data-space-rail] button"),
		).some((element) => element.textContent?.includes(name)),
	);

	await wait(400);

	const item = Array.from(
		root.querySelectorAll<HTMLElement>("[data-space-rail] button"),
	).find((element) => element.textContent?.includes(name)) as HTMLElement;

	item.dispatchEvent(
		new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
	);

	await until(() => !!dialog());
	await wait(400);
};

const itemNamed = (label: string) => {
	return Array.from(
		document.querySelectorAll<HTMLElement>('[role="menuitem"], button'),
	).find((element) => element.textContent?.trim() === label);
};

const confirmDialog = () => {
	return (
		document.querySelector<HTMLElement>('[role="alertdialog"]') ??
		Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).at(-1)
	);
};

const pressConfirm = async (label: string) => {
	await until(() => !!confirmDialog()?.textContent?.includes("?"));
	await wait(300);
	buttonNamed(confirmDialog() as HTMLElement, label)?.click();
};

describe("members page", () => {
	it("offers another try when the members don't load", async () => {
		let refused = true;

		const { root } = await mount(`/app/c/${HQ}/manage/members`, (source) => {
			const { listMembers } = source;

			source.listMembers = async (community, paging) => {
				if (refused) throw new ColibriError({ code: "NetworkFailed" });

				return listMembers(community, paging);
			};
		});

		await until(
			() => !!topPane(root).textContent?.includes("Couldn't load members"),
		);

		await wait(400);
		await expectNoLayoutIssues(topPane(root));
		refused = false;
		buttonNamed(topPane(root), "Try again")?.click();

		await until(
			() =>
				!!topPane(root).querySelector("button[data-member-action-row]") &&
				!topPane(root).textContent?.includes("Couldn't load members"),
		);
	});

	it("counts pending join requests and follows changes from other devices", async () => {
		const { root, source } = await mount(`/app/c/${HQ}`);

		const header = () => {
			return buttonNamed(root, /Space options/);
		};

		await until(
			() => !!header()?.getAttribute("aria-label")?.includes("2 pending"),
		);

		const [first] = await source.listApplications({ community: HQ });

		if (!first) throw new Error("fixtures missing");

		await source.dismissApplication({
			community: HQ,
			subject: first.actor.did,
		});

		await until(
			() => !!header()?.getAttribute("aria-label")?.includes("1 pending"),
		);

		const [second] = await source.listApplications({ community: HQ });

		if (!second) throw new Error("fixtures missing");

		await source.approveApplication({
			community: HQ,
			subject: second.actor.did,
		});

		await until(
			() => !header()?.getAttribute("aria-label")?.includes("pending"),
		);
	});

	it("shows no join request count without approval rights", async () => {
		const calls: string[] = [];

		const { root } = await mount(`/app/c/${NIGHT}`, (source) => {
			const original = source.listApplications;

			source.listApplications = (input) => {
				calls.push(input.community);

				return original(input);
			};
		});

		await until(() => !!buttonNamed(root, /Space options/));
		await wait(200);

		const label = buttonNamed(root, /Space options/)?.getAttribute(
			"aria-label",
		);

		expect(label).not.toContain("pending");
		expect(calls).toEqual([]);
	});

	it("reviews join requests, searches members and unbans", async () => {
		const { root, store } = await mount(`/app/c/${HQ}/manage/members`);

		await until(() => !!buttonNamed(root, /^Approve /));

		const pane = topPane(root);

		expect(pane.textContent).toContain("Join requests");
		expect(pane.textContent).toContain("Banned users");
		await expectNoLayoutIssues(pane);

		const approvals = Array.from(pane.querySelectorAll("button")).filter((b) =>
			(b.getAttribute("aria-label") ?? "").startsWith("Approve "),
		);

		const before = approvals.length;

		const did = approvals[0]
			?.closest("[data-member-action-row]")
			?.getAttribute("data-member-action-row");

		approvals[0]?.click();

		await until(
			() =>
				Array.from(topPane(root).querySelectorAll("button")).filter((b) =>
					(b.getAttribute("aria-label") ?? "").startsWith("Approve "),
				).length ===
				before - 1,
		);

		const community = store.spaceByKey(HQ);

		await until(
			() =>
				!!community &&
				!!store
					.space(community)
					.members.value()
					?.some((member) => member.actor.did === did),
		);

		const search = pane.querySelector<HTMLInputElement>('input[type="search"]');

		expect(search).not.toBeNull();
		typeInto(search as HTMLInputElement, "zzzz-nobody");

		await until(
			() => !!topPane(root).textContent?.includes("No members match"),
		);

		typeInto(search as HTMLInputElement, "mira");

		await until(
			() =>
				!!topPane(root).querySelector<HTMLElement>(
					"button[data-member-action-row]",
				),
		);

		topPane(root)
			.querySelector<HTMLElement>("button[data-member-action-row]")
			?.click();

		await until(() => !!dialog());
		await wait(400);

		document.dispatchEvent(
			new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
		);

		await until(() => !dialog());

		const unban = buttonNamed(topPane(root), /^Unban /) as HTMLElement;

		const banned = (unban.getAttribute("aria-label") ?? "").replace(
			"Unban ",
			"",
		);

		unban.click();
		await pressConfirm("Unban");
		await until(() => !buttonNamed(topPane(root), `Unban ${banned}`));
	});

	it("stacks each request's handle above its request time", async () => {
		const { root } = await mount(`/app/c/${HQ}/manage/members`);

		await until(() => !!buttonNamed(root, /^Approve /));

		const pane = topPane(root);

		const rows = Array.from(
			pane.querySelectorAll<HTMLElement>("[data-member-action-row]"),
		).filter((row) => !!row.querySelector("[data-member-action-detail]"));

		expect(rows.length).toBeGreaterThan(0);

		for (const row of rows) {
			const handle = row.querySelector<HTMLElement>(
				"[data-member-action-handle]",
			) as HTMLElement;

			const detail = row.querySelector<HTMLElement>(
				"[data-member-action-detail]",
			) as HTMLElement;

			expect(detail.textContent).toMatch(/^Requested /);
			expect(handle.scrollWidth).toBeLessThanOrEqual(handle.clientWidth);
			expect(detail.scrollWidth).toBeLessThanOrEqual(detail.clientWidth);

			expect(detail.getBoundingClientRect().top).toBeGreaterThanOrEqual(
				handle.getBoundingClientRect().bottom - 1,
			);
		}

		await expectNoLayoutIssues(pane);
	});

	it("caps the member list and points to search", async () => {
		const { root } = await mount(
			`/app/c/did:plc:nightowlsartclub3e5f7g9h/manage/members`,
		);

		await until(() => !!root.querySelector("[data-member-limit]"));

		const rows = topPane(root).querySelectorAll(
			"button[data-member-action-row]",
		);

		expect(rows.length).toBe(50);
	});
});

describe("invite links", () => {
	it("lists invite cards and deletes one from its menu", async () => {
		const { root } = await mount(`/app/c/${HQ}/manage/invites`);

		await until(() => !!buttonNamed(root, "More actions for invite Rk7mQ2xa"));

		const pane = topPane(root);

		expect(
			pane.querySelectorAll("[data-invite-state]").length,
		).toBeGreaterThanOrEqual(3);

		await expectNoLayoutIssues(pane);
		buttonNamed(pane, "More actions for invite Rk7mQ2xa")?.click();
		await until(() => !!itemNamed("Delete invite link"));
		await wait(300);
		itemNamed("Delete invite link")?.click();
		await pressConfirm("Delete invite link");

		await until(
			() => !buttonNamed(topPane(root), "More actions for invite Rk7mQ2xa"),
		);
	});

	const openInviteDrawer = async (root: HTMLElement) => {
		await holdRail(root, "Colibri HQ");

		const invite =
			buttonNamed(dialog() as HTMLElement, "Invite") ??
			buttonNamed(dialog() as HTMLElement, "Invite people");

		invite?.click();

		await until(
			() =>
				!!document.querySelector("[data-invite-drawer] [data-invite-settings]"),
		);

		await wait(400);

		return document.querySelector("[data-invite-drawer]") as HTMLElement;
	};

	it("creates a link from the Space menu after choosing the options", async () => {
		let created = 0;

		const { root } = await mount(`/app/c/${HQ}`, (source) => {
			const original = source.createInvitation;

			source.createInvitation = (input) => {
				created += 1;

				return original(input);
			};
		});

		const drawer = await openInviteDrawer(root);

		expect(created).toBe(0);
		expect(dialog()?.textContent).toContain("Create invite link");
		expect(drawer.textContent).toContain("Expires after");
		expect(drawer.textContent).toContain("Max uses");
		await expectNoLayoutIssues(dialog() as HTMLElement);

		buttonNamed(drawer, "Create new link")?.click();
		await until(() => !!drawer.querySelector("[data-invite-created] input"));

		const value = drawer.querySelector<HTMLInputElement>("input")?.value ?? "";

		expect(created).toBe(1);
		expect(value).toContain("/invite/");
		expect(buttonNamed(drawer, /Share invite/)).toBeTruthy();
		await wait(400);
		await expectNoLayoutIssues(dialog() as HTMLElement);

		buttonNamed(drawer, "Done")?.click();
		await until(() => !document.querySelector("[data-invite-drawer]"));
	});

	it("keeps the options open when creating the link fails", async () => {
		const { root } = await mount(`/app/c/${HQ}`, (source) => {
			source.createInvitation = () => Promise.reject(new Error("offline"));
		});

		const drawer = await openInviteDrawer(root);

		buttonNamed(drawer, "Create new link")?.click();
		await until(() => !!drawer.querySelector('[role="alert"]'));

		expect(drawer.querySelector('[role="alert"]')?.textContent).toContain(
			"couldn't be created",
		);

		expect(buttonNamed(drawer, "Create new link")).toBeTruthy();
		expect(drawer.querySelector("[data-invite-created]")).toBeNull();
	});
});

describe("join by invite", () => {
	it("joins an open Space and lands in it", async () => {
		const { root, store } = await mount("/app/invite/pixel-garden");

		await until(() => !!buttonNamed(root, "Join this Space"));
		await expectNoLayoutIssues(topPane(root));
		buttonNamed(root, "Join this Space")?.click();
		await until(() => location.pathname === `/app/c/${PIXEL}`);
		await until(() => !!store.spaceByKey(PIXEL));
	});

	it("requests to join a Space that needs approval", async () => {
		const { root } = await mount("/app/invite/quiet-readers");

		await until(() => !!buttonNamed(root, "Request to join"));
		buttonNamed(root, "Request to join")?.click();
		await until(() => !!buttonNamed(root, "Request pending"));
		expect(location.pathname).toBe("/app/invite/quiet-readers");
		expect(READERS).toContain("quietreaders");
	});

	it("joins a Space that needs approval with a link that skips it", async () => {
		const { root, store } = await mount("/app/invite/quiet-friends");

		await until(() => !!buttonNamed(root, "Join this Space"));
		expect(buttonNamed(root, "Request to join")).toBeUndefined();
		buttonNamed(root, "Join this Space")?.click();
		await until(() => location.pathname === `/app/c/${READERS}`);
		await until(() => !!store.spaceByKey(READERS));
	});

	it("closes the pending request and opens the Space once approved", async () => {
		const { root, store, source } = await mount("/app/invite/quiet-readers");

		await until(() => !!buttonNamed(root, "Request to join"));
		buttonNamed(root, "Request to join")?.click();
		await until(() => !!buttonNamed(root, "Request pending"));

		const view = await source.getCommunity(READERS);

		store.communities.update((list) => [
			...list,
			{ ...view, viewer: { ...view.viewer, isMember: true } },
		]);

		await until(() => location.pathname === `/app/c/${READERS}`);
	});

	it("explains expired links", async () => {
		const expired = await mount("/app/invite/pixel-sprint");

		await until(
			() =>
				!!expired.root.textContent?.includes("This invite link has expired"),
		);
	});

	it("explains unknown links", async () => {
		const unknown = await mount("/app/invite/does-not-exist");

		await until(
			() =>
				!!unknown.root.textContent?.includes("This invite link isn't valid"),
		);

		await expectNoLayoutIssues(topPane(unknown.root));
	});

	it("opens the Space right away for members", async () => {
		await mount("/app/invite/colibri-hq");
		await until(() => location.pathname === `/app/c/${HQ}`);
	});
});
