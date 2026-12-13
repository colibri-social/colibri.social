import { classifyThrown, createLogger } from "@colibri-social/lib";
import { createEffect, type JSX, type Owner } from "solid-js";
import { render } from "solid-js/web";
import { isLinuxApp } from "../../data/screen-share";
import { isNativeShell } from "../desktop/window-chrome";
import { preparePopoutDocument } from "./popout-document";
import {
	createPopoutFullscreen,
	type PopoutFullscreen,
} from "./popout-fullscreen";

export type PopoutWindow = {
	window: Window;
	fullscreen: PopoutFullscreen;
};

export type PopoutOptions = {
	title: () => string;
	width: number;
	height: number;
	content: (popout: PopoutWindow) => JSX.Element;
	onClose?: () => void;
	owner?: Owner | null;
};

export type Popout = {
	window: Window;
	close: () => void;
};

const CLOSED_POLL_MS = 500;

const log = createLogger("popout");

export const popoutsAvailable = () => {
	return typeof window !== "undefined" && typeof window.open === "function";
};

const prepareWindow = async (label: string, options: PopoutOptions) => {
	if (!isLinuxApp(navigator.userAgent, isNativeShell())) return true;

	try {
		const { invoke } = await import("@tauri-apps/api/core");

		await invoke("popout_prepare", {
			label,
			width: options.width,
			height: options.height,
		});

		return true;
	} catch (thrown) {
		log.warn("popout window could not be prepared", {
			code: classifyThrown(thrown).code,
		});

		return false;
	}
};

const windowFeatures = (width: number, height: number) => {
	const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
	const top = Math.round(window.screenY + (window.outerHeight - height) / 2);

	return `popup,width=${width},height=${height},left=${left},top=${top}`;
};

export const openPopout = async (
	options: PopoutOptions,
): Promise<Popout | undefined> => {
	const label = `popout-${crypto.randomUUID()}`;

	if (!(await prepareWindow(label, options))) return undefined;

	const target = window.open(
		`about:blank#${label}`,
		"",
		windowFeatures(options.width, options.height),
	);

	if (!target) {
		log.warn("popout window was blocked");

		return undefined;
	}

	const prepared = preparePopoutDocument(target.document);
	let closed = false;

	const dispose = render(
		() => {
			createEffect(() => {
				target.document.title = options.title();
			});

			return options.content({
				window: target,
				fullscreen: createPopoutFullscreen(target, label),
			});
		},
		prepared.mount,
		undefined,
		{ owner: options.owner },
	);

	const close = () => {
		if (closed) return;

		closed = true;
		clearInterval(poll);
		window.removeEventListener("pagehide", close);
		target.removeEventListener("pagehide", close);
		dispose();
		prepared.dispose();

		if (!target.closed) target.close();

		options.onClose?.();
	};

	const poll = setInterval(() => {
		if (target.closed) close();
	}, CLOSED_POLL_MS);

	window.addEventListener("pagehide", close);
	target.addEventListener("pagehide", close);

	return { window: target, close };
};
