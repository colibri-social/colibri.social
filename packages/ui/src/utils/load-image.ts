export const loadImage = (url: string) => {
	return new Promise<HTMLImageElement | undefined>((resolve) => {
		const image = new Image();

		image.crossOrigin = "anonymous";
		image.decoding = "async";
		image.onload = () => resolve(image);
		image.onerror = () => resolve(undefined);
		image.src = url;
	});
};
