import { type Accessor, createEffect, createSignal, onCleanup } from "solid-js";

const listeners = new Map<Element, (visible: boolean) => void>();
let observer: IntersectionObserver | undefined;

const sharedObserver = () => {
	observer ??= new IntersectionObserver((entries) => {
		for (const entry of entries) {
			listeners.get(entry.target)?.(entry.isIntersecting);
		}
	});

	return observer;
};

export const createOnScreen = (
	element: Accessor<HTMLElement | undefined>,
): Accessor<boolean> => {
	if (typeof IntersectionObserver === "undefined") return () => true;

	const [onScreen, setOnScreen] = createSignal(false);

	createEffect(() => {
		const target = element();

		if (!target) return;

		listeners.set(target, setOnScreen);
		sharedObserver().observe(target);

		onCleanup(() => {
			listeners.delete(target);
			observer?.unobserve(target);
			setOnScreen(false);
		});
	});

	return onScreen;
};
