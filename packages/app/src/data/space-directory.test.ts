import { ColibriError } from "@colibri-social/lib";
import type { CommunityView, Did, LiveEvent } from "@colibri-social/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DataSource } from "./source";
import {
	CREATE_RECOVERY_WAIT_MS,
	createSpaceDirectory,
} from "./space-directory";

const CREATED = "did:plc:createdxxxxxxxxxxxxxxxxxxx" as Did;

const view = {
	did: CREATED,
	name: "Night Owls",
	viewer: { isMember: true },
} as unknown as CommunityView;

let listeners: Set<(event: LiveEvent) => void>;
let createCommunity: () => Promise<CommunityView>;

const emit = (step: string, community?: Did) => {
	for (const listener of listeners) {
		listener({
			$type: "communityProgressEvent",
			step,
			completed: 0,
			total: 5,
			...(community ? { community } : {}),
		});
	}
};

const directory = () => {
	const source = {
		subscribe: (listener: (event: LiveEvent) => void) => {
			listeners.add(listener);

			return () => listeners.delete(listener);
		},
		createCommunity: () => createCommunity(),
		getCommunity: async () => view,
	} as unknown as DataSource;

	const communities = {
		value: () => [view],
		refresh: async () => {},
		update: () => {},
	};

	return createSpaceDirectory(source, communities);
};

const upstreamTimeout = () => {
	return new ColibriError({
		code: "UpstreamFailure",
		status: 502,
		method: "social.colibri.beta.community.create",
	});
};

beforeEach(() => {
	listeners = new Set();
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("creating a Space", () => {
	it("opens the Space when the request fails but setup finishes", async () => {
		createCommunity = async () => {
			emit("creatingAccount");
			emit("creatingSpaces", CREATED);

			throw upstreamTimeout();
		};

		const result = directory().create({ name: "Night Owls" });

		await vi.advanceTimersByTimeAsync(30_000);

		emit("done", CREATED);

		await expect(result).resolves.toMatchObject({ community: view });
	});

	it("opens the Space when setup finished before the request failed", async () => {
		createCommunity = async () => {
			emit("creatingSpaces", CREATED);
			emit("done", CREATED);

			throw upstreamTimeout();
		};

		await expect(
			directory().create({ name: "Night Owls" }),
		).resolves.toMatchObject({ community: view });
	});

	it("reports the failure when setup never finishes", async () => {
		createCommunity = async () => {
			emit("creatingSpaces", CREATED);

			throw upstreamTimeout();
		};

		const result = directory().create({ name: "Night Owls" });
		const settled = expect(result).rejects.toBeInstanceOf(ColibriError);

		await vi.advanceTimersByTimeAsync(CREATE_RECOVERY_WAIT_MS);
		await settled;
	});

	it("reports a rejected request without waiting", async () => {
		createCommunity = async () => {
			throw new ColibriError({
				code: "InvalidRequest",
				status: 400,
				method: "social.colibri.beta.community.create",
			});
		};

		await expect(
			directory().create({ name: "Night Owls" }),
		).rejects.toMatchObject({ code: "InvalidRequest" });
	});
});
