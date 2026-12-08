import type { Records } from "@colibri-social/sdk/records";
import type { Transport } from "@colibri-social/sdk/transport";
import { Uploads } from "@colibri-social/sdk/uploads";
import { afterEach, expect, it, vi } from "vitest";
import { measureMedia } from "../media-size";
import { optimized } from "../optimize/jobs";
import { createBlobUpload } from "./uploads";

vi.mock("../media-size", () => ({ measureMedia: vi.fn() }));
vi.mock("../optimize/jobs", () => ({ optimized: vi.fn() }));

const picked = new File([new Uint8Array([1, 2, 3])], "clip.mov", {
	type: "video/quicktime",
});

const processed = new File([new Uint8Array([4, 5, 6])], "clip.webm", {
	type: "video/webm",
});

const upload = () => {
	const records = {
		upload: vi.fn(async () => ({
			$type: "blob",
			ref: { $link: "bafkrei" },
			mimeType: "video/webm",
			size: processed.size,
		})),
	} as unknown as Records;

	return createBlobUpload(new Uploads({ transport: {} as Transport, records }));
};

afterEach(() => {
	vi.mocked(measureMedia).mockReset();
	vi.mocked(optimized).mockReset();
});

it("sizes an unmeasurable processed video from the picked original", async () => {
	vi.mocked(optimized).mockResolvedValue(processed);

	vi.mocked(measureMedia).mockImplementation(async (file) =>
		file === picked ? { width: 3840, height: 2160 } : undefined,
	);

	const attachment = await upload()(picked);

	expect(attachment).toMatchObject({ width: 1920, height: 1080 });
});

it("keeps the processed video's own size when it can be measured", async () => {
	vi.mocked(optimized).mockResolvedValue(processed);

	vi.mocked(measureMedia).mockImplementation(async (file) =>
		file === processed ? { width: 640, height: 360 } : undefined,
	);

	const attachment = await upload()(picked);

	expect(attachment).toMatchObject({ width: 640, height: 360 });
	expect(measureMedia).toHaveBeenCalledTimes(1);
});
