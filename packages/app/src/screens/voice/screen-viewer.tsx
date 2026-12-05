import {
	ScreenShareViewer,
	type VoiceTileData,
	type VoiceTileView,
	voiceTileKey,
} from "@colibri-social/ui";
import { createEffect, createMemo, createSignal, on, Show } from "solid-js";

type ScreenViewerOptions = {
	tiles: () => VoiceTileData[];
	enabled: () => boolean;
	report: (key: string, view: VoiceTileView) => void;
};

const viewerHeight = () => {
	return typeof window === "undefined" ? 0 : Math.round(window.innerHeight);
};

export const createScreenViewer = (options: ScreenViewerOptions) => {
	const [openKey, setOpenKey] = createSignal<string>();
	const gridViews = new Map<string, VoiceTileView>();

	const tile = createMemo(() => {
		const key = openKey();

		if (!key) return undefined;

		return options.tiles().find((candidate) => voiceTileKey(candidate) === key);
	});

	createEffect(
		on(openKey, (key, previous) => {
			if (previous && previous !== key) {
				const grid = gridViews.get(previous);

				if (grid) options.report(previous, grid);
			}

			if (key) options.report(key, { height: viewerHeight(), visible: true });
		}),
	);

	createEffect(() => {
		if (openKey() && !tile()) setOpenKey(undefined);
	});

	const onVideoSize = (key: string, view: VoiceTileView) => {
		gridViews.set(key, view);

		if (key !== openKey()) options.report(key, view);
	};

	const onOpenScreen = () => {
		if (!options.enabled()) return undefined;

		return (opened: VoiceTileData) => setOpenKey(voiceTileKey(opened));
	};

	const View = () => {
		return (
			<Show when={tile()}>
				{(current) => (
					<ScreenShareViewer
						open
						onOpenChange={(next) => {
							if (!next) setOpenKey(undefined);
						}}
						stream={current().stream}
						name={current().name}
					/>
				)}
			</Show>
		);
	};

	return { onVideoSize, onOpenScreen, View };
};
