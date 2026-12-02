import { createSignal, type JSX, onCleanup, onMount, Show } from "solid-js";

export const LiveWindow = (props: { children: JSX.Element }) => {
	let host: HTMLDivElement | undefined;
	let frame: number | undefined;
	const [live, setLive] = createSignal(false);

	const check = () => {
		frame = undefined;

		if (host?.isConnected && host.ownerDocument.defaultView) {
			setLive(true);

			return;
		}

		frame = requestAnimationFrame(check);
	};

	onMount(check);

	onCleanup(() => {
		if (frame !== undefined) cancelAnimationFrame(frame);
	});

	return (
		<div ref={host} class="contents">
			<Show when={live()}>{props.children}</Show>
		</div>
	);
};
