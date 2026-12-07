import type {
	DrainNotice,
	LiveStatus,
	WriteMode,
} from "@colibri-social/sdk/live";
import { type Accessor, createContext, useContext } from "solid-js";

export type LiveStatusSource = {
	status: Accessor<LiveStatus>;
	retryAt: Accessor<number | undefined>;
	retry: () => void;
	writeMode?: Accessor<WriteMode>;
	drain?: Accessor<DrainNotice | undefined>;
	node?: Accessor<string>;
};

export const LiveStatusContext = createContext<LiveStatusSource>();

export const useLiveStatus = () => {
	return useContext(LiveStatusContext);
};
