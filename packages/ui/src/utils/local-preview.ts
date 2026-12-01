import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	on,
	onCleanup,
	untrack,
} from "solid-js";

const ANIMATED_TYPES = new Set(["image/gif", "image/webp", "image/apng"]);

export type LocalPreview = {
	src: Accessor<string | undefined>;
	animated: Accessor<boolean | undefined>;
	set: (file: File) => void;
	clear: () => void;
};

export const createLocalPreview = (
	controlled: Accessor<string | undefined>,
): LocalPreview => {
	const [local, setLocal] = createSignal<{
		url: string;
		animated: boolean;
		replaced: string | undefined;
	}>();

	const revoke = () => {
		const current = local();

		if (current) URL.revokeObjectURL(current.url);
	};

	const clear = () => {
		revoke();
		setLocal(undefined);
	};

	const source = createMemo(controlled);

	const settle = (next: string | undefined) => {
		const pending = local();

		if (!pending || next === pending.replaced) return;

		if (next === undefined) {
			clear();

			return;
		}

		const image = new Image();

		const done = () => {
			if (local() === pending && source() === next) clear();
		};

		image.addEventListener("load", done);
		image.addEventListener("error", done);
		image.src = next;

		onCleanup(() => {
			image.removeEventListener("load", done);
			image.removeEventListener("error", done);
		});
	};

	createEffect(on(source, settle, { defer: true }));
	onCleanup(revoke);

	return {
		src: () => local()?.url ?? source(),
		animated: () => (local() ? local()?.animated : undefined),
		set: (file) => {
			revoke();

			setLocal({
				url: URL.createObjectURL(file),
				animated: ANIMATED_TYPES.has(file.type),
				replaced: untrack(source),
			});
		},
		clear,
	};
};
