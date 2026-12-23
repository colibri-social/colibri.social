import { type Accessor, createSignal, untrack } from "solid-js";
import type { VirtualizerHandle } from "virtua/solid";
import {
	captureVirtualAnchor,
	resolveVirtualAnchor,
	type VirtualAnchor,
} from "../../utils/virtual-anchor";

export type OpenAnchorOptions = {
	scroller: Accessor<HTMLElement | undefined>;
	handle: () => VirtualizerHandle | undefined;
	keys: () => readonly string[];
	indexOf: () => ReadonlyMap<string, number>;
	startMargin: Accessor<number>;
};

export const createOpenAnchor = (options: OpenAnchorOptions) => {
	const [anchor, setAnchor] = createSignal<VirtualAnchor>();

	const indexIn = (target: VirtualAnchor | undefined) => {
		const indexOf = options.indexOf();

		for (const candidate of target?.candidates ?? []) {
			const index = indexOf.get(candidate.key);

			if (index !== undefined) return index;
		}

		return undefined;
	};

	const adopt = (next: VirtualAnchor | undefined) => {
		const index = untrack(() => indexIn(next));

		setAnchor(index === undefined ? undefined : next);

		return index;
	};

	const restore = (target: VirtualAnchor) => {
		const element = options.scroller();
		const handle = options.handle();

		if (!element || !handle) return;

		const top = resolveVirtualAnchor(
			target,
			(key) => options.indexOf().get(key),
			handle,
			untrack(options.startMargin),
		);

		if (top !== undefined && Math.abs(top - element.scrollTop) > 0.5) {
			element.scrollTop = top;
		}
	};

	const apply = () => {
		const current = untrack(anchor);

		if (current) restore(current);
	};

	const capture = (keys = untrack(options.keys)) => {
		const element = options.scroller();
		const handle = options.handle();

		if (!element || !handle) return undefined;

		return captureVirtualAnchor(
			handle,
			keys,
			element.scrollTop,
			untrack(options.startMargin),
		);
	};

	return {
		active: () => anchor() !== undefined,
		index: () => indexIn(anchor()),
		clear: () => setAnchor(undefined),
		adopt,
		apply,
		restore,
		capture,
	};
};
