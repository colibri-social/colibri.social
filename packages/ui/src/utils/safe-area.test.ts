import { describe, expect, it } from "vitest";
import { usePopperOverflowPadding } from "./safe-area";

describe("usePopperOverflowPadding", () => {
	it("keeps per-side padding and formats as the base in CSS", () => {
		const padding = usePopperOverflowPadding(16)();

		expect({ ...(padding as unknown as object) }).toEqual({
			top: 16,
			right: 16,
			bottom: 16,
			left: 16,
		});

		expect(`${padding}px`).toBe("16px");
	});
});
