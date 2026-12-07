import {
	type Accessor,
	createContext,
	createSignal,
	useContext,
} from "solid-js";

export type AnimatedImagePolicy = {
	autoplay: boolean;
	loopLimit?: number;
};

const [policy, setPolicy] = createSignal<AnimatedImagePolicy>({
	autoplay: true,
});

export const setAnimatedImagePolicy = (next: AnimatedImagePolicy) => {
	setPolicy(next);
};

export const GifLoopContext = createContext<Accessor<number | undefined>>();

export const useGifLoopLimit = (): Accessor<number | undefined> => {
	const limit = useContext(GifLoopContext);

	return () => (limit ? limit() : policy().loopLimit);
};

export const GifAutoplayContext = createContext<Accessor<boolean>>();

export const useGifAutoplay = (): Accessor<boolean> => {
	const autoplay = useContext(GifAutoplayContext);

	return () => autoplay?.() ?? policy().autoplay;
};
