import { ListGroup, Modal, ModalContent } from "@colibri-social/ui";
import { For } from "solid-js";
import { useDesktopShell } from "./context";
import { type Action, type Binding, shortcutDefinitions } from "./shortcuts";

type Row = { label: string } & ({ action: Action } | { keys: Binding[] });

const sections = new Map<string, Row[]>();

for (const action of Object.keys(shortcutDefinitions) as Action[]) {
	const { group, label } = shortcutDefinitions[action];
	const rows = sections.get(group) ?? [];

	rows.push({ label, action });
	sections.set(group, rows);
}

// These keys belong to their focused controls and are not remappable actions.
sections.get("While selecting messages")?.push({
	label: "Cancel selection",
	keys: [{ key: "Escape" }],
});

sections.set("With a message focused", [
	{
		label: "Previous or next message",
		keys: [{ key: "ArrowUp" }, { key: "ArrowDown" }],
	},
	{ label: "Move by one page", keys: [{ key: "PageUp" }, { key: "PageDown" }] },
	{
		label: "First or last loaded message",
		keys: [{ key: "Home" }, { key: "End" }],
	},
]);

sections.set("With a Space focused in the sidebar", [
	{
		label: "Move up or down",
		keys: [
			{ alt: true, key: "ArrowUp" },
			{ alt: true, key: "ArrowDown" },
		],
	},
	{
		label: "Move to start or end",
		keys: [
			{ alt: true, key: "Home" },
			{ alt: true, key: "End" },
		],
	},
]);

const names = new Map([
	["ArrowUp", "Up arrow"],
	["ArrowDown", "Down arrow"],
	["ArrowLeft", "Left arrow"],
	["ArrowRight", "Right arrow"],
	["PageUp", "Page Up"],
	["PageDown", "Page Down"],
	["Escape", "Esc"],
	[" ", "Space"],
	[",", "Comma"],
	["/", "Slash"],
]);

const symbols = new Map([
	["Up arrow", "↑"],
	["Down arrow", "↓"],
	["Left arrow", "←"],
	["Right arrow", "→"],
	["Comma", ","],
	["Slash", "/"],
]);

const KeyCombo = (props: { binding: Binding; mac: boolean }) => {
	const { binding, mac } = props;
	const keys: string[] = [];

	if (binding.ctrl || (binding.mod && !mac)) keys.push("Ctrl");
	if (binding.alt) keys.push(mac ? "Option" : "Alt");
	if (binding.shift) keys.push("Shift");
	if (binding.meta || (binding.mod && mac)) keys.push(mac ? "Command" : "Meta");

	if (binding.code !== undefined) {
		keys.push(`${binding.code} (physical)`);
	} else {
		const key = binding.key;

		keys.push(names.get(key) ?? (key.length === 1 ? key.toUpperCase() : key));
	}

	return (
		<span class="flex min-w-0 flex-wrap gap-1">
			<span class="sr-only">{keys.join(" + ")}</span>
			<span aria-hidden="true" class="flex min-w-0 flex-wrap gap-1">
				<For each={keys}>
					{(key) => (
						<kbd class="min-w-6 rounded-control-xs border border-border bg-background px-1.5 py-0.5 text-center font-sans text-sm font-medium wrap-anywhere">
							{symbols.get(key) ?? key}
						</kbd>
					)}
				</For>
			</span>
		</span>
	);
};

export function ShortcutReference(props: { compact?: boolean }) {
	const { shortcuts } = useDesktopShell();

	const bindings = (row: Row) => {
		return "action" in row ? shortcuts.bindingsFor(row.action) : row.keys;
	};

	return (
		<For each={[...sections]}>
			{([title, rows]) => (
				<ListGroup
					label={title}
					class={
						props.compact ? "mb-4 break-inside-avoid last:mb-0" : undefined
					}
				>
					<For each={rows}>
						{(row) => (
							<dl
								class="flex flex-wrap items-center justify-between gap-2"
								classList={{
									"px-3 py-1.5": props.compact,
									"px-4 py-3": !props.compact,
								}}
							>
								<dt
									class="font-medium"
									classList={{
										"text-sm": props.compact,
										"text-base": !props.compact,
									}}
								>
									{row.label}
								</dt>
								<dd class="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
									<For
										each={bindings(row)}
										fallback={
											<span class="text-sm text-muted-foreground">
												Disabled
											</span>
										}
									>
										{(binding, i) => (
											<>
												{i() > 0 && (
													<span class="text-xs text-muted-foreground">or</span>
												)}
												<KeyCombo binding={binding} mac={shortcuts.mac} />
											</>
										)}
									</For>
								</dd>
							</dl>
						)}
					</For>
				</ListGroup>
			)}
		</For>
	);
}

export const ShortcutDialog = (props: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) => {
	let origin: HTMLElement | undefined;
	let list: HTMLDivElement | undefined;

	return (
		<Modal open={props.open} onOpenChange={props.onOpenChange} keepKeyboard>
			<ModalContent
				title="Keyboard shortcuts"
				closeLabel="Close keyboard shortcuts"
				class="md:w-[940px] max-w-full"
				onOpenAutoFocus={(event) => {
					event.preventDefault();

					origin =
						document.activeElement instanceof HTMLElement
							? document.activeElement
							: undefined;

					list?.focus();
				}}
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					origin?.focus({ preventScroll: true });
					origin = undefined;
				}}
			>
				<div
					ref={list}
					tabIndex={-1}
					class="min-h-0 shrink! overflow-y-auto overscroll-contain outline-none"
				>
					<div class="columns-[410px] gap-5">
						<ShortcutReference compact />
					</div>
				</div>
			</ModalContent>
		</Modal>
	);
};
