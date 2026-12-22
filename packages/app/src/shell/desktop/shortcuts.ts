import { createSignal } from "solid-js";
import { DEVICE_KEYS } from "../../data/device-prefs";
import { readStoredJSON, writeStoredJSON } from "../../data/persist";

export type Binding = (
	| { key: string; code?: never }
	| { code: string; key?: never }
) & {
	mod?: boolean;
	ctrl?: boolean;
	meta?: boolean;
	alt?: boolean;
	shift?: boolean;
};

type ActionDefinition = {
	label: string;
	group: "Navigation" | "Messages" | "General" | "While selecting messages";
	defaults: readonly Binding[];
	repeatable: boolean;
};

export const shortcutDefinitions = {
	"channel.previous": {
		label: "Previous channel",
		group: "Navigation",
		defaults: [{ key: "ArrowUp", alt: true }],
		repeatable: true,
	},
	"channel.next": {
		label: "Next channel",
		group: "Navigation",
		defaults: [{ key: "ArrowDown", alt: true }],
		repeatable: true,
	},
	"channel.previousUnread": {
		label: "Previous unread channel",
		group: "Navigation",
		defaults: [{ key: "ArrowUp", alt: true, shift: true }],
		repeatable: true,
	},
	"channel.nextUnread": {
		label: "Next unread channel",
		group: "Navigation",
		defaults: [{ key: "ArrowDown", alt: true, shift: true }],
		repeatable: true,
	},
	"channel.previousMention": {
		label: "Previous channel with mentions",
		group: "Navigation",
		defaults: [{ key: "ArrowUp", alt: true, shift: true, mod: true }],
		repeatable: true,
	},
	"channel.nextMention": {
		label: "Next channel with mentions",
		group: "Navigation",
		defaults: [{ key: "ArrowDown", alt: true, shift: true, mod: true }],
		repeatable: true,
	},
	"space.previous": {
		label: "Previous Space",
		group: "Navigation",
		defaults: [{ key: "ArrowUp", ctrl: true, alt: true }],
		repeatable: true,
	},
	"space.next": {
		label: "Next Space",
		group: "Navigation",
		defaults: [{ key: "ArrowDown", ctrl: true, alt: true }],
		repeatable: true,
	},
	"message.reply": {
		label: "Reply to the focused message",
		group: "Messages",
		defaults: [{ key: "r" }],
		repeatable: false,
	},
	"message.forward": {
		label: "Forward the focused message",
		group: "Messages",
		defaults: [{ key: "f" }],
		repeatable: false,
	},
	"message.move": {
		label: "Move the focused message",
		group: "Messages",
		defaults: [{ key: "m" }],
		repeatable: false,
	},
	"composer.focus": {
		label: "Return to the composer",
		group: "Messages",
		defaults: [{ key: "Enter" }],
		repeatable: false,
	},
	"composer.focusHistory": {
		label: "Focus history from the composer",
		group: "Messages",
		defaults: [{ key: "Escape" }],
		repeatable: false,
	},
	"selection.toggle": {
		label: "Toggle the focused message",
		group: "While selecting messages",
		defaults: [{ key: " " }],
		repeatable: false,
	},
	"selection.extendPrevious": {
		label: "Extend selection up",
		group: "While selecting messages",
		defaults: [{ key: "ArrowUp", shift: true }],
		repeatable: true,
	},
	"selection.extendNext": {
		label: "Extend selection down",
		group: "While selecting messages",
		defaults: [{ key: "ArrowDown", shift: true }],
		repeatable: true,
	},
	"selection.move": {
		label: "Choose a move destination",
		group: "While selecting messages",
		defaults: [{ key: "Enter" }],
		repeatable: false,
	},
	"settings.open": {
		label: "Open Settings",
		group: "General",
		defaults: [{ key: ",", mod: true }],
		repeatable: false,
	},
	"shortcuts.open": {
		label: "Show keyboard shortcuts",
		group: "General",
		defaults: [{ key: "/", mod: true }],
		repeatable: false,
	},
} satisfies Record<string, ActionDefinition>;

