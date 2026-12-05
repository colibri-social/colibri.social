const FALLBACK_VIEWPORT_PX = 800;

export const scrollBufferPx = (viewports: number, minimum: number) => {
	const height =
		typeof window === "undefined"
			? FALLBACK_VIEWPORT_PX
			: window.innerHeight || FALLBACK_VIEWPORT_PX;

	return Math.max(minimum, Math.round(height * viewports));
};
