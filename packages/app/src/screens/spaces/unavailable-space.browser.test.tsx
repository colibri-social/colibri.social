import "../../app.css";
import { ColibriError } from "@colibri-social/lib";
import type { CommunityView, Did } from "@colibri-social/sdk";
import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createMockSource, setLatency } from "../../data/mock/source";
import type { UnavailableCommunity } from "../../data/source";
import {
	appViewHost,
	createDataStore,
	DataContext,
	unavailableRetryDelay,
} from "../../data/store";
import { Providers } from "../../providers";
import { DesktopShell } from "../../shell/desktop/DesktopShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d";
const TEXT = "social.colibri.beta.channel.text";
const REMOTE_APP = "did:web:market.example.org";
const NEVER_SEEN = "did:plc:neverseenxxxxxxxxxxxxxxx" as Did;

let dispose: (() => void) | undefined;

afterEach(() => {
	dispose?.();
	setLatency(0);
	document.body.replaceChildren();
});

const mount = async () => {
	setLatency(0);
	await page.viewport(1440, 900);
	history.replaceState(null, "", `/app/c/${HQ}/${TEXT}/general`);

	const source = createMockSource({ live: false });
	const list = source.listCommunities.bind(source);

	const [unavailable, setUnavailable] = createSignal<
		readonly UnavailableCommunity[]
	>([]);

	let hidden = new Set<string>();

	const listCommunities = vi.fn(async () => {
		const views = await list();

		return views.filter((view) => !hidden.has(view.did));
	});

	const leaveCommunity = vi.fn(
		async (_input: { community: Did }): Promise<void> => {
			throw new TypeError("Failed to fetch");
		},
	);

	const forgetCommunity = vi.fn(async (input: { community: Did }) => {
		setUnavailable((list) =>
			list.filter((entry) => entry.did !== input.community),
		);
	});

	Object.assign(source, {
		unavailableCommunities: unavailable,
		listCommunities,
		leaveCommunity,
		forgetCommunity,
	});

	const store = createDataStore(source);
	const host = document.createElement("div");

	host.style.cssText = "position:fixed;inset:0";
	document.body.append(host);

	dispose = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<DesktopShell />
				</Providers>
			</DataContext.Provider>
		),
		host,
	);

	const goUnreachable = async (entries: UnavailableCommunity[]) => {
		hidden = new Set(entries.map((entry) => entry.did));
		setUnavailable(entries);
		await store.communities.refresh();
	};

	return {
		store,
		listCommunities,
		leaveCommunity,
		forgetCommunity,
		goUnreachable,
	};
};

const railButton = (name: RegExp) => {
	return page.getByRole("button", { name });
};

it("names the host of an AppView by its did:web", () => {
	expect(appViewHost(REMOTE_APP)).toBe("market.example.org");
	expect(appViewHost("did:web:localhost%3A3000")).toBe("localhost:3000");
	expect(appViewHost("did:plc:abc")).toBe("did:plc:abc");
});

it("keeps an unreachable Space in the rail under its last known name and explains it", async () => {
	const { store, listCommunities, goUnreachable } = await mount();

	await expect
		.poll(() => (store.communities.value() ?? []).length)
		.toBeGreaterThan(1);

	const target = (store.communities.value() ?? []).find(
		(view) => view.did !== HQ,
	) as CommunityView;

	await goUnreachable([{ did: target.did, managingApp: REMOTE_APP }]);

	const item = railButton(
		new RegExp(`^${target.name}, can't be reached right now`),
	);

	await expect.element(item).toBeVisible();
	await userEvent.click(item);

	await expect
		.element(
			page.getByRole("heading", {
				name: `${target.name} can't be reached right now`,
			}),
		)
		.toBeVisible();

	await expect
		.element(page.getByText(/hosted by market\.example\.org/))
		.toBeVisible();

	const calls = listCommunities.mock.calls.length;

	await userEvent.click(page.getByRole("button", { name: "Try again" }));

	await expect
		.poll(() => listCommunities.mock.calls.length)
		.toBeGreaterThan(calls);
});

