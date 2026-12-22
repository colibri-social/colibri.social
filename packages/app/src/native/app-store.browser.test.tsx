import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installDistributionChannel, sellsThroughStore } from "./app-store";

const native = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({ invoke: native.invoke }));

const tauriWindow = window as unknown as { __TAURI_INTERNALS__?: unknown };

beforeEach(async () => {
	tauriWindow.__TAURI_INTERNALS__ = {};
	native.invoke.mockResolvedValue("store");
	await installDistributionChannel();
	native.invoke.mockReset();
});

afterEach(() => {
	delete tauriWindow.__TAURI_INTERNALS__;
});

describe("sellsThroughStore", () => {
	it("is false on the web", async () => {
		delete tauriWindow.__TAURI_INTERNALS__;
		await installDistributionChannel();

		expect(sellsThroughStore()).toBe(false);
		expect(native.invoke).not.toHaveBeenCalled();
	});

	it("is true in a store build", async () => {
		native.invoke.mockResolvedValue("store");
		await installDistributionChannel();

		expect(native.invoke).toHaveBeenCalledWith("distribution_channel");
		expect(sellsThroughStore()).toBe(true);
	});

	it("is false in a direct build", async () => {
		native.invoke.mockResolvedValue("direct");
		await installDistributionChannel();

		expect(sellsThroughStore()).toBe(false);
	});

	it("stays true when the channel can't be read", async () => {
		native.invoke.mockRejectedValue(new Error("command not found"));
		await installDistributionChannel();

		expect(sellsThroughStore()).toBe(true);
	});
});
