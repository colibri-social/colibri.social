import type { HostMode, HostStatus } from "@colibri-social/sdk/records";
import { createSignal } from "solid-js";

const [shownStatus, setShownStatus] = createSignal<HostStatus>();

export const hostingStatus = shownStatus;

export const publishHostStatus = (host: HostMode): (() => void) => {
	const stop = host.subscribe(setShownStatus);

	setShownStatus(host.status());

	return () => {
		stop();
		setShownStatus(undefined);
	};
};
