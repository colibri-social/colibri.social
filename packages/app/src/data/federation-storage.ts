import type { KeyValueStore } from "@colibri-social/sdk";
import { FEDERATION_STORAGE_PREFIX } from "@colibri-social/sdk/federation";
import { readStored, writeStored } from "./persist";

type EnumerableStorage = Pick<Storage, "length" | "key" | "removeItem">;

export const browserStore: KeyValueStore = {
	get: readStored,
	set: (key, value) => writeStored(key, value),
	delete: (key) => writeStored(key, undefined),
};

const defaultStorage = (): EnumerableStorage | undefined => {
	return typeof localStorage === "undefined" ? undefined : localStorage;
};

export const clearFederationCache = (
	storage: EnumerableStorage | undefined = defaultStorage(),
) => {
	if (!storage) return;

	try {
		const keys: string[] = [];

		for (let index = 0; index < storage.length; index += 1) {
			const key = storage.key(index);

			if (key?.startsWith(FEDERATION_STORAGE_PREFIX)) keys.push(key);
		}

		for (const key of keys) storage.removeItem(key);
	} catch {}
};
