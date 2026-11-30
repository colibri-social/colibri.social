import type { JSX } from "solid-js";
import { Dynamic } from "solid-js/web";

export const Video = (props: JSX.VideoHTMLAttributes<HTMLVideoElement>) => {
	return <Dynamic component="video" {...props} />;
};
