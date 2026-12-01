import { createRoot } from "solid-js";
import { describe, expect, it } from "vitest";
import { openSettings } from "../../native/settings-shortcut";
import type { HistoryPort } from "../history-sync";
import { createDesktopStack } from "./desktop-stack";

const staticHistory = (path: string): HistoryPort => {
	return {
		state: () => null,
		path: () => path,
		push: () => {},
		replace: () => {},
		go: () => {},
		onPop: () => () => {},
	};
};

const withStack = (
	run: (stack: ReturnType<typeof createDesktopStack>) => void,
) => {
	createRoot((dispose) => {
		run(createDesktopStack({ history: staticHistory("/app") }));
		dispose();
	});
};

describe("desktop stack push", () => {
	it("ignores a push of the layer already on top", () => {
		withStack(({ navigator }) => {
			navigator.push({ kind: "settings" });
			navigator.push({ kind: "settings" });
			navigator.push({ kind: "settings" });

			expect(navigator.mounted()).toEqual([{ kind: "settings" }]);
		});
	});

	it("keeps one settings layer when settings opens again on another page", () => {
		withStack(({ navigator }) => {
			navigator.push({ kind: "settings", page: "appearance" });
			openSettings(navigator);

			expect(navigator.mounted()).toEqual([
				{ kind: "settings", page: "appearance" },
			]);
		});
	});
});
