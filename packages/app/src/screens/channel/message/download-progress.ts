import { formatBytes, type ToastId, toast } from "@colibri-social/ui";

export type DownloadProgressHandler = (
	received: number,
	total?: number | null,
) => void;

export type ProgressToast = {
	id: ToastId;
	update: DownloadProgressHandler;
	stop: () => void;
};

const describeProgress = (received: number, total?: number | null) => {
	if (!total || total <= 0) return `${formatBytes(received)} so far`;

	const percent = Math.min(100, Math.floor((received / total) * 100));

	return `${percent}% of ${formatBytes(total)}`;
};

export const progressToast = (subject: string): ProgressToast => {
	const title = `Downloading ${subject}`;
	const id = toast.loading(title, { announce: title });
	let shown: string | undefined;
	let stopped = false;

	const update: DownloadProgressHandler = (received, total) => {
		if (stopped) return;

		const description = describeProgress(received, total);

		if (description === shown) return;

		shown = description;
		toast.loading(title, { id, description, announce: title });
	};

	const stop = () => {
		stopped = true;
	};

	return { id, update, stop };
};
