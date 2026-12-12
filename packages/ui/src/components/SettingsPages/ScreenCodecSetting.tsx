import { Select, type SelectPlatform } from "../Select/Select";

export type ScreenCodecSettingValue = {
	value: string;
	onChange: (value: string) => void;
};

export const SCREEN_CODEC_OPTIONS: readonly {
	value: string;
	label: string;
}[] = [
	{ value: "auto", label: "Automatic" },
	{ value: "video/av1", label: "AV1" },
	{ value: "video/vp9", label: "VP9" },
	{ value: "video/h264;profile=high", label: "H.264 High" },
	{ value: "video/h264", label: "H.264" },
	{ value: "video/vp8", label: "VP8" },
];

export const ScreenCodecSetting = (props: {
	platform?: SelectPlatform;
	codec: ScreenCodecSettingValue;
}) => {
	return (
		<div class="flex flex-col gap-2" data-screen-codec="">
			<Select
				platform={props.platform}
				label="Codec"
				options={[...SCREEN_CODEC_OPTIONS]}
				value={props.codec.value}
				onChange={(value) => props.codec.onChange(value)}
			/>
			<p class="text-xs text-muted-foreground">
				Developer mode option. Applies the next time you share. If your device
				can't send this codec, the share stops.
			</p>
		</div>
	);
};
