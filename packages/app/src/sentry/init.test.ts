import { describe, expect, it, vi } from "vitest";

type Options = {
	beforeSend: (event: object) => object | null;
	beforeSendTransaction: (event: object) => object | null;
	beforeBreadcrumb: (crumb: { message?: string }) => object | null;
};

let options: Options | undefined;

vi.mock("@sentry/solid", () => {
	return {
		init: (next: Options) => {
			options = next;
		},
		browserTracingIntegration: () => ({}),
		browserApiErrorsIntegration: () => ({}),
		getClient: () => (options ? { on: () => {} } : undefined),
		addBreadcrumb: () => {},
		setUser: () => {},
	};
});

const { initSentry, sentryActive, setReportsEnabled } = await import("./init");

const initialized = () => {
	initSentry({ dsn: "https://key@sentry.example/1" });

	if (!options) throw new Error("Sentry was not initialized");

	return options;
};

describe("error report opt-out", () => {
	it("drops events, transactions and breadcrumbs while reports are off", () => {
		const sentry = initialized();
		const event = { message: "boom" };

		setReportsEnabled(false);

		expect(sentryActive()).toBe(false);
		expect(sentry.beforeSend(event)).toBeNull();
		expect(sentry.beforeSendTransaction(event)).toBeNull();
		expect(sentry.beforeBreadcrumb({ message: "step" })).toBeNull();

		setReportsEnabled(true);

		expect(sentryActive()).toBe(true);
		expect(sentry.beforeSend(event)).toBe(event);
		expect(sentry.beforeSendTransaction(event)).toBe(event);
		expect(sentry.beforeBreadcrumb({ message: "step" })).not.toBeNull();
	});
});
