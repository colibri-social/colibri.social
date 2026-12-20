import { expect, waitFor } from "storybook/test";

export const frames = (count = 2) => {
	return new Promise<void>((resolve) => {
		const step = (left: number) => {
			if (left <= 0) {
				resolve();

				return;
			}

			requestAnimationFrame(() => step(left - 1));
		};

		step(count);
	});
};

export const sleep = (ms: number) => {
	return new Promise<void>((resolve) => setTimeout(resolve, ms));
};

export const scrollerOf = (canvas: HTMLElement) => {
	return canvas.querySelector<HTMLElement>(
		"[data-message-list-scroller]",
	) as HTMLElement;
};

export const distanceOf = (scroller: HTMLElement) => {
	return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
};

export const articlesOf = (canvas: HTMLElement) => {
	return Array.from(
		canvas.querySelectorAll<HTMLElement>("article[data-message-key]"),
	);
};

export const visibleArticle = (canvas: HTMLElement) => {
	const scroller = scrollerOf(canvas);
	const box = scroller.getBoundingClientRect();

	return articlesOf(canvas)
		.filter((article) => {
			const rect = article.getBoundingClientRect();

			return (
				rect.height > 0 &&
				rect.top >= box.top + 20 &&
				rect.bottom <= box.bottom - 20
			);
		})
		.sort(
			(a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
		)[0];
};

export const topWithin = (element: HTMLElement, scroller: HTMLElement) => {
	return (
		element.getBoundingClientRect().top - scroller.getBoundingClientRect().top
	);
};

export const inView = (element: HTMLElement, scroller: HTMLElement) => {
	const rect = element.getBoundingClientRect();
	const box = scroller.getBoundingClientRect();

	return rect.bottom > box.top && rect.top < box.bottom;
};

export const settled = async (canvas: HTMLElement) => {
	await waitFor(
		() => {
			const content = canvas.querySelector<HTMLElement>(
				"[data-message-list-content]",
			);

			expect(content?.style.opacity).toBe("");
		},
		{ timeout: 3000 },
	);

	await frames(3);
};

export const scrollTo = async (scroller: HTMLElement, top: number) => {
	scroller.scrollTop = top;
	await frames(3);
};
