import {
	type LogEntry,
	markReportDelivered,
	redactText,
} from "@colibri-social/lib";
import * as Sentry from "@sentry/solid";
import { CHUNK_LOAD_MESSAGES } from "../shell/chunk-load-error";
import { isDeclinedByUser } from "./filter";
import { TRACE_PROPAGATION_TARGETS } from "./trace-targets";

export interface InitSentryOptions {
	dsn?: string;
	environment?: string;
	enabled?: boolean;
	release?: string;
	dist?: string;
	tracesSampleRate?: number;
}

type GlobalHandlerKey = "onerror" | "onunhandledrejection";

let reportsEnabled = true;

function dropUnreachableHandler(key: GlobalHandlerKey): void {
	if (typeof window === "undefined") return;

	const target = window as unknown as Record<GlobalHandlerKey, unknown>;
	let callable: boolean;

	try {
		const existing = target[key];

		if (existing == null) return;

		callable = typeof (existing as { apply?: unknown }).apply === "function";
	} catch {
		callable = false;
	}

	if (callable) return;

	try {
		target[key] = null;
	} catch {}
}

const IGNORED_MESSAGES = [
	"ResizeObserver loop",
	"Non-Error promise rejection captured",
	"The play() request was interrupted",
	"AbortError: The operation was aborted",
	...CHUNK_LOAD_MESSAGES,
	"queue stopped",
];

const NOISY_BREADCRUMB_CATEGORIES = ["voice/debug", "ui.click"];

const scrubEvent = <T extends { message?: unknown; breadcrumbs?: unknown }>(
	event: T,
): T => {
	if (typeof event.message === "string") {
		event.message = redactText(event.message);
	}

	if (Array.isArray(event.breadcrumbs)) {
		for (const crumb of event.breadcrumbs) {
			if (crumb && typeof crumb === "object") {
				const record = crumb as { message?: unknown };

				if (typeof record.message === "string") {
					record.message = redactText(record.message);
				}
			}
		}
	}

	return event;
};

export function logBreadcrumb(entry: LogEntry): void {
	Sentry.addBreadcrumb({
		category: entry.scope,
		message: entry.message,
		level: entry.level === "warn" ? "warning" : "error",
		data: entry.data,
	});
}

export function sentryActive(): boolean {
	return reportsEnabled && Sentry.getClient() !== undefined;
}

export function setReportsEnabled(enabled: boolean): void {
	reportsEnabled = enabled;
}

export function identifyUser(did: string | undefined): void {
	Sentry.setUser(did ? { id: did } : null);
}

export function initSentry(options: InitSentryOptions): void {
	if (!options.dsn) return;

	dropUnreachableHandler("onerror");
	dropUnreachableHandler("onunhandledrejection");

	Sentry.init({
		dsn: options.dsn,
		enabled: options.enabled ?? true,
		environment: options.environment ?? "production",
		release: options.release,
		dist: options.dist,
		sendDefaultPii: false,
		integrations: [
			Sentry.browserTracingIntegration({
				enableLongAnimationFrame: false,
				enableLongTask: false,
			}),
			Sentry.browserApiErrorsIntegration({
				eventTarget: false,
			}),
		],
		tracesSampleRate: options.tracesSampleRate ?? 0.2,
		tracePropagationTargets: TRACE_PROPAGATION_TARGETS,
		ignoreErrors: IGNORED_MESSAGES,
		beforeBreadcrumb: (breadcrumb) => {
			if (!reportsEnabled) return null;

			if (
				breadcrumb.category &&
				NOISY_BREADCRUMB_CATEGORIES.includes(breadcrumb.category)
			) {
				return null;
			}

			if (typeof breadcrumb.message === "string") {
				breadcrumb.message = redactText(breadcrumb.message);
			}

			return breadcrumb;
		},
		beforeSend: (event) =>
			!reportsEnabled || isDeclinedByUser(event) ? null : scrubEvent(event),
		beforeSendTransaction: (event) => (reportsEnabled ? event : null),
	});

	Sentry.getClient()?.on("afterSendEvent", (event, response) => {
		const eventId = event.event_id;
		const status = response.statusCode;

		if (eventId === undefined) return;
		if (typeof status !== "number" || status < 200 || status >= 300) return;

		markReportDelivered(eventId);
	});
}
