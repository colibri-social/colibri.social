type TaskbarWindow = {
	scaleFactor: () => Promise<number>;
	setOverlayIcon: (icon?: Uint8Array) => Promise<void>;
};

const OVERLAY_SIZE = 16;
const MAX_COUNT = 9;

let latestRequest = 0;

const currentWindow = async (): Promise<TaskbarWindow> => {
	const { getCurrentWindow } = await import("@tauri-apps/api/window");

	return getCurrentWindow();
};

export const taskbarBadgeLabel = (count: number): string | undefined => {
	if (count <= 0) return undefined;

	return count > MAX_COUNT ? `${MAX_COUNT}+` : String(count);
};

export const renderTaskbarBadge = async (
	label: string,
	size: number,
): Promise<Uint8Array> => {
	const canvas = document.createElement("canvas");

	canvas.width = size;
	canvas.height = size;

	const context = canvas.getContext("2d");

	if (!context) throw new Error("Canvas 2D context unavailable");

	const tokens = getComputedStyle(document.documentElement);
	const center = size / 2;

	context.fillStyle = tokens.getPropertyValue("--destructive-fill").trim();
	context.beginPath();
	context.arc(center, center, center, 0, Math.PI * 2);
	context.fill();

	const isCapped = label.length > 1;
	const fontSize = size * (isCapped ? 0.62 : 0.75);

	context.font = `bold ${fontSize}px "Segoe UI", sans-serif`;
	context.textAlign = "center";

	context.fillStyle = tokens
		.getPropertyValue("--destructive-foreground")
		.trim();

	const bounds = context.measureText(label);

	const centeredBaseline =
		center +
		(bounds.actualBoundingBoxAscent - bounds.actualBoundingBoxDescent) / 2;

	const cappedLift = size / OVERLAY_SIZE;

	const baseline = isCapped
		? Math.floor(centeredBaseline - cappedLift)
		: centeredBaseline;

	context.fillText(label, center, baseline);

	const blob = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve, "image/png"),
	);

	if (!blob) throw new Error("Taskbar badge could not be encoded");

	return new Uint8Array(await blob.arrayBuffer());
};

export const setTaskbarBadge = async (
	count: number,
	resolveWindow: () => Promise<TaskbarWindow> = currentWindow,
): Promise<void> => {
	latestRequest += 1;

	const request = latestRequest;
	const label = taskbarBadgeLabel(count);
	const target = await resolveWindow();

	const icon = label
		? await renderTaskbarBadge(
				label,
				Math.round(OVERLAY_SIZE * (await target.scaleFactor())),
			)
		: undefined;

	if (request !== latestRequest) return;

	await target.setOverlayIcon(icon);
};
