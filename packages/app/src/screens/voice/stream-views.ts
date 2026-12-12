import type { VoiceTileView } from "@colibri-social/ui";

export type StreamViewSource = "inline" | "popout";

const HIDDEN: VoiceTileView = { height: 0, visible: false };

export const createStreamViews = (
	send: (key: string, view: VoiceTileView) => void,
) => {
	const views: Record<StreamViewSource, Map<string, VoiceTileView>> = {
		inline: new Map(),
		popout: new Map(),
	};

	const combined = (key: string): VoiceTileView => {
		const known = [views.inline.get(key), views.popout.get(key)].filter(
			(view) => view !== undefined,
		);

		const visible = known.filter((view) => view.visible);

		if (visible.length === 0) return known[0] ?? HIDDEN;

		return {
			height: Math.max(...visible.map((view) => view.height)),
			visible: true,
		};
	};

	const report = (
		source: StreamViewSource,
		key: string,
		view: VoiceTileView,
	) => {
		views[source].set(key, view);
		send(key, combined(key));
	};

	const forget = (source: StreamViewSource, key: string) => {
		views[source].delete(key);
		send(key, combined(key));
	};

	return { report, forget };
};