export type Action = keyof typeof shortcutDefinitions;
type Overrides = Partial<Record<Action, readonly Binding[]>>;
type Actions = Partial<Record<Action, () => void>>;

const modifiers = new Set(["mod", "ctrl", "meta", "alt", "shift"]);

const isRecord = (value: unknown): value is Record<string, unknown> => {
	return typeof value === "object" && value !== null && !Array.isArray(value);
};

const isBinding = (value: unknown): value is Binding => {
	if (
		!isRecord(value) ||
		Object.hasOwn(value, "key") === Object.hasOwn(value, "code")
	) {
		return false;
	}

	for (const [name, part] of Object.entries(value)) {
		if (name === "key" || name === "code") {
			if (typeof part !== "string" || !part || part === "Unidentified") {
				return false;
			}

			if (part.trim() !== part && !(name === "key" && part === " ")) {
				return false;
			}
		} else if (!modifiers.has(name) || typeof part !== "boolean") {
			return false;
		}
	}

	return true;
};

const storedOverrides = () => {
	const stored = readStoredJSON(DEVICE_KEYS.shortcutOverrides, isRecord);
	const overrides: Overrides = {};

	if (!stored) return overrides;

	for (const action of Object.keys(shortcutDefinitions) as Action[]) {
		const bindings = stored[action];

		if (Array.isArray(bindings) && bindings.every(isBinding)) {
			overrides[action] = bindings;
		}
	}

	return overrides;
};

export const createShortcuts = (mac: boolean) => {
	const [overrides, setOverrides] = createSignal(storedOverrides());

	const matches = (event: KeyboardEvent, binding: Binding) => {
		if (event.ctrlKey !== !!(binding.ctrl || (!mac && binding.mod))) {
			return false;
		}

		if (event.metaKey !== !!(binding.meta || (mac && binding.mod))) {
			return false;
		}

		if (event.altKey !== !!binding.alt || event.shiftKey !== !!binding.shift) {
			return false;
		}

		if (binding.code !== undefined) return event.code === binding.code;

		return event.key.toLowerCase() === binding.key.toLowerCase();
	};

	const persist = (next: Overrides) => {
		setOverrides(next);

		writeStoredJSON(
			DEVICE_KEYS.shortcutOverrides,
			Object.keys(next).length ? next : undefined,
		);
	};

	// An empty list disables keyboard access. Reset removes the override and restores defaults.
	const set = (action: Action, bindings: readonly Binding[]) => {
		if (!bindings.every(isBinding)) return false;

		persist({
			...overrides(),
			[action]: bindings.map((binding) => ({ ...binding })),
		});

		return true;
	};

	const reset = (action?: Action) => {
		const next = action ? { ...overrides() } : {};

		if (action) delete next[action];

		persist(next);
	};

	const bindingsFor = (action: Action): readonly Binding[] => {
		return (overrides()[action] ?? shortcutDefinitions[action].defaults).map(
			(binding) => ({
				...binding,
			}),
		);
	};

	// The first available match wins. A consumed event stays claimed as it bubbles.
	const dispatch = (
		event: KeyboardEvent,
		available: Actions,
		{ allowRepeat = true }: { allowRepeat?: boolean } = {},
	) => {
		if (
			event.defaultPrevented ||
			event.isComposing ||
			event.getModifierState("AltGraph")
		) {
			return false;
		}

		for (const action of Object.keys(available) as Action[]) {
			const run = available[action];

			const bindings =
				overrides()[action] ?? shortcutDefinitions[action].defaults;

			if (!run || !bindings.some((binding) => matches(event, binding))) {
				continue;
			}

			event.preventDefault();

			if (
				!event.repeat ||
				(allowRepeat && shortcutDefinitions[action].repeatable)
			) {
				run();
			}

			return true;
		}

		return false;
	};

	return { mac, set, reset, bindingsFor, dispatch };
};
