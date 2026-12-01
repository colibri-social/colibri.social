import {
	createLogger,
	neutralizeMatroska,
	scanMatroska,
} from "@colibri-social/lib";

const log = createLogger("discard-padding");

export const withoutNegativeDiscardPadding = async (file: File) => {
	const hazards = await scanMatroska(file.stream());

	if (hazards.length === 0) return file;

	const bytes = new Uint8Array(await file.arrayBuffer());

	log.warn("neutralized negative DiscardPadding before upload", {
		count: hazards.length,
		type: file.type,
	});

	return new File([neutralizeMatroska(bytes, hazards)], file.name, {
		type: file.type,
		lastModified: file.lastModified,
	});
};
