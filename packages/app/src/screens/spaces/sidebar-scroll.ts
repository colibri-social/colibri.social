import { createEffect, createSignal, on, onCleanup } from "solid-js";

const memories = new WeakMap<object, Map<string, number>>();

const offsetsFor = (owner: object) => {
	const known = memories.get(owner);

	if (known) return known;

	const offsets = new Map<string, number>();

	memories.set(owner, offsets);

	return offsets;
};

export const createSidebarScroll = (
	owner: object,
	key: () => string | undefined,
	ready: () => boolean,
) => {
	const offsets = offsetsFor(owner);
	const [element, setElement] = createSignal<HTMLElement>();

	let restored: string | undefined;

	createEffect(
		on([element, key, ready], ([target, current, loaded]) => {
			if (current !== restored || !loaded) restored = undefined;

			if (!target || !current || !loaded || restored === current) return;

			target.scrollTop = offsets.get(current) ?? 0;
			restored = current;
		}),
	);

	createEffect(() => {
		const target = element();

		if (!target) return;

		const remember = () => {
			const current = key();

			if (current && restored === current) {
				offsets.set(current, target.scrollTop);
			}
		};

		target.addEventListener("scroll", remember, { passive: true });
		onCleanup(() => target.removeEventListener("scroll", remember));
	});

	return { ref: setElement };
};
