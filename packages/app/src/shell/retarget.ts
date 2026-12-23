import { isChannelLayer, type Layer, layerPath } from "./layers";

export type ThreadHome = { channel: string; channelType?: string };

export const retargetLayers = (
	layers: readonly Layer[],
	thread: string,
	home: ThreadHome,
): Layer[] | undefined => {
	const moved = layers.find(
		(layer) => layer.kind === "thread" && layer.thread === thread,
	);

	if (moved?.kind !== "thread" || moved.channel === home.channel) {
		return undefined;
	}

	return layers.map((layer) => {
		if (
			!isChannelLayer(layer) ||
			layer.space !== moved.space ||
			layer.channel !== moved.channel
		) {
			return layer;
		}

		const next = { ...layer, ...home };

		if (next.kind === "chat") delete next.message;

		return next;
	});
};

export const createFormerPaths = () => {
	const paths = new WeakMap<Layer, string>();

	const record = (before: readonly Layer[], after: readonly Layer[]) => {
		for (const [index, layer] of after.entries()) {
			const previous = before[index];

			if (previous && layerPath(previous) !== layerPath(layer)) {
				paths.set(layer, paths.get(previous) ?? layerPath(previous));
			}
		}
	};

	const matches = (layer: Layer | undefined, path: string) => {
		return !!layer && paths.get(layer) === path;
	};

	const take = (layer: Layer | undefined, path: string) => {
		if (!layer || !matches(layer, path)) return false;

		paths.delete(layer);

		return true;
	};

	return { record, matches, take };
};
