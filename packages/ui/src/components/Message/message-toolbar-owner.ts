import { createSignal, onCleanup, onMount } from "solid-js";

export type ToolbarRow = {
	element: () => Element | undefined;
	held: () => boolean;
	arrive: (x: number, y: number) => void;
};

type PointHit = Pick<Element, "closest"> | null;

const ROW_SELECTOR = "article[data-message]";

export const createToolbarOwners = () => {
	const rows = new Map<symbol, ToolbarRow>();
	const [owner, setOwner] = createSignal<symbol>();

	const ownerHeld = () => {
		const current = owner();

		return !!current && !!rows.get(current)?.held();
	};

	const register = (id: symbol, row: ToolbarRow) => {
		rows.set(id, row);

		return rows.size;
	};

	const unregister = (id: symbol) => {
		rows.delete(id);

		if (owner() === id) setOwner(undefined);

		return rows.size;
	};

	const claim = (id: symbol, held = !!rows.get(id)?.held()) => {
		if (owner() === id) return;
		if (ownerHeld() && !held) return;

		setOwner(id);
	};

	const rowAt = (hit: PointHit) => {
		const element = hit?.closest(ROW_SELECTOR);

		if (!element) return undefined;

		for (const [id, row] of rows) {
			if (row.element() === element) return id;
		}

		return undefined;
	};

	const resolve = (hit: PointHit, x: number, y: number) => {
		if (ownerHeld()) return;

		const id = rowAt(hit);

		setOwner(id);

		if (id) rows.get(id)?.arrive(x, y);
	};

	return { owner, register, unregister, claim, resolve };
};

const owners = createToolbarOwners();
let pointer: { x: number; y: number } | undefined;
let frame: number | undefined;

const notePointer = (event: PointerEvent) => {
	pointer =
		event.pointerType === "touch"
			? undefined
			: { x: event.clientX, y: event.clientY };
};

const dropPointer = (event: PointerEvent) => {
	if (!event.relatedTarget) pointer = undefined;
};

const resolveAfterScroll = () => {
	if (frame !== undefined || !pointer) return;

	frame = requestAnimationFrame(() => {
		frame = undefined;

		if (!pointer) return;

		const { x, y } = pointer;

		owners.resolve(document.elementFromPoint(x, y), x, y);
	});
};

const attach = () => {
	document.addEventListener("pointermove", notePointer, {
		capture: true,
		passive: true,
	});

	document.addEventListener("pointerout", dropPointer, {
		capture: true,
		passive: true,
	});

	document.addEventListener("scroll", resolveAfterScroll, {
		capture: true,
		passive: true,
	});
};

const detach = () => {
	document.removeEventListener("pointermove", notePointer, { capture: true });
	document.removeEventListener("pointerout", dropPointer, { capture: true });
	document.removeEventListener("scroll", resolveAfterScroll, { capture: true });

	if (frame !== undefined) cancelAnimationFrame(frame);

	frame = undefined;
	pointer = undefined;
};

export const useToolbarOwner = (row: ToolbarRow) => {
	const id = Symbol();
	let registered = false;

	onMount(() => {
		registered = true;

		if (owners.register(id, row) === 1) attach();
	});

	onCleanup(() => {
		if (!registered) return;

		registered = false;

		if (owners.unregister(id) === 0) detach();
	});

	return {
		owns: () => owners.owner() === id,
		claim: () => owners.claim(id, row.held()),
	};
};
