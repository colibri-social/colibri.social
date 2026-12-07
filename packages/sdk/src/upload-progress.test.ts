import { describe, expect, it } from "vitest";
import { progressCallbackFor, registerUpload } from "./upload-progress.js";

describe("registerUpload", () => {
	it("hands out distinct ids and forgets them on release", () => {
		const first = registerUpload(() => {});
		const second = registerUpload(() => {});

		expect(first.id).not.toBe(second.id);
		expect(progressCallbackFor(first.id)).toBeTypeOf("function");

		first.release();

		expect(progressCallbackFor(first.id)).toBeUndefined();
		expect(progressCallbackFor(second.id)).toBeTypeOf("function");

		second.release();
	});
});
