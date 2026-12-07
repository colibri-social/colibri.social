import { describe, expect, it } from "vitest";
import { clearFederationCache } from "./federation-storage";

describe("clearFederationCache", () => {
	it("removes only the federation keys", () => {
		const values = new Map([
			["colibri.federation.grant.v1:a:b", "x"],
			["colibri.federation.declared.v1:a:b", "y"],
			["colibri.nodes.v1", "z"],
		]);

		const storage = {
			get length() {
				return values.size;
			},
			key: (index: number) => [...values.keys()][index] ?? null,
			removeItem: (key: string) => {
				values.delete(key);
			},
		};

		clearFederationCache(storage);

		expect([...values.keys()]).toEqual(["colibri.nodes.v1"]);
	});
});
