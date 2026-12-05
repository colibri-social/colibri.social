import { afterEach, describe, expect, it } from "vitest";
import {
	cornerInset,
	DISPLAY_GEOMETRY_EVENT,
	FOLD_CREASE_END_VAR,
	FOLD_CREASE_START_VAR,
	foldCrease,
	HEADER_CORNER_LEFT_VAR,
	installDisplayGeometry,
} from "./display-geometry";

const geometry = (overrides: object = {}) => {
	return {
		width: 951,
		height: 669,
		creases: [],
		corners: { topLeft: 0, topRight: 0, bottomLeft: 0, bottomRight: 0 },
		safeArea: { top: 0 },
		...overrides,
	};
};

describe("installDisplayGeometry", () => {
	let dispose: (() => void) | undefined;

	afterEach(() => {
		dispose?.();
		dispose = undefined;
		delete window.__colibriDisplayGeometryLast;
	});

	const send = (detail: object) => {
		window.dispatchEvent(
			new CustomEvent(DISPLAY_GEOMETRY_EVENT, { detail: geometry(detail) }),
		);
	};

	it("writes and clears the crease variables", () => {
		const root = document.createElement("div");

		dispose = installDisplayGeometry(root);
		send({ creases: [{ x: 455.5, y: 0, width: 40, height: 669 }] });

		expect(root.style.getPropertyValue(FOLD_CREASE_START_VAR)).toBe("455.5px");
		expect(root.style.getPropertyValue(FOLD_CREASE_END_VAR)).toBe("495.5px");
		expect(root.dataset.foldCrease).toBe("");
		expect(foldCrease()).toEqual({ start: 455.5, end: 495.5 });

		send({});

		expect(root.style.getPropertyValue(FOLD_CREASE_START_VAR)).toBe("");
		expect(root.dataset.foldCrease).toBeUndefined();
		expect(foldCrease()).toBeUndefined();
	});

	it("applies geometry that arrived before install", () => {
		const root = document.createElement("div");

		window.__colibriDisplayGeometryLast = geometry({
			corners: { topLeft: 60, topRight: 60, bottomLeft: 60, bottomRight: 60 },
			regularWidth: true,
		});

		dispose = installDisplayGeometry(root);

		expect(root.style.getPropertyValue(HEADER_CORNER_LEFT_VAR)).toBe(
			`${cornerInset(60, 22)}px`,
		);
	});

	it("skips the corner inset at compact width", () => {
		const root = document.createElement("div");

		window.__colibriDisplayGeometryLast = geometry({
			corners: { topLeft: 60, topRight: 60, bottomLeft: 60, bottomRight: 60 },
			regularWidth: false,
		});

		dispose = installDisplayGeometry(root);

		expect(root.style.getPropertyValue(HEADER_CORNER_LEFT_VAR)).toBe("0px");
	});
});
