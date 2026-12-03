export const spaceNameOf = (space: { name?: string }) => {
	return space.name?.trim() || "This Space";
};
