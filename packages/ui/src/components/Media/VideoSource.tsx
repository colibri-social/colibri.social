import { createLogger } from "@colibri-social/lib";
import {
	createEffect,
	createMemo,
	createSignal,
	on,
	onCleanup,
	Show,
	untrack,
} from "solid-js";
import { playableType } from "./codec-support";
import { playbackSafe } from "./playback-guard";

export const FIRST_FRAME_FRAGMENT = "#t=0.001";

const SIGNATURE_PARAMS = ["exp", "sig"];

const log = createLogger("media");

const firstFrameSrc = (src: string) => {
	if (!src || src.includes("#") || src.startsWith("data:")) return src;

	return `${src}${FIRST_FRAME_FRAGMENT}`;
};

export const mediaSourceKey = (src: string) => {
	if (!src.includes("?")) return src;

	let parsed: URL;

	try {
		parsed = new URL(src);
	} catch {
		return src;
	}

	for (const param of SIGNATURE_PARAMS) parsed.searchParams.delete(param);

	return parsed.toString();
};

export const sameMediaSource = (
	first: string | undefined,
	second: string | undefined,
) => {
	return (
		first === second ||
		(first !== undefined &&
			second !== undefined &&
			mediaSourceKey(first) === mediaSourceKey(second))
	);
};

const lostSource = (media: HTMLMediaElement) => {
	return (
		media.error !== null ||
		media.networkState === HTMLMediaElement.NETWORK_NO_SOURCE
	);
};

export const VideoSource = (props: {
	src: string;
	mimeType?: string;
	onError?: () => void;
	onBlocked?: () => void;
}) => {
	const [cleared, setCleared] = createSignal<string>();
	let media: HTMLMediaElement | undefined;
	let loadedSrc = props.src;
	let loadedType = props.mimeType;

	const shown = createMemo(() => sameMediaSource(cleared(), props.src));

	const attach = (element: HTMLSourceElement) => {
		const parent = element.parentElement;

		if (parent instanceof HTMLMediaElement) media = parent;
	};

	createEffect(
		on(
			() => props.src,
			(src) => {
				if (sameMediaSource(untrack(cleared), src)) return;

				let current = true;

				onCleanup(() => {
					current = false;
				});

				void playbackSafe(src, mediaSourceKey(src)).then((safe) => {
					if (!current) return;

					if (safe) setCleared(src);
					else {
						props.onBlocked?.();
						props.onError?.();
					}
				});
			},
		),
	);

	createEffect(
		on(
			() => [props.src, props.mimeType] as const,
			([src, mimeType]) => {
				const unchanged =
					sameMediaSource(loadedSrc, src) && loadedType === mimeType;

				if (unchanged && !(media && lostSource(media))) return;

				log.info("video source reloaded", {
					reason: unchanged ? "lostSource" : "changed",
					sameKey: sameMediaSource(loadedSrc, src),
					sameType: loadedType === mimeType,
					networkState: media?.networkState ?? null,
					errorCode: media?.error?.code ?? null,
				});

				loadedSrc = src;
				loadedType = mimeType;
				media?.load();
			},
			{ defer: true },
		),
	);

	return (
		<Show when={shown()}>
			<source
				ref={(element) => queueMicrotask(() => attach(element))}
				src={firstFrameSrc(props.src)}
				type={playableType(props.mimeType)}
				onError={() => props.onError?.()}
			/>
		</Show>
	);
};
