import { onCleanup } from "solid-js";
import { watchMediaExpiry } from "../media-expiry";
import { watchSignedImages } from "../signed-images";

export const watchSignedMedia = (refresh: () => void) => {
	if (typeof window === "undefined" || typeof document === "undefined") return;

	const expiry = watchMediaExpiry({ refresh, window, document });

	const images = watchSignedImages({
		target: document,
		onChange: expiry.track,
		onExpired: expiry.expired,
	});

	onCleanup(() => {
		images.dispose();
		expiry.dispose();
	});
};
