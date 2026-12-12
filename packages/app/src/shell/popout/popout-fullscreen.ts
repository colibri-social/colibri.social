import { classifyThrown, createLogger } from "@colibri-social/lib";
import { type Accessor, createSignal, onCleanup } from "solid-js";
import { isNativeShell } from "../desktop/window-chrome";

export type PopoutFullscreen = {
	active: Accessor<boolean>;
	set: (fullscreen: boolean) => void;
};

const log = createLogger("popout");

const nativeFullscreen = (target: Window, label: string): PopoutFullscreen => {
	const [active, setActive] = createSignal(false);

	const call = async (fullscreen?: boolean) => {
		try {
			const { invoke } = await import("@tauri-apps/api/core");

			setActive(
				await invoke<boolean>("popout_fullscreen", { label, fullscreen }),
			);
		} catch (thrown) {
			log.warn("popout fullscreen failed", {
				code: classifyThrown(thrown).code,
			});
		}
	};

	const sync = () => {
		return void call();
	};

	target.addEventListener("resize", sync);
	onCleanup(() => target.removeEventListener("resize", sync));

	return { active, set: (fullscreen) => void call(fullscreen) };
};

const documentFullscreen = (target: Window): PopoutFullscreen => {
	const doc = target.document;
	const [active, setActive] = createSignal(doc.fullscreenElement !== null);

	const sync = () => {
		return setActive(doc.fullscreenElement !== null);
	};

	doc.addEventListener("fullscreenchange", sync);
	onCleanup(() => doc.removeEventListener("fullscreenchange", sync));

	const set = (fullscreen: boolean) => {
		const request = fullscreen
			? doc.documentElement.requestFullscreen()
			: doc.exitFullscreen();

		void request.catch((thrown: unknown) => {
			log.warn("popout fullscreen failed", {
				code: classifyThrown(thrown).code,
			});
		});
	};

	return { active, set };
};

export const createPopoutFullscreen = (
	target: Window,
	label: string,
): PopoutFullscreen => {
	return isNativeShell()
		? nativeFullscreen(target, label)
		: documentFullscreen(target);
};
