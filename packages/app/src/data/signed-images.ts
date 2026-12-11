import { isSignedMediaUrl, MEDIA_REFRESH_LEAD_MS } from "./media-expiry";
import { expiresAt } from "./media-link";

type ImageEventTarget = Pick<
	EventTarget,
	"addEventListener" | "removeEventListener"
>;

export type SignedImagesOptions = {
	target: ImageEventTarget;
	onChange: (urls: readonly string[]) => void;
	onExpired: (url: string) => void;
	now?: () => number;
};

const signedSourceOf = (target: EventTarget | null): string | undefined => {
	if (!(target instanceof HTMLImageElement)) return undefined;

	const src = target.currentSrc || target.src;

	return src && isSignedMediaUrl(src) ? src : undefined;
};

export const watchSignedImages = (options: SignedImagesOptions) => {
	const now = options.now ?? Date.now;
	const images = new Set<WeakRef<HTMLImageElement>>();
	const known = new WeakSet<HTMLImageElement>();
	let pending = false;

	const upcoming = (url: string) => {
		const expiry = expiresAt(url);

		return expiry !== undefined && expiry > now() + MEDIA_REFRESH_LEAD_MS;
	};

	const report = () => {
		pending = false;

		const urls: string[] = [];

		for (const ref of images) {
			const image = ref.deref();
			const src = image?.isConnected ? signedSourceOf(image) : undefined;

			if (src && upcoming(src)) {
				urls.push(src);

				continue;
			}

			images.delete(ref);

			if (image) known.delete(image);
		}

		options.onChange(urls);
	};

	const scheduleReport = () => {
		if (pending) return;

		pending = true;
		queueMicrotask(report);
	};

	const loaded = (event: Event) => {
		const image = event.target;

		if (!signedSourceOf(image)) return;

		const element = image as HTMLImageElement;

		if (!known.has(element)) {
			known.add(element);
			images.add(new WeakRef(element));
		}

		scheduleReport();
	};

	const failed = (event: Event) => {
		const src = signedSourceOf(event.target);

		if (src) options.onExpired(src);
	};

	options.target.addEventListener("load", loaded, true);
	options.target.addEventListener("error", failed, true);

	return {
		dispose: () => {
			options.target.removeEventListener("load", loaded, true);
			options.target.removeEventListener("error", failed, true);
			images.clear();
		},
	};
};
