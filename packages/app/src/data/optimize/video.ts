import {
	ALL_FORMATS,
	BlobSource,
	BufferTarget,
	Conversion,
	type ConversionAudioOptions,
	type ConversionVideoOptions,
	canEncodeAudio,
	canEncodeVideo,
	type DiscardedTrack,
	Input,
	MATROSKA,
	Mp4OutputFormat,
	Output,
	type OutputFormat,
	Quality,
	WEBM,
	WebMOutputFormat,
} from "mediabunny";
import {
	fitWithin,
	keepsVideoCodec,
	MAX_VIDEO_EDGE,
	renamed,
	type VideoTarget,
	videoTarget,
} from "./rules";

type Progress = (fraction: number) => void;

type Pace = () => Promise<void>;

type Plan = {
	format: OutputFormat;
	extension: string;
	type: string;
	video: ConversionVideoOptions;
	audio: ConversionAudioOptions;
};

const LOST_TRACK_REASONS: ReadonlySet<DiscardedTrack["reason"]> = new Set([
	"unknown_source_codec",
	"undecodable_source_codec",
	"no_encodable_target_codec",
]);

const containerOf = (container: VideoTarget["container"]) => {
	return container === "webm"
		? { format: new WebMOutputFormat(), extension: "webm", type: "video/webm" }
		: { format: new Mp4OutputFormat(), extension: "mp4", type: "video/mp4" };
};

const encodableTarget = async () => {
	const [vp9, opus, aac] = await Promise.all([
		canEncodeVideo("vp9"),
		canEncodeAudio("opus"),
		canEncodeAudio("aac"),
	]);

	return videoTarget({ vp9, opus, aac });
};

const convert = async (
	file: File,
	plan: Plan,
	signal: AbortSignal,
	onProgress: Progress,
) => {
	const input = new Input({
		source: new BlobSource(file),
		formats: ALL_FORMATS,
	});

	const output = new Output({
		format: plan.format,
		target: new BufferTarget(),
	});

	try {
		const conversion = await Conversion.init({
			input,
			output,
			tracks: "primary",
			video: plan.video,
			audio: plan.audio,
			tags: {},
		});

		const lost = conversion.discardedTracks.some((discarded) =>
			LOST_TRACK_REASONS.has(discarded.reason),
		);

		if (!conversion.isValid || lost) return undefined;

		const cancel = () => {
			return void conversion.cancel();
		};

		signal.addEventListener("abort", cancel, { once: true });
		conversion.onProgress = (progress) => onProgress(progress);

		try {
			await conversion.execute();
		} finally {
			signal.removeEventListener("abort", cancel);
		}

		signal.throwIfAborted();

		const buffer = output.target.buffer;

		return buffer
			? new File([buffer], renamed(file.name, plan.extension), {
					type: plan.type,
					lastModified: file.lastModified,
				})
			: undefined;
	} finally {
		input.dispose();
	}
};

const copyPlan = (matroska: boolean): Plan => {
	return {
		...containerOf(matroska ? "webm" : "mp4"),
		video: {},
		audio: {},
	};
};

const transcodePlan = (
	target: VideoTarget,
	size: { width: number; height: number },
	pace: Pace,
): Plan => {
	const bounded = fitWithin(size, MAX_VIDEO_EDGE);

	return {
		...containerOf(target.container),
		video: {
			codec: target.video,
			width: bounded.width,
			height: bounded.height,
			fit: "contain",
			quality: new Quality("medium"),
			process: async (sample) => {
				await pace();

				return sample;
			},
		},
		audio: { codec: target.audio, quality: new Quality("medium") },
	};
};

export const optimizeVideo = async (
	file: File,
	signal: AbortSignal,
	onProgress: Progress,
	pace: Pace = async () => undefined,
): Promise<File> => {
	const input = new Input({
		source: new BlobSource(file),
		formats: ALL_FORMATS,
	});

	let plan: Plan | undefined;
	let fallback: Plan;

	try {
		const format = await input.getFormat();
		const matroska = format === WEBM || format === MATROSKA;
		const track = await input.getPrimaryVideoTrack();

		fallback = copyPlan(matroska);

		if (track) {
			const [codec, width, height] = await Promise.all([
				track.getCodec(),
				track.getDisplayWidth(),
				track.getDisplayHeight(),
			]);

			const size = { width, height };
			const stats = await track.computePacketStats(120);

			const keep = keepsVideoCodec({
				codec,
				size,
				bitrate: stats.averageBitrate,
			});

			if (!keep) plan = transcodePlan(await encodableTarget(), size, pace);
		}
	} finally {
		input.dispose();
	}

	if (plan) {
		try {
			const transcoded = await convert(file, plan, signal, onProgress);

			if (transcoded) return transcoded;
		} catch {
			signal.throwIfAborted();
		}
	}

	const copied = await convert(file, fallback, signal, onProgress);

	if (!copied) throw new Error("video could not be remuxed");

	return copied;
};
