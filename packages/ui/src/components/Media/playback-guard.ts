import {
	classifyThrown,
	createLogger,
	createLru,
	scanMatroska,
} from "@colibri-social/lib";

const VERDICT_CACHE_SIZE = 500;

const log = createLogger("media");
const verdicts = createLru<Promise<boolean>>(VERDICT_CACHE_SIZE);

const inspect = async (src: string) => {
	try {
		const response = await fetch(src);

		if (!response.ok || !response.body) return true;

		const hazards = await scanMatroska(response.body, { stopAtFirst: true });

		if (hazards.length === 0) return true;

		log.warn("blocked video with negative DiscardPadding");

		return false;
	} catch (error) {
		log.debug("video safety check failed", {
			code: classifyThrown(error).code,
		});

		return true;
	}
};

export const playbackSafe = (src: string, key: string) => {
	const known = verdicts.recall(key);

	if (known) return known;

	const verdict = inspect(src);

	verdicts.remember(key, verdict);

	return verdict;
};

export const forgetPlaybackVerdicts = () => {
	return verdicts.clear();
};
