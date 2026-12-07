import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FileStore } from "./file-store.js";

let directory: string;

beforeEach(() => {
	directory = mkdtempSync(join(tmpdir(), "colibri-file-store-"));
});

afterEach(() => {
	rmSync(directory, { recursive: true, force: true });
});

describe("FileStore", () => {
	it("keeps values across instances", () => {
		const file = join(directory, "nested", "state.json");

		new FileStore(file).set("session", "token");

		expect(new FileStore(file).get("session")).toBe("token");
	});

	it("removes deleted keys from the file", () => {
		const file = join(directory, "state.json");
		const store = new FileStore(file);

		store.set("a", "1");
		store.set("b", "2");
		store.delete("a");

		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ b: "2" });
	});

	it("starts empty when the file holds no JSON object", () => {
		const file = join(directory, "missing.json");

		expect(new FileStore(file).get("anything")).toBeUndefined();
	});
});
