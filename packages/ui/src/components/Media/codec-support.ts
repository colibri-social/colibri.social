const H264_PROBE = 'video/mp4; codecs="avc1.42E01E"';

const H264_CONTAINERS = new Set([
	"video/mp4",
	"video/quicktime",
	"video/x-m4v",
]);

let probe: HTMLVideoElement | undefined;

const probeElement = () => {
	if (typeof document === "undefined") return undefined;

	probe ??= document.createElement("video");

	return probe;
};

export const playableType = (mimeType: string | undefined) => {
	if (!mimeType) return undefined;

	return probeElement()?.canPlayType(mimeType) ? mimeType : undefined;
};

const playsH264 = () => {
	const element = probeElement();

	return element?.canPlayType(H264_PROBE) !== "";
};

export const missingVideoCodec = (mimeType: string | undefined) => {
	if (playsH264()) return false;

	const base = mimeType?.split(";")[0]?.trim().toLowerCase();

	return base === undefined || base === "" || H264_CONTAINERS.has(base);
};
