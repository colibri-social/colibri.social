import { appActive } from "@colibri-social/ui";
import {
	createEffect,
	createRoot,
	createSignal,
	on,
	onCleanup,
	untrack,
} from "solid-js";

const visibleNow = () => {
	return (
		typeof document === "undefined" || document.visibilityState === "visible"
	);
};

const [visible, setVisible] = createSignal(visibleNow());

if (typeof document !== "undefined") {
	document.addEventListener("visibilitychange", () => setVisible(visibleNow()));
}

const documentVisible = visible;

export const appVisible = () => {
	return documentVisible() && appActive();
};

const LATE_ARRIVAL_MS = 5_000;

let returnedAt = Number.NEGATIVE_INFINITY;

createRoot(() => {
	createEffect(
		on(
			appVisible,
			(shown) => {
				if (shown) returnedAt = Date.now();
			},
			{ defer: true },
		),
	);
});

export const sentWhileAway = (sentAt: number) => {
	return !untrack(appVisible) || sentAt < returnedAt;
};

export const arrivedWhileAway = (sentAt: number) => {
	return (
		!untrack(appVisible) ||
		(sentAt < returnedAt && Date.now() - returnedAt < LATE_ARRIVAL_MS)
	);
};

const ACTIVITY_THROTTLE_MS = 60_000;

const ACTIVITY_INPUTS = [
	"pointerdown",
	"pointermove",
	"keydown",
	"wheel",
	"touchstart",
] as const;

export const trackActivity = (report: () => void): void => {
	createEffect(
		on(appVisible, (shown) => {
			if (!shown) return;

			let reportedAt = Date.now();

			report();

			if (typeof window === "undefined") return;

			const onInput = () => {
				const now = Date.now();

				if (now - reportedAt < ACTIVITY_THROTTLE_MS) return;

				reportedAt = now;
				report();
			};

			for (const type of ACTIVITY_INPUTS) {
				window.addEventListener(type, onInput, {
					capture: true,
					passive: true,
				});
			}

			onCleanup(() => {
				for (const type of ACTIVITY_INPUTS) {
					window.removeEventListener(type, onInput, { capture: true });
				}
			});
		}),
	);
};
