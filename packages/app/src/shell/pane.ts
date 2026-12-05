import { type Accessor, createContext, useContext } from "solid-js";

type PaneState = {
	index: number;
	visible: Accessor<boolean>;
	splitDetailRoot: Accessor<boolean>;
};

const PaneContext = createContext<PaneState>({
	index: 0,
	visible: () => true,
	splitDetailRoot: () => false,
});

export const PaneProvider = PaneContext.Provider;

export const usePane = () => {
	return useContext(PaneContext);
};

export const useSplitDetailRoot = () => {
	return usePane().splitDetailRoot;
};
