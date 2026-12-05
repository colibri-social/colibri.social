import {
	motionScale,
	prefersReducedMotion,
	springEasing,
	springs,
} from "@colibri-social/ui";

let running: Animation[] = [];

export const slideSplitPanes = (
	panes: readonly HTMLElement[],
	shift: number,
): Promise<boolean> => {
	for (const animation of running) animation.cancel();

	running = [];

	const scale = motionScale();

	if (shift === 0 || prefersReducedMotion() || !(scale > 0)) {
		return Promise.resolve(true);
	}

	const { easing, duration } = springEasing(springs.sheet);

	running = panes
		.filter((pane) => typeof pane.animate === "function")
		.map((pane) =>
			pane.animate([{ translate: `${shift}px 0` }, { translate: "0 0" }], {
				duration: duration * scale,
				easing,
			}),
		);

	return Promise.all(running.map((animation) => animation.finished)).then(
		() => true,
		() => false,
	);
};
