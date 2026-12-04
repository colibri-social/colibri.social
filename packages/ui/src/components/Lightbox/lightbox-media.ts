import type { MediaItem } from "../Attachments/MediaGrid";

export const isVideo = (target?: MediaItem) => {
	return target?.kind === "video";
};

export const kindNoun = (item: MediaItem | undefined) => {
	return item?.kind === "video"
		? "Video"
		: item?.kind === "gif"
			? "GIF"
			: "Image";
};
