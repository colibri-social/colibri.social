import { motionScale, prefersReducedMotion } from "@colibri-social/ui";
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
	let frame = 0;

	const stopFollowing = () => {
		return cancelAnimationFrame(frame);
	};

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
		target.addEventListener("wheel", stopFollowing, { passive: true });
		target.addEventListener("pointerdown", stopFollowing);

		onCleanup(() => {
			stopFollowing();
			target.removeEventListener("scroll", remember);
			target.removeEventListener("wheel", stopFollowing);
			target.removeEventListener("pointerdown", stopFollowing);
		});
	});

	const followChannel = () => {
		stopFollowing();

		const start = performance.now();

		// Measure after the row highlight and any Space scroll restoration have landed.
		frame = requestAnimationFrame((now) => {
			const list = element();

			const row = list?.querySelector(
				":is([data-channel-row], [data-channel-thread])[data-active]",
			);

			if (!list || !row) return;

			const header = list.querySelector("[data-space-header-row]");
			const viewport = list.getBoundingClientRect();
			const top = viewport.top + (header?.getBoundingClientRect().height ?? 0);
			const visible = row.closest("[data-category][data-collapsed]") ?? row;
			const bounds = visible.getBoundingClientRect();
			const room = viewport.bottom - top - bounds.height;
			const margin = Math.min(bounds.height, Math.max(0, room / 2));
			const above = bounds.top - top - margin;
			const below = bounds.bottom - viewport.bottom + margin;
			const delta = above < 0 ? above : Math.max(0, below);

			if (!delta) return;

			const from = list.scrollTop;

			const to = Math.max(
				0,
				Math.min(from + delta, list.scrollHeight - list.clientHeight),
			);

			// Don't fly through a long list when wrapping between its ends.
			if (prefersReducedMotion() || Math.abs(to - from) > viewport.height * 2) {
				list.scrollTop = to;

				return;
			}

			const space = key();
			const duration = 160 * motionScale();

			// Use the highlight's eased progress so scrolling cannot outrun it.
			const highlight = list
				.querySelector("[data-channel-highlight]")
				?.getAnimations()[0]?.effect;

			const step = (time: number) => {
				if (key() !== space || !row.hasAttribute("data-active")) return;

				const elapsed = Math.min(1, Math.max(0, time - start) / duration);

				const progress = highlight
					? (highlight.getComputedTiming().progress ?? 1)
					: 1 - (1 - elapsed) ** 3;

				list.scrollTop = from + (to - from) * progress;

				if (progress < 1) frame = requestAnimationFrame(step);
			};

			step(now);
		});
	};

	return { ref: setElement, followChannel };
};