const leaveFromScreen = async (name: string) => {
	await userEvent.click(railButton(new RegExp(`^${name}, can't be reached`)));
	await userEvent.click(page.getByRole("button", { name: "Leave Space" }));

	await userEvent.click(
		page.getByRole("dialog").getByRole("button", { name: "Leave Space" }),
	);
};

it("removes an unreachable Space from the rail when its host can't take the leave", async () => {
	const { leaveCommunity, forgetCommunity, goUnreachable } = await mount();

	await goUnreachable([{ did: NEVER_SEEN, managingApp: REMOTE_APP }]);
	await leaveFromScreen("This Space");

	await expect.poll(() => forgetCommunity.mock.calls.length).toBe(1);
	expect(leaveCommunity).toHaveBeenCalledWith({ community: NEVER_SEEN });

	await expect
		.element(railButton(/^This Space, can't be reached/))
		.not.toBeInTheDocument();
});

it("removes a deleted Space from the rail when the leave finds no Space", async () => {
	const { leaveCommunity, forgetCommunity, goUnreachable } = await mount();

	leaveCommunity.mockImplementation(async () => {
		throw new ColibriError({ code: "CommunityNotFound" });
	});

	await goUnreachable([{ did: NEVER_SEEN, managingApp: REMOTE_APP }]);
	await leaveFromScreen("This Space");

	await expect.poll(() => forgetCommunity.mock.calls.length).toBe(1);

	await expect
		.element(railButton(/^This Space, can't be reached/))
		.not.toBeInTheDocument();
});

it("leaves an unreachable Space for real when the host answers", async () => {
	const { leaveCommunity, forgetCommunity, goUnreachable } = await mount();

	leaveCommunity.mockImplementation(async () => {});
	await goUnreachable([{ did: NEVER_SEEN, managingApp: REMOTE_APP }]);
	await leaveFromScreen("This Space");

	await expect.poll(() => leaveCommunity.mock.calls.length).toBe(1);
	expect(forgetCommunity).not.toHaveBeenCalled();
});

it("keeps an unreachable Space when the leave is refused", async () => {
	const { leaveCommunity, forgetCommunity, goUnreachable } = await mount();

	leaveCommunity.mockImplementation(async () => {
		throw new Error("SoleOwner");
	});

	await goUnreachable([{ did: NEVER_SEEN, managingApp: REMOTE_APP }]);
	await leaveFromScreen("This Space");

	await expect
		.element(
			page.getByText("You're the owner of this Space, so you can't leave it."),
		)
		.toBeVisible();

	expect(forgetCommunity).not.toHaveBeenCalled();
	await userEvent.keyboard("{Escape}");

	await expect
		.element(railButton(/^This Space, can't be reached/))
		.toBeVisible();
});

it("calls a Space it has never loaded This Space", async () => {
	const { goUnreachable } = await mount();

	await goUnreachable([{ did: NEVER_SEEN, managingApp: REMOTE_APP }]);

	await expect
		.element(railButton(/^This Space, can't be reached right now/))
		.toBeVisible();
});

it("checks again less often the longer a Space can't be reached", async () => {
	const { listCommunities, goUnreachable } = await mount();

	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

	try {
		await goUnreachable([{ did: NEVER_SEEN, managingApp: REMOTE_APP }]);

		const calls = () => {
			return listCommunities.mock.calls.length;
		};

		const before = calls();

		vi.advanceTimersByTime(60_000);
		await expect.poll(calls).toBe(before + 1);

		vi.advanceTimersByTime(60_000);
		await expect.poll(calls).toBe(before + 1);

		vi.advanceTimersByTime(60_000);
		await expect.poll(calls).toBe(before + 2);

		window.dispatchEvent(new Event("focus"));
		vi.advanceTimersByTime(60_000);
		await expect.poll(calls).toBe(before + 3);
	} finally {
		vi.useRealTimers();
	}
});

it("spaces retries from one to ten minutes", () => {
	expect([0, 1, 2, 3, 4, 9].map(unavailableRetryDelay)).toEqual([
		60_000, 120_000, 300_000, 600_000, 600_000, 600_000,
	]);
});
