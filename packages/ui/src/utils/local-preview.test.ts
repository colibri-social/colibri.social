import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLocalPreview } from "./local-preview";

vi.mock("solid-js", async () => {
	// @ts-expect-error
	return await import("solid-js/dist/solid.js");
});

class FakeImage {
	static created: FakeImage[] = [];

	private listeners = new Map<string, Set<() => void>>();

	src = "";

	constructor() {
		FakeImage.created.push(this);
	}

	addEventListener = (type: string, listener: () => void) => {
		const set = this.listeners.get(type) ?? new Set();

		set.add(listener);
		this.listeners.set(type, set);
	};

	removeEventListener = (type: string, listener: () => void) => {
		this.listeners.get(type)?.delete(listener);
	};

	fire = (type: "load" | "error") => {
		for (const listener of this.listeners.get(type) ?? []) listener();
	};
}

const file = (name: string) => {
	return new File(["x"], name, { type: "image/png" });
};

const latestImage = () => {
	const image = FakeImage.created.at(-1);

	if (!image) throw new Error("No image preload started");

	return image;
};

let blobCount = 0;

beforeEach(() => {
	blobCount = 0;
	FakeImage.created = [];
	vi.stubGlobal("Image", FakeImage);

	vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
		blobCount += 1;

		return `blob:${blobCount}`;
	});

	vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const setup = (initial: string | undefined) => {
	return createRoot((dispose) => {
		const [remote, setRemote] = createSignal(initial);
		const [removed, setRemoved] = createSignal(false);

		const preview = createLocalPreview(() =>
			removed() ? undefined : remote(),
		);

		return { preview, setRemote, setRemoved, dispose };
	});
};

describe("createLocalPreview", () => {
	it("shows the controlled source until a file is set", () => {
		const { preview, dispose } = setup("https://cdn.test/old.png");

		expect(preview.src()).toBe("https://cdn.test/old.png");
		preview.set(file("new.png"));
		expect(preview.src()).toBe("blob:1");
		dispose();
	});

	it("keeps a pick made after a remove", () => {
		const { preview, setRemoved, dispose } = setup("https://cdn.test/old.png");

		preview.clear();
		setRemoved(true);
		expect(preview.src()).toBeUndefined();
		setRemoved(false);
		preview.set(file("new.png"));
		expect(preview.src()).toBe("blob:1");
		dispose();
	});

	it("keeps the blob until the new source has loaded", () => {
		const { preview, setRemote, dispose } = setup("https://cdn.test/old.png");

		preview.set(file("new.png"));
		setRemote("https://cdn.test/new.png");
		expect(preview.src()).toBe("blob:1");

		const image = latestImage();

		expect(image.src).toBe("https://cdn.test/new.png");
		image.fire("load");
		expect(preview.src()).toBe("https://cdn.test/new.png");
		expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:1");
		dispose();
	});

	it("shows no flash when a stale source returns before the new one", () => {
		const { preview, setRemote, dispose } = setup("https://cdn.test/old.png");

		preview.set(file("new.png"));
		setRemote("https://cdn.test/new.png");

		const fresh = latestImage();

		setRemote("https://cdn.test/old.png");
		fresh.fire("load");
		expect(preview.src()).toBe("blob:1");
		expect(FakeImage.created).toHaveLength(1);
		setRemote("https://cdn.test/new.png");
		latestImage().fire("load");
		expect(preview.src()).toBe("https://cdn.test/new.png");
		dispose();
	});

	it("clears at once when the source goes away", () => {
		const { preview, setRemote, dispose } = setup("https://cdn.test/old.png");

		preview.set(file("new.png"));
		setRemote(undefined);
		expect(preview.src()).toBeUndefined();
		expect(FakeImage.created).toHaveLength(0);
		dispose();
	});

	it("keeps a newer pick when an older preload finishes", () => {
		const { preview, setRemote, dispose } = setup("https://cdn.test/old.png");

		preview.set(file("first.png"));
		setRemote("https://cdn.test/first.png");

		const image = latestImage();

		preview.set(file("second.png"));
		image.fire("load");
		expect(preview.src()).toBe("blob:2");
		dispose();
	});
});
