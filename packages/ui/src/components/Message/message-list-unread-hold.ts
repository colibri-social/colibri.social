import type { VirtualizerHandle } from "virtua/solid";

export type UnreadHoldOptions = {
	handle: () => VirtualizerHandle | undefined;
	indexOf: () => ReadonlyMap<string, number>;
	startMargin: () => number;
};

export const createUnreadHold = (options: UnreadHoldOptions) => {
	let held: string | undefined;

	const release = () => {
		held = undefined;
	};

	const limit = () => {
		const handle = options.handle();
		const index = held === undefined ? undefined : options.indexOf().get(held);

		if (index === undefined || !handle) return undefined;

		return options.startMargin() + handle.getItemOffset(index);
	};

	return {
		start: (key: string) => {
			held = key;
		},
		active: () => held !== undefined,
		movedTo: (key: string | undefined) => held !== undefined && held !== key,
		release,
		limit,
	};
};
