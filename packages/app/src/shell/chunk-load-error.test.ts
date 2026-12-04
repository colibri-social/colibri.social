import { ColibriError } from "@colibri-social/lib";
import { describe, expect, it, vi } from "vitest";
import { isChunkLoadError, reloadForNewBuild } from "./chunk-load-error";

const memoryStorage = () => {
	const values = new Map<string, string>();

	return {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => {
			values.set(key, value);
		},
	};
};

describe("isChunkLoadError", () => {
	it.each([
		"Failed to fetch dynamically imported module: https://colibri.social/assets/thread.screen-gk5NED8L.js",
		"error loading dynamically imported module: https://colibri.social/assets/thread.screen-gk5NED8L.js",
		"Importing a module script failed.",
	])("matches %s", (message) => {
		expect(isChunkLoadError(new TypeError(message))).toBe(true);
	});

	it("matches a chunk error wrapped as the cause of a ColibriError", () => {
		const cause = new TypeError("Importing a module script failed.");
		const wrapped = new ColibriError({ code: "NetworkFailed", cause });

		expect(isChunkLoadError(wrapped)).toBe(true);
	});

	it("ignores other network failures", () => {
		expect(isChunkLoadError(new TypeError("Failed to fetch"))).toBe(false);
		expect(isChunkLoadError(undefined)).toBe(false);
	});
});

describe("reloadForNewBuild", () => {
	it("reloads once and refuses again within the cooldown", () => {
		const storage = memoryStorage();
		const reload = vi.fn();
		let now = 1_000_000;

		const environment = {
			storage,
			reload,
			now: () => now,
		};

		expect(reloadForNewBuild(environment)).toBe(true);

		now += 5_000;

		expect(reloadForNewBuild(environment)).toBe(false);

		now += 60_000;

		expect(reloadForNewBuild(environment)).toBe(true);
		expect(reload).toHaveBeenCalledTimes(2);
	});

	it("skips the reload when storage throws", () => {
		const reload = vi.fn();

		const storage = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {},
		};

		expect(reloadForNewBuild({ storage, reload, now: () => 1 })).toBe(false);
		expect(reload).not.toHaveBeenCalled();
	});
});
