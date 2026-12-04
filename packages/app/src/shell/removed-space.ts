import { createEffect, on, untrack } from "solid-js";
import type { DataStore } from "../data/store";
import { moveOffRemovedSpace } from "../screens/admin/space-admin";
import type { Navigator } from "./stack";

export const followRemovedSpaces = (data: DataStore, stack: Navigator) => {
	createEffect(
		on(data.communities.value, (list, previous) => {
			if (!list || !previous) return;

			const kept = new Set(list.map((entry) => entry.did));

			untrack(() => {
				for (const entry of previous) {
					if (!kept.has(entry.did)) {
						moveOffRemovedSpace(stack, previous, entry.did);
					}
				}
			});
		}),
	);
};
