import { cx } from "@colibri-social/ui";
import { For, type JSX, onCleanup, onMount, Show } from "solid-js";
import { isSheetLayer, type Layer } from "./layers";
import { PaneProvider } from "./pane";
import { type Stack, StackContext } from "./stack";

const EMPTY_PANE_COPY: Record<string, string> = {
	spaces: "Pick a channel to read it here.",
	inbox: "Pick a notification to open it here.",
};

const EmptyPane = (props: { stack: Stack }) => {
	const copy = () => {
		return (
			EMPTY_PANE_COPY[props.stack.root().tab] ??
			"Pick something from the list to open it here."
		);
	};

	return (
		<div
			data-split-empty=""
			class="absolute inset-y-0 right-0 flex items-center justify-center bg-background px-safe-offset-6 text-sm text-muted-foreground"
			style={{ left: `${props.stack.splitColumns().paneLeft}px` }}
		>
			{copy()}
		</div>
	);
};

const LayerFrame = (props: {
	stack: Stack;
	index: number;
	children: JSX.Element;
}) => {
	let frame: HTMLDivElement | undefined;
	let scrim: HTMLDivElement | undefined;
	let edge: HTMLDivElement | undefined;
	const index = props.index;
	const sheet = index > 0 && isSheetLayer(props.stack.mounted()[index - 1]);

	onMount(() => {
		if (!frame) return;

		const entry = { frame, scrim, edge };

		props.stack.registerFrame(index, entry);
		onCleanup(() => props.stack.unregisterFrame(index, entry));

		if (sheet) onCleanup(props.stack.bindSheet(frame, index));
	});

	const splitDetailRoot = () => {
		return index === 1 && props.stack.split();
	};

	const inactive = () => {
		if (index === 0 && props.stack.split()) return false;

		return props.stack.activeDepth() !== index;
	};

	return (
		<>
			<Show when={index > 0}>
				<div
					ref={scrim}
					aria-hidden="true"
					data-pane-scrim=""
					class="pointer-events-none absolute inset-0 bg-black"
					style={{ "z-index": index * 2, visibility: "hidden", opacity: 0 }}
				/>
			</Show>
			<div
				ref={frame}
				data-pane=""
				data-pane-index={index}
				data-pane-sheet={sheet ? "" : undefined}
				data-pane-active={inactive() ? undefined : ""}
				aria-hidden={inactive() || undefined}
				class="absolute inset-0 isolate"
				style={{ "z-index": index * 2 + 1 }}
			>
				<Show when={index > 0}>
					<div
						ref={edge}
						aria-hidden="true"
						data-pane-edge=""
						class="pointer-events-none absolute inset-y-0 right-full w-6 bg-linear-to-l from-black/35 to-transparent"
						style={{ visibility: "hidden" }}
					/>
				</Show>
				<div
					data-pane-surface=""
					class={cx(
						"absolute inset-0 flex flex-col overflow-hidden bg-background",
						"side-column-clear",
						index === 0 && "in-data-split:border-r in-data-split:border-border",
					)}
				>
					<PaneProvider
						value={{
							index,
							visible: () => !inactive(),
							splitDetailRoot,
						}}
					>
						{props.children}
					</PaneProvider>
				</div>
			</div>
		</>
	);
};

export const LayerStack = (props: {
	stack: Stack;
	base: JSX.Element;
	renderLayer: (layer: Layer) => JSX.Element;
}) => {
	return (
		<StackContext.Provider value={props.stack}>
			<div
				ref={(node) => props.stack.attach(node)}
				data-pane-stack=""
				data-split={props.stack.split() ? "" : undefined}
				class="relative h-full w-full overflow-hidden overscroll-none"
			>
				<Show when={props.stack.split()}>
					<EmptyPane stack={props.stack} />
				</Show>
				<LayerFrame stack={props.stack} index={0}>
					{props.base}
				</LayerFrame>
				<For each={props.stack.mounted()}>
					{(layer, index) => (
						<LayerFrame stack={props.stack} index={index() + 1}>
							{props.renderLayer(layer)}
						</LayerFrame>
					)}
				</For>
			</div>
		</StackContext.Provider>
	);
};
