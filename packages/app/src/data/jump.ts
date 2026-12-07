import type { SpaceRef } from "@colibri-social/sdk";
import { createSignal, untrack } from "solid-js";

export type JumpRequest = {
	channel: SpaceRef;
	rkey: string;
	via?: "link" | "notification";
};

export const createJumpRequests = () => {
	const [pending, setPending] = createSignal<JumpRequest>();

	return {
		pending,
		request: (next: JumpRequest) => setPending(next),
		peek: (channel: SpaceRef) => {
			const current = untrack(pending);

			return current?.channel === channel ? current.rkey : undefined;
		},
		take: (channel: SpaceRef) => {
			const current = pending();

			if (current?.channel !== channel) return undefined;

			setPending(undefined);

			return current.rkey;
		},
	};
};
