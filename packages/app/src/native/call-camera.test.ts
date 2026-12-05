import { describe, expect, it } from "vitest";
import { installBackgroundCamera } from "./call-camera";

const setup = (
	state: { call?: boolean; camera?: boolean; pending?: boolean } = {},
) => {
	let camera = state.camera ?? true;
	let visibility: DocumentVisibilityState = "visible";
	let toggles = 0;
	const listeners = new Set<() => void>();

	const voice = {
		current: () =>
			(state.call ?? true)
				? ({ space: "space", channel: "channel" } as never)
				: undefined,
		camera: () => camera,
		cameraPending: () => state.pending ?? false,
		toggleCamera: () => {
			toggles += 1;
			camera = !camera;
		},
	};

	const target = {
		get visibilityState() {
			return visibility;
		},
		addEventListener: (_type: string, listener: () => void) => {
			listeners.add(listener);
		},
		removeEventListener: (_type: string, listener: () => void) => {
			listeners.delete(listener);
		},
	} as unknown as Pick<
		Document,
		"visibilityState" | "addEventListener" | "removeEventListener"
	>;

	const show = (next: DocumentVisibilityState) => {
		visibility = next;

		for (const listener of listeners) listener();
	};

	return {
		voice,
		target,
		show,
		listeners,
		toggles: () => toggles,
		camera: () => camera,
	};
};

describe("installBackgroundCamera", () => {
	it("turns the camera off when the iOS app goes to the background", () => {
		const env = setup();

		installBackgroundCamera(env.voice, { ios: true, target: env.target });

		env.show("hidden");

		expect(env.toggles()).toBe(1);
		expect(env.camera()).toBe(false);

		env.show("visible");

		expect(env.toggles()).toBe(1);
	});

	it("leaves the camera alone outside iOS", () => {
		const env = setup();

		installBackgroundCamera(env.voice, { ios: false, target: env.target });

		env.show("hidden");

		expect(env.toggles()).toBe(0);
		expect(env.listeners.size).toBe(0);
	});

	it("does nothing without a call, with the camera off, or while pending", () => {
		const cases = [
			setup({ call: false }),
			setup({ camera: false }),
			setup({ pending: true }),
		];

		for (const env of cases) {
			installBackgroundCamera(env.voice, { ios: true, target: env.target });
			env.show("hidden");

			expect(env.toggles()).toBe(0);
		}
	});

	it("stops listening once released", () => {
		const env = setup();

		const release = installBackgroundCamera(env.voice, {
			ios: true,
			target: env.target,
		});

		release();
		env.show("hidden");

		expect(env.toggles()).toBe(0);
	});
});
