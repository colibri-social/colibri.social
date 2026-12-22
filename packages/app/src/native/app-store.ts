import { classifyThrown, createLogger } from "@colibri-social/lib";
import { createSignal } from "solid-js";

type DistributionChannel = "store" | "direct";

const log = createLogger("distribution");

const [channel, setChannel] = createSignal<DistributionChannel | null>(null);

const isTauri = () => {
	return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
};

export const sellsThroughStore = () => {
	return isTauri() && channel() !== "direct";
};

export const installDistributionChannel = async () => {
	if (!isTauri()) return;

	try {
		const { invoke } = await import("@tauri-apps/api/core");

		setChannel(await invoke<DistributionChannel>("distribution_channel"));
	} catch (thrown) {
		log.warn("distribution channel unavailable", {
			code: classifyThrown(thrown, { method: "distribution_channel" }).code,
		});
	}
};
