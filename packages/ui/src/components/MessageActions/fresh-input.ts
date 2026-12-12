import { createEffect, on, onCleanup, onMount } from "solid-js";

export const createFreshInputGuard = (open: () => boolean) => {
	let freshInput = false;

	const markFresh = () => {
		freshInput = true;
	};

	createEffect(
		on(open, (isOpen) => {
			if (isOpen) freshInput = false;
		}),
	);

	onMount(() => {
		window.addEventListener("pointerdown", markFresh, true);
		window.addEventListener("keydown", markFresh, true);

		onCleanup(() => {
			window.removeEventListener("pointerdown", markFresh, true);
			window.removeEventListener("keydown", markFresh, true);
		});
	});

	return {
		allowsClose: () => freshInput,
	};
};
