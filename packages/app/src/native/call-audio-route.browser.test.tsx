import type { CallOutputRoute } from "@colibri-social/ui";
import { createRoot, createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import {
	type CallAudioRoutePort,
	createCallAudioRoutes,
} from "./call-audio-route";

const SPEAKER: CallOutputRoute = {
	id: "speaker",
	kind: "speaker",
	name: null,
	active: true,
};

const fakePort = (initial: CallOutputRoute[]) => {
	let routes = initial;
	const listeners = new Set<() => void>();

	const port: CallAudioRoutePort = {
		list: () => routes,
		select: vi.fn(),
		refresh: vi.fn(),
		onChange: (listener) => {
			listeners.add(listener);

			return () => listeners.delete(listener);
		},
	};

	const change = (next: CallOutputRoute[]) => {
		routes = next;

		for (const listener of listeners) listener();
	};

	return { port, change, listeners };
};

describe("createCallAudioRoutes", () => {
	it("lists routes only during a call and asks the native side to refresh", () => {
		const { port } = fakePort([SPEAKER]);

		const { output, setInCall, dispose } = createRoot((dispose) => {
			const [inCall, setInCall] = createSignal(false);

			return {
				output: createCallAudioRoutes(inCall, port),
				setInCall,
				dispose,
			};
		});

		expect(output.routes()).toEqual([]);

		setInCall(true);

		expect(output.routes()).toEqual([SPEAKER]);
		expect(port.refresh).toHaveBeenCalledTimes(1);

		setInCall(false);

		expect(output.routes()).toEqual([]);

		dispose();
	});

	it("follows route changes and forwards a selection", () => {
		const { port, change, listeners } = fakePort([SPEAKER]);

		const { output, dispose } = createRoot((dispose) => {
			return { output: createCallAudioRoutes(() => true, port), dispose };
		});

		change([{ ...SPEAKER, active: false }]);

		expect(output.routes()).toEqual([{ ...SPEAKER, active: false }]);

		output.select("earpiece");

		expect(port.select).toHaveBeenCalledWith("earpiece");

		dispose();

		expect(listeners.size).toBe(0);
	});
});
