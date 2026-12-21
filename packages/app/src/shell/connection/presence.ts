import { type Accessor, createSignal, onCleanup } from "solid-js";

type Listenable = Pick<EventTarget, "addEventListener" | "removeEventListener">;

export type PresenceEnvironment = {
	document: Listenable;
	window: Listenable;
	visible: () => boolean;
	focused: () => boolean;
};

const browserPresenceEnvironment = (): PresenceEnvironment | null => {
	if (typeof window === "undefined" || typeof document === "undefined") {
		return null;
	}

	return {
		document,
		window,
		visible: () => document.visibilityState === "visible",
		focused: () => document.hasFocus(),
	};
};

export const createPresence = (options: {
	onReturn: () => void;
	environment?: PresenceEnvironment | null;
}): Accessor<boolean> => {
	const environment =
		options.environment === undefined
			? browserPresenceEnvironment()
			: options.environment;

	if (!environment) return () => false;

	const isAway = () => {
		return !environment.visible() || !environment.focused();
	};

	const [away, setAway] = createSignal(isAway());

	const update = () => {
		const next = isAway();

		if (away() && !next) options.onReturn();

		setAway(next);
	};

	const leave = () => {
		return setAway(true);
	};

	environment.document.addEventListener("visibilitychange", update);
	environment.window.addEventListener("pageshow", update);
	environment.window.addEventListener("pagehide", leave);
	environment.window.addEventListener("focus", update);
	environment.window.addEventListener("blur", update);

	onCleanup(() => {
		environment.document.removeEventListener("visibilitychange", update);
		environment.window.removeEventListener("pageshow", update);
		environment.window.removeEventListener("pagehide", leave);
		environment.window.removeEventListener("focus", update);
		environment.window.removeEventListener("blur", update);
	});

	return away;
};
