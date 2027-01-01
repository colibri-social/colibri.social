import { expect, it } from "vitest";
import {
	renderTaskbarBadge,
	setTaskbarBadge,
	taskbarBadgeLabel,
} from "./taskbar-badge";

const fakeWindow = (scale: () => Promise<number>) => {
	const icons: (Uint8Array | undefined)[] = [];

	const target = {
		scaleFactor: scale,
		setOverlayIcon: async (icon?: Uint8Array) => {
			icons.push(icon);
		},
	};

	return { icons, resolve: async () => target };
};

const decode = async (png: Uint8Array) => {
	const bitmap = await createImageBitmap(new Blob([new Uint8Array(png)]));
	const canvas = document.createElement("canvas");

	canvas.width = bitmap.width;
	canvas.height = bitmap.height;

	const context = canvas.getContext("2d") as CanvasRenderingContext2D;

	context.drawImage(bitmap, 0, 0);

	return {
		width: bitmap.width,
		height: bitmap.height,
		alphaAt: (x: number, y: number) => {
			return context.getImageData(x, y, 1, 1).data[3];
		},
		textRows: () => {
			const { data, width, height } = context.getImageData(
				0,
				0,
				bitmap.width,
				bitmap.height,
			);

			return Array.from({ length: height }, (_, y) => y).filter((y) =>
				Array.from({ length: width }, (_, x) => x).some(
					(x) => (data[(y * width + x) * 4 + 1] ?? 0) > 160,
				),
			);
		},
	};
};

it("caps the label at 9+ and leaves it out without pings", () => {
	expect([0, 1, 9, 10, 120].map(taskbarBadgeLabel)).toEqual([
		undefined,
		"1",
		"9",
		"9+",
		"9+",
	]);
});

it("renders a filled circle with transparent corners", async () => {
	const image = await decode(await renderTaskbarBadge("9+", 24));

	expect([image.width, image.height]).toEqual([24, 24]);
	expect(image.alphaAt(0, 0)).toBe(0);
	expect(image.alphaAt(23, 23)).toBe(0);
	expect(image.alphaAt(12, 12)).toBe(255);
	expect(image.alphaAt(12, 2)).toBe(255);
});

it("keeps the capped label from sitting below the center", async () => {
	document.documentElement.style.setProperty("--destructive-fill", "#db333d");

	document.documentElement.style.setProperty(
		"--destructive-foreground",
		"#ffffff",
	);

	const rows = (await decode(await renderTaskbarBadge("9+", 16))).textRows();
	const above = rows[0] as number;
	const below = 15 - (rows.at(-1) as number);

	document.documentElement.removeAttribute("style");

	expect(above).toBeLessThanOrEqual(below);
});

it("renders at the scale of the window", async () => {
	const { icons, resolve } = fakeWindow(async () => 1.5);

	await setTaskbarBadge(3, resolve);

	expect((await decode(icons[0] as Uint8Array)).width).toBe(24);
});

it("drops a render that a clear overtook", async () => {
	let release: (scale: number) => void = () => {};

	const scale = new Promise<number>((resolve) => {
		release = resolve;
	});

	const { icons, resolve } = fakeWindow(() => scale);
	const render = setTaskbarBadge(3, resolve);

	await setTaskbarBadge(0, resolve);
	release(1);
	await render;

	expect(icons).toEqual([undefined]);
});
