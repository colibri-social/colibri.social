export const nativeFetch: typeof fetch = async (input, init) => {
	const { fetch: tauriFetch } = await import("@tauri-apps/plugin-http");
	const headers = new Headers(init?.headers);

	if (!headers.has("user-agent")) {
		headers.set("user-agent", navigator.userAgent);
	}

	return tauriFetch(input, { ...init, headers });
};
