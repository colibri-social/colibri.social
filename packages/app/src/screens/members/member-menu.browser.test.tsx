import type { Did } from "@colibri-social/sdk";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vitest";
import { createMockSource, setLatency } from "../../data/mock/source";
import { createDataStore, DataContext } from "../../data/store";
import { ProfileSheetProvider } from "../profile/profile-sheet";
import { useMemberMenu } from "./member-menu";

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	document.body.innerHTML = "";
});

const setup = async (handle?: string) => {
	setLatency(0);

	const source = createMockSource({ live: false });
	const store = createDataStore(source);

	await until(() => !!store.communities.value());

	const hq = store.communities
		.value()
		?.find((entry) => entry.handle.startsWith("hq."));

	if (!hq) throw new Error("hq missing");

	const space = store.space(hq);

	await until(() => !!space.members.value() && !!space.roles.value());

	const target = space.members
		.value()
		?.find(
			(member) =>
				(!handle || member.actor.handle === handle) &&
				member.actor.did !== store.viewer.did &&
				!space.roles
					.value()
					?.some((role) => role.protected && member.roles.includes(role.rkey)),
		);

	if (!target) throw new Error("no target member");

	let open: (did: string, space: string) => void = () => {};

	const Capture = () => {
		open = useMemberMenu().open;

		return null;
	};

	const host = document.createElement("div");

	document.body.append(host);

	stop = render(
		() => (
			<DataContext.Provider value={store}>
				<ProfileSheetProvider>
					<Capture />
				</ProfileSheetProvider>
			</DataContext.Provider>
		),
		host,
	);

	return {
		source,
		store,
		space,
		target,
		open: () => open(target.actor.did, hq.did),
	};
};

const dialog = () => {
	return document.querySelector<HTMLElement>('[role="dialog"]');
};

const button = (name: RegExp) => {
	return Array.from(document.querySelectorAll<HTMLElement>("button")).find(
		(element) => name.test(element.textContent?.trim() ?? ""),
	);
};

describe("member menu", () => {
	it("opens for a member and bans them after confirming", async () => {
		const { space, target, open } = await setup();

		open();
		await until(() => !!button(/^Ban /));
		expect(button(/Roles/)).toBeDefined();
		button(/^Ban /)?.click();
		await until(() => !!button(/^Ban$/));
		button(/^Ban$/)?.click();
		await until(() => !space.memberByDid(target.actor.did as Did));
		await until(() => !dialog());
	});

	it("asks to hide the member's messages from the chosen window", async () => {
		const { source, space, target, open } = await setup();
		const banMember = source.banMember;
		const calls: Parameters<typeof banMember>[0][] = [];

		source.banMember = (input) => {
			calls.push(input);

			return banMember(input);
		};

		open();
		await until(() => !!button(/^Ban /));
		button(/^Ban /)?.click();
		await until(() => !!button(/Don't hide/));
		button(/Don't hide/)?.click();

		await until(
			() => !!document.querySelector('input[type="radio"][value="lastDay"]'),
		);

		document
			.querySelector<HTMLInputElement>('input[type="radio"][value="lastDay"]')
			?.click();

		await until(() => !!button(/From the last 24 hours/));
		button(/^Ban$/)?.click();
		await until(() => !space.memberByDid(target.actor.did as Did));

		expect(calls).toEqual([
			expect.objectContaining({
				subject: target.actor.did,
				hideMessages: "lastDay",
			}),
		]);
	});

	it("blocks a member after confirming and unblocks them right away", async () => {
		const { store, target, open } = await setup();
		const did = target.actor.did;

		open();
		await until(() => !!button(/^Block /));
		button(/^Block /)?.click();
		await until(() => !!button(/^Block$/));

		expect(dialog()?.textContent).toContain("They won't be told.");

		button(/^Block$/)?.click();
		await until(() => store.preferences.isBlocked(did));
		await until(() => !dialog());

		open();
		await until(() => !!button(/^Unblock /));
		button(/^Unblock /)?.click();
		await until(() => !store.preferences.isBlocked(did));
	});

	it("shows the member's badge next to their name", async () => {
		const { open } = await setup("noor.haddad.me");

		open();

		await until(
			() =>
				!!document.querySelector(
					'[data-member-drawer-badge] [data-user-badge="play-store-tester"]',
				),
		);
	});

	it("updates roles in place", async () => {
		const { space, target, open } = await setup();
		const before = [...target.roles];

		open();
		await until(() => !!button(/Roles/));
		button(/Roles/)?.click();

		await until(
			() =>
				document.querySelectorAll('[role="checkbox"], input[type="checkbox"]')
					.length > 0,
		);

		const toggle = document.querySelector<HTMLElement>(
			'[role="checkbox"]:not([aria-disabled="true"]), input[type="checkbox"]:not(:disabled)',
		);

		toggle?.click();

		await until(
			() =>
				JSON.stringify(space.memberByDid(target.actor.did as Did)?.roles) !==
				JSON.stringify(before),
		);
	});
});
