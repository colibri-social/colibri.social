import type { BlobLocator } from "../../emoji/model.js";
import type { LiveEvent } from "../../events.js";
import type { Did, SpaceRef } from "../../types.js";

export type FrameContext = { emojiBlobUrl?: BlobLocator };

export const asSpace = (value: string): SpaceRef => {
	return value as SpaceRef;
};

export const asDid = (value: string): Did => {
	return value as Did;
};

export const CHANGE = ["create", "update", "delete"] as const;
export const TOGGLE = ["create", "delete"] as const;

export const layoutInvalidated = (community: string): LiveEvent => {
	return {
		$type: "layoutInvalidatedEvent",
		community: asDid(community),
	};
};

export const known = <const T extends string>(
	value: string,
	allowed: ReadonlyArray<T>,
): T | null => {
	return (allowed as ReadonlyArray<string>).includes(value)
		? (value as T)
		: null;
};
