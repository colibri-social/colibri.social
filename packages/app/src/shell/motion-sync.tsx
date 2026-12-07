import type { ReduceMotion } from "@colibri-social/sdk/preferences";
import { setAnimatedImagePolicy } from "@colibri-social/ui";
import { createEffect } from "solid-js";
import { writeStored } from "../data/persist";
import { useData } from "../data/store";

const REDUCE_MOTION_KEY = "colibri:reduce-motion";

const REDUCED_MOTION_ATTRIBUTE: Record<ReduceMotion, string | undefined> = {
	system: undefined,
	on: "true",
	off: "false",
};

export const MotionSync = () => {
	const data = useData();

	createEffect(() => {
		const choice = data.preferences.client().reduceMotion;
		const attribute = REDUCED_MOTION_ATTRIBUTE[choice];
		const root = document.documentElement;

		writeStored(REDUCE_MOTION_KEY, choice === "system" ? undefined : choice);

		if (root.dataset.reducedMotion === attribute) return;

		if (attribute === undefined) delete root.dataset.reducedMotion;
		else root.dataset.reducedMotion = attribute;
	});

	createEffect(() => {
		const client = data.preferences.client();

		setAnimatedImagePolicy({
			autoplay: client.autoplayGifs,
			loopLimit: client.gifLoopLimit,
		});
	});

	return null;
};
