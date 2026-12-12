export type VoiceGridStage = {
	count: number;
	width: number;
	height: number;
	gap: number;
	ratio: number;
};

const TIE_PIXELS = 0.5;

export const voiceGridColumns = (count: number, portrait = false) => {
	return portrait
		? count <= 2
			? 1
			: count <= 8
				? 2
				: 3
		: count <= 1
			? 1
			: count <= 6
				? 2
				: 3;
};

const tileWidthFor = (stage: VoiceGridStage, columns: number) => {
	const rows = Math.ceil(stage.count / columns);
	const availableW = stage.width - stage.gap * (columns - 1);
	const availableH = stage.height - stage.gap * (rows - 1);

	return Math.min(availableW / columns, (availableH / rows) * stage.ratio);
};

export const voiceGridFit = (stage: VoiceGridStage) => {
	const fallback = voiceGridColumns(stage.count);

	if (stage.count <= 1 || stage.width <= 0 || stage.height <= 0) {
		return fallback;
	}

	let best = fallback;
	let bestWidth = tileWidthFor(stage, best);

	for (let columns = 1; columns <= stage.count; columns++) {
		const width = tileWidthFor(stage, columns);

		if (width > bestWidth + TIE_PIXELS) {
			best = columns;
			bestWidth = width;
		}
	}

	return best;
};
