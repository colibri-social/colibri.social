import "../../app.css";
import type {
	DrainNotice,
	LiveStatus,
	WriteMode,
} from "@colibri-social/sdk/live";
import { CONNECTION_CARD_INSET } from "@colibri-social/ui";
import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { Providers } from "../../providers";
import {
	CONNECTION_GRACE_MS,
	ConnectionStatus,
	RESUME_GRACE_MS,
	RETRY_FEEDBACK_MS,
} from "./ConnectionStatus";
import type { PresenceEnvironment } from "./presence";

const until = async (check: () => boolean, timeout = 4000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

let dispose: (() => void) | undefined;

afterEach(() => {
	vi.useRealTimers();
	dispose?.();
	dispose = undefined;
	document.body.innerHTML = "";
});

const JARGON = /appview|server|socket|frame|websocket|xrpc/i;

const fakePresence = () => {
	const state = { visible: true, focused: true };
	const document = new EventTarget();
	const window = new EventTarget();

	const environment: PresenceEnvironment = {
		document,
		window,
		visible: () => state.visible,
		focused: () => state.focused,
	};

	const hide = () => {
		state.visible = false;
		document.dispatchEvent(new Event("visibilitychange"));
	};

	const show = () => {
		state.visible = true;
		document.dispatchEvent(new Event("visibilitychange"));
	};

	const blur = () => {
		state.focused = false;
		window.dispatchEvent(new Event("blur"));
	};

	const focus = () => {
		state.focused = true;
		window.dispatchEvent(new Event("focus"));
	};

	return { environment, hide, show, blur, focus };
};

const mount = (
	initial: LiveStatus,
	options: {
		online?: boolean;
		retryAt?: number;
		platform?: "mobile" | "desktop";
		writeMode?: WriteMode;
		drain?: DrainNotice;
		presence?: PresenceEnvironment;
	} = {},
) => {
	const [status, setStatus] = createSignal<LiveStatus>(initial);
	const [online, setOnline] = createSignal(options.online);
	const onRetry = vi.fn();
	const host = document.createElement("div");

	host.style.cssText = "position: relative; width: 402px; height: 600px;";
	document.body.append(host);

	dispose = render(
		() => (
			<Providers>
				<ConnectionStatus
					status={status()}
					online={online()}
					retryAt={options.retryAt}
					writeMode={options.writeMode}
					drain={options.drain}
					onRetry={onRetry}
					platform={options.platform ?? "mobile"}
					presence={options.presence ?? fakePresence().environment}
				/>
			</Providers>
		),
		host,
	);

	return { host, setStatus, setOnline, onRetry };
};

const slot = () => {
	return document.querySelector<HTMLElement>("[data-connection-card-slot]");
};

const card = () => {
	return document.querySelector<HTMLElement>("[data-connection-card]");
};

const visible = () => {
	return slot()?.hasAttribute("data-visible") ?? false;
};

const retryButton = () => {
	return document.querySelector<HTMLButtonElement>(
		"[data-connection-card-retry]",
	);
};

it("waits out the grace period before showing a reconnect", () => {
	vi.useFakeTimers();

	const { setStatus } = mount("open", { online: true });

	expect(visible()).toBe(false);
	expect(slot()?.hasAttribute("inert")).toBe(true);
	setStatus("reconnecting");
	vi.advanceTimersByTime(CONNECTION_GRACE_MS - 1);
	expect(visible()).toBe(false);
	vi.advanceTimersByTime(1);
	expect(visible()).toBe(true);
	expect(card()?.dataset.connectionCard).toBe("reconnecting");
	expect(card()?.getAttribute("role")).toBe("status");
	expect(card()?.textContent).toContain("Reconnecting");

	expect(card()?.textContent).toContain(
		"New messages show up once you're connected",
	);

	expect(card()?.textContent).not.toMatch(JARGON);
	expect(retryButton()).toBeNull();
});

it("never shows a blip that recovers within the grace period", () => {
	vi.useFakeTimers();

	const { setStatus } = mount("open", { online: true });

	setStatus("reconnecting");
	vi.advanceTimersByTime(CONNECTION_GRACE_MS / 2);
	setStatus("open");
	vi.advanceTimersByTime(CONNECTION_GRACE_MS * 2);
	expect(visible()).toBe(false);
});

it("hides as soon as the connection is back", () => {
	vi.useFakeTimers();

	const { setStatus } = mount("reconnecting", { online: true });

	vi.advanceTimersByTime(CONNECTION_GRACE_MS);
	expect(visible()).toBe(true);
	setStatus("open");
	expect(visible()).toBe(false);
});

it("says offline right away", () => {
	mount("reconnecting", { online: false });
	expect(visible()).toBe(true);
	expect(card()?.dataset.connectionCard).toBe("offline");
	expect(card()?.textContent).toContain("You're offline");
	expect(retryButton()).toBeNull();
	expect(card()?.textContent).not.toMatch(JARGON);
});

it("counts down to the next attempt and retries on request", async () => {
	const { onRetry } = mount("unreachable", {
		online: true,
		retryAt: Date.now() + 9_000,
	});

	await until(() => visible(), CONNECTION_GRACE_MS + 2000);
	expect(card()?.dataset.connectionCard).toBe("unreachable");
	expect(card()?.textContent).toContain("Can't connect right now");
	expect(card()?.textContent).toMatch(/Trying again in \d+ s/);

	const retry = retryButton();

	if (!retry) throw new Error("no retry button");

	await userEvent.click(retry);
	expect(onRetry).toHaveBeenCalledTimes(1);
	await until(() => retry.getAttribute("aria-busy") === "true");
	expect(retry.disabled).toBe(true);
});

it("clears the retry feedback when the status moves on", () => {
	vi.useFakeTimers();

	const { setStatus } = mount("unreachable", { online: true });

	vi.advanceTimersByTime(CONNECTION_GRACE_MS);
	retryButton()?.click();
	expect(retryButton()?.getAttribute("aria-busy")).toBe("true");
	setStatus("reconnecting");
	setStatus("unreachable");
	expect(retryButton()?.getAttribute("aria-busy")).toBeNull();
	retryButton()?.click();
	vi.advanceTimersByTime(RETRY_FEEDBACK_MS);
	expect(retryButton()?.getAttribute("aria-busy")).toBeNull();
});

it("sits at the card inset inside its pane", async () => {
	const { host } = mount("reconnecting", { online: false });
	const element = card();

	if (!element) throw new Error("no card");

	await until(() => getComputedStyle(slot() as HTMLElement).opacity === "1");

	const box = element.getBoundingClientRect();
	const pane = host.getBoundingClientRect();
	const inset = CONNECTION_CARD_INSET.mobile;

	expect(Math.abs(box.top - pane.top - inset.top)).toBeLessThan(1);
	expect(Math.abs(box.left - pane.left - inset.side)).toBeLessThan(1);
	expect(Math.abs(pane.right - box.right - inset.side)).toBeLessThan(1);
});

it("says when changes are on hold", () => {
	mount("open", { online: true, writeMode: "readOnly" });

	expect(visible()).toBe(true);
	expect(card()?.dataset.connectionCard).toBe("readOnly");
	expect(card()?.textContent).toContain("Changes are on hold");
	expect(card()?.textContent).not.toMatch(JARGON);
	expect(retryButton()).toBeNull();
});

it("warns about a restart with the minutes left", () => {
	mount("open", {
		online: true,
		drain: {
			deadline: Date.now() + 9 * 60_000 + 30_000,
			reason: "update",
			host: "wss://hel-1",
		},
	});

	expect(card()?.dataset.connectionCard).toBe("restarting");

	expect(
		card()?.querySelector("[data-connection-card-title]")?.textContent,
	).toBe("Restarting for an update in 10m");

	expect(
		card()?.querySelector("[data-connection-card-description]")?.textContent,
	).toBe("You may lose the connection for a few seconds");

	expect(card()?.textContent).not.toMatch(JARGON);
});

it("shows a restart over an hour away in hours and minutes", () => {
	mount("open", {
		online: true,
		drain: {
			deadline: Date.now() + 107 * 60_000 + 30_000,
			reason: "update",
			host: "wss://hel-1",
		},
	});

	expect(
		card()?.querySelector("[data-connection-card-title]")?.textContent,
	).toBe("Restarting for an update in 1h 48m");
});

it("drops the minutes from a restart on the hour", () => {
	mount("open", {
		online: true,
		drain: {
			deadline: Date.now() + 119 * 60_000 + 30_000,
			reason: "update",
			host: "wss://hel-1",
		},
	});

	expect(
		card()?.querySelector("[data-connection-card-title]")?.textContent,
	).toBe("Restarting for an update in 2h");
});

it("puts a lost connection ahead of the write notices", () => {
	vi.useFakeTimers();

	const { setStatus } = mount("open", { online: true, writeMode: "readOnly" });

	setStatus("reconnecting");
	vi.advanceTimersByTime(CONNECTION_GRACE_MS);

	expect(card()?.dataset.connectionCard).toBe("reconnecting");
});

it("stays hidden while the app is in the background", () => {
	vi.useFakeTimers();

	const presence = fakePresence();

	const { setStatus } = mount("open", {
		online: true,
		presence: presence.environment,
	});

	presence.hide();
	setStatus("reconnecting");
	vi.advanceTimersByTime(CONNECTION_GRACE_MS * 4);
	expect(visible()).toBe(false);
});

it("stays hidden while the window is unfocused", () => {
	vi.useFakeTimers();

	const presence = fakePresence();

	const { setStatus } = mount("open", {
		online: true,
		presence: presence.environment,
	});

	presence.blur();
	setStatus("reconnecting");
	vi.advanceTimersByTime(CONNECTION_GRACE_MS * 4);
	expect(visible()).toBe(false);
});

it("hides a shown card when the app goes to the background", () => {
	vi.useFakeTimers();

	const presence = fakePresence();

	mount("reconnecting", { online: true, presence: presence.environment });
	vi.advanceTimersByTime(CONNECTION_GRACE_MS);
	expect(visible()).toBe(true);
	presence.blur();
	expect(visible()).toBe(false);
});

it("gives a reconnect on focus the resume grace", () => {
	vi.useFakeTimers();

	const presence = fakePresence();

	const { setStatus } = mount("open", {
		online: true,
		presence: presence.environment,
	});

	presence.blur();
	presence.focus();
	setStatus("reconnecting");
	vi.advanceTimersByTime(RESUME_GRACE_MS - 1);
	expect(visible()).toBe(false);
	setStatus("open");
	vi.advanceTimersByTime(RESUME_GRACE_MS);
	expect(visible()).toBe(false);
});

it("recovers silently after returning to the app", () => {
	vi.useFakeTimers();

	const presence = fakePresence();

	const { setStatus } = mount("open", {
		online: true,
		presence: presence.environment,
	});

	presence.hide();
	setStatus("reconnecting");
	vi.advanceTimersByTime(60_000);
	presence.show();
	vi.advanceTimersByTime(RESUME_GRACE_MS / 2);
	setStatus("open");
	vi.advanceTimersByTime(RESUME_GRACE_MS);
	expect(visible()).toBe(false);
});

it("shows a reconnect that outlasts the resume grace", () => {
	vi.useFakeTimers();

	const presence = fakePresence();

	const { setStatus } = mount("open", {
		online: true,
		presence: presence.environment,
	});

	presence.hide();
	setStatus("reconnecting");
	presence.show();
	vi.advanceTimersByTime(RESUME_GRACE_MS - 1);
	expect(visible()).toBe(false);
	vi.advanceTimersByTime(1);
	expect(visible()).toBe(true);
	expect(card()?.dataset.connectionCard).toBe("reconnecting");
});
