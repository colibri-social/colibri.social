import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vitest";
import "../../app.css";
import { badgeStoreFor } from "../../data/badges";
import { createMockSource, setLatency } from "../../data/mock/source";
import type { DataSource } from "../../data/source";
import { createDataStore, DataContext } from "../../data/store";
import { Providers } from "../../providers";
import { MobileShell } from "../../shell/MobileShell";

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

afterEach(async () => {
	stop?.();
	stop = undefined;
	document.body.innerHTML = "";
	await wait(50);
});

const withBadges = (source: DataSource, values: string[]): DataSource => {
	return {
		...source,
		labeler: {
			queryLabels: async (dids) => ({
				labels: dids.flatMap((did) =>
					did === source.viewer().did
						? values.map((val) => ({
								uri: did,
								val,
								cts: new Date().toISOString(),
							}))
						: [],
				),
				truncated: false,
			}),
			definitions: async () => [],
		},
	};
};

const mount = (badges: string[]) => {
	setLatency(0);
	window.history.replaceState(null, "", "/app/profile/edit");

	const source = withBadges(createMockSource({ live: false }), badges);
	const store = createDataStore(source);
	const host = document.createElement("div");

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

	return { host, store, source };
};

const radio = (host: HTMLElement, value: string) => {
	return host.querySelector<HTMLInputElement>(
		`input[type="radio"][value="${value}"]`,
	);
};

const saveBarVisible = () => {
	return !!document.querySelector("[data-unsaved-changes-bar][data-visible]");
};

const saveButton = () => {
	return Array.from(
		document.querySelectorAll<HTMLButtonElement>("button"),
	).find((button) => button.textContent?.trim() === "Save");
};

describe("edit profile badge choice", () => {
	it("saves the chosen badge and shows it first", async () => {
		const { host, store, source } = mount(["team", "supporter-ten"]);

		await until(() => !!radio(host, "supporter-ten"));
		expect(radio(host, "")?.checked).toBe(true);
		radio(host, "supporter-ten")?.click();
		await until(() => !!saveButton());
		saveButton()?.click();
		await until(() => store.viewer.preferredBadge === "supporter-ten");

		expect(badgeStoreFor(source).primary(store.viewer)?.identifier).toBe(
			"supporter-ten",
		);
	});

	it("takes a single badge off and puts it back on", async () => {
		const { host, store, source } = mount(["team"]);

		const primary = () => {
			return badgeStoreFor(source).primary(store.viewer);
		};

		await until(() => !!radio(host, "none"));
		expect(primary()?.identifier).toBe("team");
		radio(host, "none")?.click();
		await until(saveBarVisible);
		saveButton()?.click();
		await until(() => store.viewer.preferredBadge === "none");
		expect(primary()).toBeUndefined();
		expect(radio(host, "none")?.checked).toBe(true);

		await until(() => !saveBarVisible());
		radio(host, "")?.click();
		await until(saveBarVisible);
		saveButton()?.click();
		await until(() => store.viewer.preferredBadge === undefined);
		expect(primary()?.identifier).toBe("team");
	});

	it("hides the choice when there are no badges", async () => {
		const { host } = mount([]);

		await until(() => !!host.querySelector("[data-profile-edit-images]"));
		await wait(200);
		expect(radio(host, "none")).toBeNull();
	});
});
