import { DEVICE_KEYS } from "../../data/device-prefs";
import { readStoredJSON, writeStoredJSON } from "../../data/persist";

type Binding = (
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
	defaults: readonly Binding[];
	repeatable: boolean;
};

const definitions = {
	"channel.previous": {
		defaults: [{ key: "ArrowUp", alt: true }],
		repeatable: true,
	},
	"channel.next": {
		defaults: [{ key: "ArrowDown", alt: true }],
		repeatable: true,
	},
	"channel.previousUnread": {
		defaults: [{ key: "ArrowUp", alt: true, shift: true }],
		repeatable: true,
	},
	"channel.nextUnread": {
		defaults: [{ key: "ArrowDown", alt: true, shift: true }],
		repeatable: true,
	},
	"channel.previousMention": {
		defaults: [{ key: "ArrowUp", alt: true, shift: true, mod: true }],
		repeatable: true,
	},
	"channel.nextMention": {
		defaults: [{ key: "ArrowDown", alt: true, shift: true, mod: true }],
		repeatable: true,
	},
	"space.previous": {
		defaults: [{ key: "ArrowUp", ctrl: true, alt: true }],
		repeatable: true,
	},
	"space.next": {
		defaults: [{ key: "ArrowDown", ctrl: true, alt: true }],
		repeatable: true,
	},
	"message.reply": { defaults: [{ key: "r" }], repeatable: false },
	"message.forward": { defaults: [{ key: "f" }], repeatable: false },
	"composer.focusHistory": { defaults: [{ key: "Escape" }], repeatable: false },
	"settings.open": { defaults: [{ key: ",", mod: true }], repeatable: false },
} satisfies Record<string, ActionDefinition>;

type Action = keyof typeof definitions;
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

	for (const action of Object.keys(definitions) as Action[]) {
		const bindings = stored[action];

		if (Array.isArray(bindings) && bindings.every(isBinding)) {
			overrides[action] = bindings;
		}
	}

	return overrides;
};

export const createShortcuts = (mac: boolean) => {
	let overrides = storedOverrides();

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

	const persist = () => {
		writeStoredJSON(
			DEVICE_KEYS.shortcutOverrides,
			Object.keys(overrides).length ? overrides : undefined,
		);
	};

	// An empty list disables keyboard access. Reset removes the override and restores defaults.
	const set = (action: Action, bindings: readonly Binding[]) => {
		if (!bindings.every(isBinding)) return false;

		overrides[action] = bindings.map((binding) => ({ ...binding }));
		persist();

		return true;
	};

	const reset = (action?: Action) => {
		if (action) delete overrides[action];
		else overrides = {};

		persist();
	};

	const bindingsFor = (action: Action): readonly Binding[] => {
		return (overrides[action] ?? definitions[action].defaults).map(
			(binding) => ({
				...binding,
			}),
		);
	};

	// The first available match wins. A consumed event stays claimed as it bubbles.
	const dispatch = (event: KeyboardEvent, available: Actions) => {
		if (
			event.defaultPrevented ||
			event.isComposing ||
			event.getModifierState("AltGraph")
		) {
			return false;
		}

		for (const action of Object.keys(available) as Action[]) {
			const run = available[action];
			const bindings = overrides[action] ?? definitions[action].defaults;

			if (!run || !bindings.some((binding) => matches(event, binding))) {
				continue;
			}

			event.preventDefault();

			if (!event.repeat || definitions[action].repeatable) run();

			return true;
		}

		return false;
	};

	return { set, reset, bindingsFor, dispatch };
};
