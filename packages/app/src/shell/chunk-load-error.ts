export const CHUNK_LOAD_MESSAGES = [
	"dynamically imported module",
	"Importing a module script failed",
];

const RELOAD_KEY = "colibri:chunk-reload";
const RELOAD_COOLDOWN_MS = 30_000;
const MAX_CAUSE_DEPTH = 8;

type ReloadEnvironment = {
	storage: Pick<Storage, "getItem" | "setItem">;
	reload: () => void;
	now: () => number;
};

const matchesChunkMessage = (value: unknown) => {
	const message = value instanceof Error ? value.message : String(value);

	return CHUNK_LOAD_MESSAGES.some((needle) => message.includes(needle));
};

export const isChunkLoadError = (error: unknown): boolean => {
	let current = error;

	for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth++) {
		if (current === undefined || current === null) return false;

		if (matchesChunkMessage(current)) return true;

		current = current instanceof Error ? current.cause : undefined;
	}

	return false;
};

const browserEnvironment = (): ReloadEnvironment => {
	return {
		storage: window.sessionStorage,
		reload: () => window.location.reload(),
		now: () => Date.now(),
	};
};

export const reloadForNewBuild = (
	environment: ReloadEnvironment = browserEnvironment(),
): boolean => {
	try {
		const last = Number(environment.storage.getItem(RELOAD_KEY));
		const now = environment.now();

		if (last && now - last < RELOAD_COOLDOWN_MS) return false;

		environment.storage.setItem(RELOAD_KEY, String(now));
	} catch {
		return false;
	}

	environment.reload();

	return true;
};

export const installChunkReload = () => {
	window.addEventListener("vite:preloadError", (event) => {
		if (reloadForNewBuild()) event.preventDefault();
	});
};
