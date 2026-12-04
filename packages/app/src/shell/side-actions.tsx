import { createSignal, type JSX, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { usePane } from "./pane";

const [host, setHost] = createSignal<HTMLElement>();

export const SideActionsHost = () => {
	return (
		<div
			ref={setHost}
			data-side-actions=""
			class="pointer-events-none fixed top-(--side-column-top,0px) right-[calc(var(--side-column-center,22px)-22px)] z-40 hidden w-11 flex-col items-center gap-2 in-data-side-column:flex *:contents"
		/>
	);
};

export const SideAction = (props: { children: JSX.Element }) => {
	const pane = usePane();

	return (
		<Show when={pane.visible() && host()}>
			{(mount) => (
				<Portal mount={mount()}>
					<div
						class="pointer-events-auto flex flex-col items-center gap-2"
						style={{ order: pane.index }}
					>
						{props.children}
					</div>
				</Portal>
			)}
		</Show>
	);
};
