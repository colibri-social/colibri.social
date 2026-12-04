import {
	animateSpring,
	type SpringConfig,
	type SpringHandle,
	springs,
} from "../../utils/motion";

type SpringChannel = "main" | "dismiss";

export type SpringRunner = ReturnType<typeof createSpringRunner>;

export const settle: SpringConfig = springs.sheet;

export const createSpringRunner = () => {
	const activeSprings = new Map<SpringChannel, SpringHandle>();

	const stopSpring = () => {
		for (const handle of activeSprings.values()) handle.stop();

		activeSprings.clear();
	};

	const stopChannel = (channel: SpringChannel) => {
		activeSprings.get(channel)?.stop();
		activeSprings.delete(channel);
	};

	const runSpring = (
		from: number,
		to: number,
		config: SpringConfig,
		onUpdate: (value: number) => void,
		velocity = 0,
		channel: SpringChannel = "main",
	) => {
		activeSprings.get(channel)?.stop();

		const handle = animateSpring({ from, to, config, onUpdate, velocity });

		activeSprings.set(channel, handle);

		void handle.finished.then(() => {
			if (activeSprings.get(channel) === handle) activeSprings.delete(channel);
		});

		return handle.finished;
	};

	return { stopSpring, stopChannel, runSpring };
};
