import { ColibriError, DEFAULT_APPVIEW_URL } from "@colibri-social/lib";

export type IdentityOptions = {
	appView?: string;
	plc?: string;
	fetch?: typeof fetch;
};

type DidDocument = {
	service?: { id?: string; type?: string; serviceEndpoint?: string }[];
};

const DEFAULT_PLC = "https://plc.directory";
const DNS_OVER_HTTPS = "https://cloudflare-dns.com/dns-query";
const TIMEOUT_MS = 6_000;
const DID_PATTERN = /^did:[a-z]+:[a-zA-Z0-9._:%-]+$/;

const requester = (options: IdentityOptions): typeof fetch => {
	return options.fetch ?? ((input, init) => fetch(input, init));
};

const normalizeHandle = (input: string): string => {
	return input.trim().replace(/^@/, "").toLowerCase();
};

const asDid = (value: unknown): string | undefined => {
	return typeof value === "string" && DID_PATTERN.test(value.trim())
		? value.trim()
		: undefined;
};

const fromAppView = async (
	handle: string,
	options: IdentityOptions,
): Promise<string | undefined> => {
	const url = new URL(
		"/xrpc/com.atproto.identity.resolveHandle",
		options.appView ?? DEFAULT_APPVIEW_URL,
	);

	url.searchParams.set("handle", handle);

	try {
		const response = await requester(options)(url, {
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});

		if (!response.ok) return undefined;

		return asDid(((await response.json()) as { did?: unknown }).did);
	} catch {
		return undefined;
	}
};

const fromWellKnown = async (
	handle: string,
	options: IdentityOptions,
): Promise<string | undefined> => {
	try {
		const response = await requester(options)(
			`https://${handle}/.well-known/atproto-did`,
			{ signal: AbortSignal.timeout(TIMEOUT_MS) },
		);

		return response.ok ? asDid(await response.text()) : undefined;
	} catch {
		return undefined;
	}
};

const fromDns = async (
	handle: string,
	options: IdentityOptions,
): Promise<string | undefined> => {
	const url = new URL(DNS_OVER_HTTPS);

	url.searchParams.set("name", `_atproto.${handle}`);
	url.searchParams.set("type", "TXT");

	try {
		const response = await requester(options)(url, {
			headers: { accept: "application/dns-json" },
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});

		if (!response.ok) return undefined;

		const body = (await response.json()) as { Answer?: { data?: string }[] };

		for (const answer of body.Answer ?? []) {
			const text = (answer.data ?? "").replace(/"/g, "");

			if (text.startsWith("did=")) return asDid(text.slice("did=".length));
		}

		return undefined;
	} catch {
		return undefined;
	}
};

export const resolveDid = async (
	identifier: string,
	options: IdentityOptions = {},
): Promise<string> => {
	const handle = normalizeHandle(identifier);

	if (handle.startsWith("did:")) return handle;

	const did =
		(await fromAppView(handle, options)) ??
		(await fromWellKnown(handle, options)) ??
		(await fromDns(handle, options));

	if (did) return did;

	throw new ColibriError({
		code: "HandleNotFound",
		method: "com.atproto.identity.resolveHandle",
		context: { handle },
	});
};

const documentUrl = (did: string, options: IdentityOptions) => {
	if (did.startsWith("did:plc:")) {
		return `${(options.plc ?? DEFAULT_PLC).replace(/\/+$/, "")}/${did}`;
	}

	if (did.startsWith("did:web:")) {
		const host = decodeURIComponent(did.slice("did:web:".length));

		return `https://${host}/.well-known/did.json`;
	}

	return undefined;
};

export const resolvePds = async (
	did: string,
	options: IdentityOptions = {},
): Promise<string> => {
	const url = documentUrl(did, options);

	const missing = () => {
		return new ColibriError({
			code: "Unexpected",
			method: "identity.resolvePds",
			message: "the account's DID document names no PDS",
			context: { did },
		});
	};

	if (!url) throw missing();

	const response = await requester(options)(url, {
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});

	if (!response.ok) throw missing();

	const document = (await response.json()) as DidDocument;

	const service = document.service?.find(
		(entry) =>
			entry.id === "#atproto_pds" ||
			entry.id?.endsWith("#atproto_pds") ||
			entry.type === "AtprotoPersonalDataServer",
	);

	if (!service?.serviceEndpoint) throw missing();

	return new URL(service.serviceEndpoint).origin;
};
