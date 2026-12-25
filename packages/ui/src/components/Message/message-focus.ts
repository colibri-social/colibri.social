export const messageRowFor = (origin: Element | null | undefined) => {
	return origin?.closest<HTMLElement>("[data-message-key]");
};

// Resume keyboard navigation before the overlay finishes closing.
export const focusContainingMessage = (origin: Element | null | undefined) => {
	const row = messageRowFor(origin);

	if (!row?.isConnected) return false;

	row.focus({ preventScroll: true });

	return document.activeElement === row;
};
