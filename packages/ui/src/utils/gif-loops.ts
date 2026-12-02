import { type Accessor, createContext, useContext } from "solid-js";

export const GifLoopContext = createContext<Accessor<number | undefined>>();

export const useGifLoopLimit = (): Accessor<number | undefined> => {
	const limit = useContext(GifLoopContext);

	return () => limit?.();
};

export const GifAutoplayContext = createContext<Accessor<boolean>>();

export const useGifAutoplay = (): Accessor<boolean> => {
	const autoplay = useContext(GifAutoplayContext);

	return () => autoplay?.() ?? true;
};
