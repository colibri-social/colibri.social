import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();

const toast = {
	success: vi.fn(),
	error: vi.fn(),
	loading: vi.fn(() => "toast-1"),
	dismiss: vi.fn(),
};

class Channel<T> {
	onmessage: (message: T) => void = () => {
		return undefined;
	};
}

vi.mock("@tauri-apps/api/core", () => ({ invoke, Channel }));

vi.mock("@colibri-social/ui", () => ({
	toast,
	formatBytes: (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`,
}));

vi.mock("../../../shell/desktop/window-chrome", () => ({
	isNativeShell: () => true,
}));

const { downloadMedia } = await import("./image-actions");

describe("downloadMedia in the native shell", () => {
	beforeEach(() => {
		invoke.mockReset();
		toast.success.mockReset();
		toast.error.mockReset();
		toast.loading.mockClear();
		toast.dismiss.mockReset();
		vi.stubGlobal("location", { href: "https://colibri.social/app/" });
	});

	it("hands the link to the save_url command", async () => {
		invoke.mockResolvedValue({ name: "photo.png", type: "image/png" });

		await downloadMedia({
			src: "https://cdn.example.com/blob?id=1",
			name: "photo",
			mimeType: "image/png",
		});

		expect(invoke).toHaveBeenCalledWith("save_url", {
			url: "https://cdn.example.com/blob?id=1",
			name: "photo.png",
			type: "image/png",
			onProgress: expect.any(Channel),
		});

		expect(toast.loading).toHaveBeenCalledWith("Downloading photo.png", {
			announce: "Downloading photo.png",
		});

		expect(toast.success).toHaveBeenCalledWith("Saved photo.png", {
			id: "toast-1",
			action: undefined,
		});
	});

	it("shows the download progress in the loading toast", async () => {
		invoke.mockImplementation(async (_command, args) => {
			args.onProgress.onmessage({ received: 45_000_000, total: 180_000_000 });
			args.onProgress.onmessage({ received: 45_100_000, total: 180_000_000 });
			args.onProgress.onmessage({ received: 30_000_000, total: null });

			return { name: "clip.mp4", type: "video/mp4" };
		});

		await downloadMedia({ src: "https://cdn.example.com/clip.mp4" });

		expect(toast.loading.mock.calls.slice(1)).toEqual([
			[
				"Downloading clip.mp4",
				{
					id: "toast-1",
					description: "25% of 180 MB",
					announce: "Downloading clip.mp4",
				},
			],
			[
				"Downloading clip.mp4",
				{
					id: "toast-1",
					description: "30 MB so far",
					announce: "Downloading clip.mp4",
				},
			],
		]);
	});

	it("ignores progress that arrives after the save finished", async () => {
		let late: ((message: object) => void) | undefined;

		invoke.mockImplementation(async (_command, args) => {
			late = args.onProgress.onmessage;

			return { name: "clip.mp4", type: "video/mp4" };
		});

		await downloadMedia({ src: "https://cdn.example.com/clip.mp4" });
		late?.({ received: 1, total: 2 });

		expect(toast.loading).toHaveBeenCalledTimes(1);
	});

	it("offers to open the folder of a file saved on desktop", async () => {
		invoke.mockResolvedValueOnce({
			name: "photo.png",
			type: "image/png",
			reveal: "saved-1",
		});

		await downloadMedia({ src: "https://cdn.example.com/photo.png" });

		const [message, options] = toast.success.mock.calls[0] ?? [];

		expect(message).toBe("Saved photo.png");
		expect(options?.action?.label).toBe("Open folder");

		invoke.mockResolvedValueOnce(undefined);
		options.action.onClick();

		await vi.waitFor(() =>
			expect(invoke).toHaveBeenLastCalledWith("reveal_saved_file", {
				id: "saved-1",
			}),
		);

		expect(toast.error).not.toHaveBeenCalled();
	});

	it("explains when the saved file can't be shown", async () => {
		invoke.mockResolvedValueOnce({
			name: "photo.png",
			type: "image/png",
			reveal: "saved-1",
		});

		await downloadMedia({ src: "https://cdn.example.com/photo.png" });

		invoke.mockRejectedValueOnce({ code: "Failed", message: "gone" });
		toast.success.mock.calls[0]?.[1].action.onClick();

		await vi.waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith("Couldn't open the folder", {
				description: "The file may have been moved or deleted.",
			}),
		);
	});

	it("resolves relative links against the page", async () => {
		invoke.mockResolvedValue({ name: "clip.mp4", type: "video/mp4" });

		await downloadMedia({ src: "/media/clip.mp4" });

		expect(invoke).toHaveBeenCalledWith("save_url", {
			url: "https://colibri.social/media/clip.mp4",
			name: "clip.mp4",
			type: undefined,
			onProgress: expect.any(Channel),
		});
	});

	it("names the photo library when the file went there", async () => {
		invoke.mockResolvedValue({
			name: "clip.mp4",
			type: "video/mp4",
			destination: "photos",
		});

		await downloadMedia({ src: "https://cdn.example.com/clip.mp4" });

		expect(toast.success).toHaveBeenCalledWith("Saved clip.mp4 to Photos", {
			id: "toast-1",
			action: undefined,
		});
	});

	it("removes the loading toast when the save dialog is closed", async () => {
		invoke.mockResolvedValue(null);

		await downloadMedia({ src: "https://cdn.example.com/a.png" });

		invoke.mockRejectedValue({ code: "Cancelled", message: "cancelled" });

		await downloadMedia({ src: "https://cdn.example.com/a.png" });

		expect(toast.success).not.toHaveBeenCalled();
		expect(toast.error).not.toHaveBeenCalled();
		expect(toast.dismiss).toHaveBeenCalledTimes(2);
		expect(toast.dismiss).toHaveBeenCalledWith("toast-1");
	});

	it("points to Settings when photo access is off", async () => {
		invoke.mockRejectedValue({
			code: "PermissionDenied",
			message: "photo library access was denied",
		});

		await downloadMedia({
			src: "https://cdn.example.com/a.png",
			mimeType: "image/png",
		});

		expect(toast.error).toHaveBeenCalledWith(
			"Colibri can't save the image to your photos",
			{
				id: "toast-1",
				description:
					"Turn on photo access for Colibri in the Settings app, then try again.",
			},
		);
	});

	it("explains unsupported devices", async () => {
		invoke.mockRejectedValue({ code: "Unsupported", message: "no" });

		await downloadMedia({ src: "https://cdn.example.com/a.png" });

		expect(toast.error).toHaveBeenCalledWith(
			"Saving files doesn't work on this device yet",
			{ id: "toast-1" },
		);
	});

	it("asks for another try when the save fails", async () => {
		invoke.mockRejectedValue({ code: "Failed", message: "status 500" });

		await downloadMedia({
			src: "https://cdn.example.com/a.mp3",
			mimeType: "audio/mpeg",
		});

		expect(toast.error).toHaveBeenCalledWith("Couldn't save the audio file", {
			id: "toast-1",
			description: "Give it another try.",
		});
	});
});
