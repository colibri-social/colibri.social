import { describe, expect, it, vi } from "vitest";
import { createToolbarOwners, type ToolbarRow } from "./message-toolbar-owner";

const fakeRow = (held = false) => {
	const element = {} as Element;

	const row: ToolbarRow = {
		element: () => element,
		held: vi.fn(() => held),
		arrive: vi.fn(),
	};

	return { element, row };
};

const hitOn = (element: Element | null) => {
	return { closest: () => element };
};

describe("createToolbarOwners", () => {
	it("moves ownership to the row that claims last", () => {
		const owners = createToolbarOwners();
		const a = Symbol("a");
		const b = Symbol("b");

		owners.register(a, fakeRow().row);
		owners.register(b, fakeRow().row);
		owners.claim(a);
		owners.claim(b);

		expect(owners.owner()).toBe(b);
	});

	it("keeps a held owner when another row claims", () => {
		const owners = createToolbarOwners();
		const a = Symbol("a");
		const b = Symbol("b");

		owners.register(a, fakeRow(true).row);
		owners.register(b, fakeRow().row);
		owners.claim(a);
		owners.claim(b);

		expect(owners.owner()).toBe(a);
	});

	it("lets a newly held row take over from a held owner", () => {
		const owners = createToolbarOwners();
		const a = Symbol("a");
		const b = Symbol("b");

		owners.register(a, fakeRow(true).row);
		owners.register(b, fakeRow(true).row);
		owners.claim(a);
		owners.claim(b);

		expect(owners.owner()).toBe(b);
	});

	it("hands ownership to the row under the pointer after a scroll", () => {
		const owners = createToolbarOwners();
		const a = Symbol("a");
		const b = Symbol("b");
		const second = fakeRow();

		owners.register(a, fakeRow().row);
		owners.register(b, second.row);
		owners.claim(a);
		owners.resolve(hitOn(second.element), 10, 20);

		expect(owners.owner()).toBe(b);
		expect(second.row.arrive).toHaveBeenCalledWith(10, 20);
	});

	it("clears ownership when the pointer rests on no row", () => {
		const owners = createToolbarOwners();
		const a = Symbol("a");

		owners.register(a, fakeRow().row);
		owners.claim(a);
		owners.resolve(hitOn(null), 0, 0);

		expect(owners.owner()).toBeUndefined();
	});

	it("keeps a held owner through a scroll", () => {
		const owners = createToolbarOwners();
		const a = Symbol("a");
		const b = Symbol("b");
		const second = fakeRow();

		owners.register(a, fakeRow(true).row);
		owners.register(b, second.row);
		owners.claim(a);
		owners.resolve(hitOn(second.element), 0, 0);

		expect(owners.owner()).toBe(a);
		expect(second.row.arrive).not.toHaveBeenCalled();
	});

	it("releases ownership when the owner unregisters", () => {
		const owners = createToolbarOwners();
		const a = Symbol("a");
		const b = Symbol("b");

		owners.register(a, fakeRow().row);
		owners.register(b, fakeRow().row);
		owners.claim(a);

		expect(owners.unregister(b)).toBe(1);
		expect(owners.owner()).toBe(a);
		expect(owners.unregister(a)).toBe(0);
		expect(owners.owner()).toBeUndefined();
	});
});
