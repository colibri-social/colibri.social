import { beforeEach, describe, expect, it, vi } from "vitest";

const toast = {
	success: vi.fn(),
	error: vi.fn(),
	loading: vi.fn(() => "toast-1"),
	dismiss: vi.fn(),
};

vi.mock("@colibri-social/ui", () => ({
	toast,
	formatBytes: (bytes: number) => `${bytes} B`,
}));

vi.mock("../../../shell/desktop/window-chrome", () => ({
	isNativeShell: () => false,
}));

const { downloadMedia } = await import("./image-actions");

const streamOf = (chunks: number[]) => {
	return new ReadableStream<Uint8Array>({
		start(controller) {
			for (const size of chunks) controller.enqueue(new Uint8Array(size));

			controller.close();
		},
	});
};

describe("downloadMedia in the browser", () => {
	beforeEach(() => {
		toast.success.mockReset();
		toast.error.mockReset();
		toast.loading.mockClear();
		vi.stubGlobal("location", { href: "https://colibri.social/app/" });
		vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:clip");
		vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);

		vi.stubGlobal("document", {
			createElement: () => ({ click: vi.fn(), remove: vi.fn() }),
			body: { append: vi.fn() },
		});
	});

	it("reports progress while the file streams in", async () => {
		const response = new Response(streamOf([50, 50]), {
			headers: {
				"content-type": "video/mp4",
				"content-length": "100",
			},
		});

		vi.stubGlobal(
			"fetch",
			vi.fn(async () => response),
		);

		await downloadMedia({ src: "https://cdn.example.com/clip.mp4" });

		const descriptions = toast.loading.mock.calls
			.slice(1)
			.map((call) => (call as unknown[])[1])
			.map((options) => (options as { description: string }).description);

		expect(descriptions).toEqual(["50% of 100 B", "100% of 100 B"]);

		expect(toast.success).toHaveBeenCalledWith("Downloaded clip.mp4", {
			id: "toast-1",
		});
	});

	it("turns the loading toast into the error", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response(null, { status: 500 })),
		);

		await downloadMedia({
			src: "https://cdn.example.com/clip.mp4",
			mimeType: "video/mp4",
		});

		expect(toast.error).toHaveBeenCalledWith(
			"Couldn't download the video",
			expect.objectContaining({ id: "toast-1" }),
		);
	});
});
