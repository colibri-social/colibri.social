type BackTarget = { __colibriBack?: () => boolean };

export const registerSystemBack = (handle: () => boolean) => {
	const target = window as unknown as BackTarget;

	target.__colibriBack = handle;

	return () => {
		if (target.__colibriBack === handle) delete target.__colibriBack;
	};
};
