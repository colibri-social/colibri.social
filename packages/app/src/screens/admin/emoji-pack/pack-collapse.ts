import { createSignal } from "solid-js";

export const packCollapseKey = (owner: string, section: string) => {
	return `colibri:emoji-pack-collapsed:${owner}:${section}`;
};

const readCollapsed = (key: string) => {
	try {
		const value = localStorage.getItem(key);

		return value === null ? undefined : value === "1";
	} catch {
		return undefined;
	}
};

const writeCollapsed = (key: string, collapsed: boolean) => {
	try {
		localStorage.setItem(key, collapsed ? "1" : "0");
	} catch {}
};

export const createPackCollapse = (owner: () => string | undefined) => {
	const [state, setState] = createSignal<Readonly<Record<string, boolean>>>({});

	const collapsed = (section: string, fallback: boolean) => {
		const current = owner();

		if (!current) return fallback;

		const key = packCollapseKey(current, section);

		return state()[key] ?? readCollapsed(key) ?? fallback;
	};

	const setCollapsed = (section: string, value: boolean) => {
		const current = owner();

		if (!current) return;

		const key = packCollapseKey(current, section);

		setState((previous) => ({ ...previous, [key]: value }));
		writeCollapsed(key, value);
	};

	return { collapsed, setCollapsed };
};
