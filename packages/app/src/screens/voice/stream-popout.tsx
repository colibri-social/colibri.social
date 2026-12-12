import {
	VideoWindow,
	type VoiceTileData,
	voiceTileKey,
} from "@colibri-social/ui";
import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { voice } from "../../data/voice";
import {
	openPopout,
	type Popout,
	type PopoutWindow,
} from "../../shell/popout/popout";
import { createStreamViews } from "./stream-views";

const POPOUT_WIDTH = 960;
const POPOUT_HEIGHT = 540;

const popouts = new Map<string, Popout>();
const opening = new Set<string>();
const [poppedOut, setPoppedOut] = createSignal<ReadonlySet<string>>(new Set());

const markPoppedOut = (key: string, open: boolean) => {
	setPoppedOut((current) => {
		const next = new Set(current);

		if (open) next.add(key);
		else next.delete(key);

		return next;
	});
};

export const withoutPoppedOut = (tiles: VoiceTileData[]) => {
	const keys = poppedOut();

	if (keys.size === 0) return tiles;

	return tiles.filter((tile) => !keys.has(voiceTileKey(tile)));
};

const streamViews = createStreamViews((key, view) => {
	voice.reportTileView(key, view);
});

export const reportStreamView = streamViews.report;

const streamTitle = (name: string) => {
	return `${name}'s screen`;
};

const screenStream = (did: string) => {
	const screens = voice
		.videos()
		.filter((video) => video.did === did && video.source === "screen");

	return (screens.find((video) => video.local) ?? screens[0])?.stream;
};

const StreamWindow = (props: {
	did: string;
	name: string;
	streamKey: string;
	popout: PopoutWindow;
	onGone: () => void;
}) => {
	const target = props.popout.window;
	const stream = createMemo(() => screenStream(props.did));

	createEffect(() => {
		if (!stream()) queueMicrotask(props.onGone);
	});

	const report = () => {
		reportStreamView("popout", props.streamKey, {
			height: Math.round(target.innerHeight),
			visible: target.document.visibilityState === "visible",
		});
	};

	report();
	target.addEventListener("resize", report);
	target.document.addEventListener("visibilitychange", report);

	onCleanup(() => {
		target.removeEventListener("resize", report);
		target.document.removeEventListener("visibilitychange", report);
	});

	return (
		<VideoWindow
			stream={stream()}
			label={streamTitle(props.name)}
			fullscreen={props.popout.fullscreen.active()}
			onFullscreenChange={props.popout.fullscreen.set}
		/>
	);
};

export const openStreamPopout = async (tile: VoiceTileData) => {
	const key = voiceTileKey(tile);
	const existing = popouts.get(key);

	if (existing) {
		existing.window.focus();

		return;
	}

	if (opening.has(key)) return;

	opening.add(key);

	let gone = false;

	const popout = await openPopout({
		title: () => streamTitle(tile.name),
		width: POPOUT_WIDTH,
		height: POPOUT_HEIGHT,
		content: (window) => (
			<StreamWindow
				did={tile.id}
				name={tile.name}
				streamKey={key}
				popout={window}
				onGone={() => {
					gone = true;
					popouts.get(key)?.close();
				}}
			/>
		),
		onClose: () => {
			popouts.delete(key);
			markPoppedOut(key, false);
			streamViews.forget("popout", key);
		},
	});

	opening.delete(key);

	if (!popout) return;

	popouts.set(key, popout);
	markPoppedOut(key, true);

	if (gone) popout.close();
};
