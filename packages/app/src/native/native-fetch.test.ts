import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nativeFetch } from "./native-fetch";

const tauriFetch = vi.hoisted(() =>
	vi.fn(async (_input: unknown, _init?: RequestInit) => new Response()),
);

vi.mock("@tauri-apps/plugin-http", () => ({ fetch: tauriFetch }));

const USER_AGENT = "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Colibri/0.8.0";

const sentHeaders = () => {
	return new Headers(tauriFetch.mock.calls[0]?.[1]?.headers);
};

beforeEach(() => {
	vi.stubGlobal("navigator", { userAgent: USER_AGENT });
});

afterEach(() => {
	vi.unstubAllGlobals();
	tauriFetch.mockClear();
});

describe("nativeFetch", () => {
	it("sends the webview's user agent next to the headers of the call", async () => {
		await nativeFetch("https://api.colibri.social", {
			headers: { accept: "application/json" },
		});

		expect(sentHeaders().get("user-agent")).toBe(USER_AGENT);
		expect(sentHeaders().get("accept")).toBe("application/json");
	});

	it("keeps an explicit user agent", async () => {
		await nativeFetch("https://api.colibri.social", {
			headers: { "User-Agent": "other" },
		});

		expect(sentHeaders().get("user-agent")).toBe("other");
	});
});
