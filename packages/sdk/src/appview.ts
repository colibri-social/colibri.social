/**
 * Turns a `did:web` AppView DID into its origin. Returns `undefined` for
 * any other DID method. `localhost` maps to `http://127.0.0.1`.
 */
export const appViewOrigin = (did: string): string | undefined => {
	if (!did.startsWith("did:web:")) return undefined;

	const host = decodeURIComponent(did.slice("did:web:".length));

	return host.startsWith("localhost")
		? `http://${host.replace("localhost", "127.0.0.1")}`
		: `https://${host}`;
};
