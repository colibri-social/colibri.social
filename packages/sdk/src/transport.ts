import {
	appViewServiceRef,
	ColibriError,
	canonicalSpaceUris,
	classifyResponse,
	classifyThrown,
	createLogger,
	DEFAULT_APPVIEW_URL,
	didWebForHost,
	isOffline,
	type Method,
	notifServiceRef,
	type Output,
} from "@colibri-social/lib";
import { appViewOrigin } from "./appview.js";
import { NodeDirectory, type NodeStorage, STORAGE_KEY } from "./nodes.js";
import type { KeyValueStore } from "./store.js";
import { registerUpload, UPLOAD_ID_HEADER } from "./upload-progress.js";

const log = createLogger("remote");

export type RemoteSession = {
	did?: string;
	accountHost?: () => string | undefined;
	accountIssuer?: () => string | undefined;
	fetchHandler: (path: string, init: RequestInit) => Promise<Response>;
};

export type Params = Record<
	string,
	string | number | boolean | ReadonlyArray<string> | undefined
>;

type RawBody = { data: Blob; encoding: string };

export type TransportOptions = {
	session: RemoteSession;
	appView?: string;
	appViewDid?: string;
	nodes?: NodeDirectory | false;
	fetch?: typeof fetch;
	store?: KeyValueStore;
	onScopesRejected?: (method: string) => void;
};

type ServiceAuthRequest = {
	aud: string;
	lxm: string;
};

export type CallInit = {
	params?: Params;
	body?: unknown;
	raw?: RawBody;
	signal?: AbortSignal;
	attempts?: number;
	onProgress?: (fraction: number) => void;
};

const RETRY_ATTEMPTS = 3;
const RETRY_BASE_MS = 400;

export const RETRY_AFTER_CAP_MS = 2_000;

const sleep = (ms: number) => {
	return new Promise<void>((resolve) => setTimeout(resolve, ms));
};

const retryDelay = (failure: ColibriError, attempt: number) => {
	const backoff = RETRY_BASE_MS * 2 ** (attempt - 1);

	return Math.max(backoff, failure.retryAfterMs ?? 0);
};

const waitsTooLong = (failure: ColibriError) => {
	return (failure.retryAfterMs ?? 0) > RETRY_AFTER_CAP_MS;
};

export const encodeParams = (params: Params | undefined) => {
	const search = new URLSearchParams();

	for (const [key, value] of Object.entries(params ?? {})) {
		if (value === undefined) continue;

		if (Array.isArray(value)) {
			for (const item of value) search.append(key, item);

			continue;
		}

		search.append(key, String(value));
	}

	const encoded = search.toString();

	return encoded ? `?${encoded}` : "";
};

const readBody = async (response: Response): Promise<unknown> => {
	const text = await response.text();

	if (text.trim() === "") return {};

	try {
		return canonicalSpaceUris(JSON.parse(text) as unknown);
	} catch (cause) {
		throw new ColibriError({ code: "MalformedResponse", cause });
	}
};

const SERVICE_AUTH = "com.atproto.server.getServiceAuth";

const sessionDid = (session: RemoteSession): string => {
	if (session.did) return session.did;

	throw new ColibriError({
		code: "AuthRequired",
		message: "the transport needs a signed-in session",
	});
};

const nodeStorage = (
	store: KeyValueStore | undefined,
): NodeStorage | undefined => {
	if (!store) return undefined;

	return {
		getItem: (key) => store.get(key) ?? null,
		setItem: (key, value) => store.set(key, value),
	};
};

const resolveAppView = (options: TransportOptions) => {
	const url =
		options.appView ??
		(options.appViewDid ? appViewOrigin(options.appViewDid) : undefined) ??
		DEFAULT_APPVIEW_URL;

	const origin = new URL(url).origin;

	return {
		origin,
		did: options.appViewDid ?? didWebForHost(new URL(origin).host),
	};
};

export class Transport {
	private appViewProxy: string;
	private notifProxy: string;
	private request: typeof fetch | undefined;
	private storage: NodeStorage | undefined;
	private remoteNodes = new Map<string, NodeDirectory>();
	private onScopesRejected: ((method: string) => void) | undefined;

	readonly session: RemoteSession;
	readonly did: string;
	readonly appView: string;
	readonly appViewDid: string;
	readonly nodes: NodeDirectory | null;
	readonly ready: Promise<void>;

	constructor(options: TransportOptions) {
		const appView = resolveAppView(options);

		this.session = options.session;
		this.did = sessionDid(options.session);
		this.appView = appView.origin;
		this.appViewDid = appView.did;
		this.appViewProxy = appViewServiceRef(appView.did);
		this.notifProxy = notifServiceRef(appView.did);
		this.request = options.fetch;
		this.storage = nodeStorage(options.store);
		this.onScopesRejected = options.onScopesRejected;

		this.nodes =
			options.nodes === false
				? null
				: (options.nodes ??
					new NodeDirectory({
						mainUrl: appView.origin,
						fetch: options.fetch,
						storage: this.storage,
					}));

		this.ready = this.nodes ? this.nodes.refresh() : Promise.resolve();
	}

	query = <M extends Method>(method: M, init: CallInit = {}) => {
		return this.send(method.nsid, "query", init, this.appViewProxy) as Promise<
			Output<M>
		>;
	};

	procedure = <M extends Method>(method: M, init: CallInit = {}) => {
		return this.send(
			method.nsid,
			"procedure",
			init,
			this.appViewProxy,
		) as Promise<Output<M>>;
	};

	notifProcedure = <M extends Method>(method: M, init: CallInit = {}) => {
		return this.send(
			method.nsid,
			"procedure",
			init,
			this.notifProxy,
		) as Promise<Output<M>>;
	};

	pdsQuery = <T>(nsid: string, init: CallInit = {}) => {
		return this.send(nsid, "query", init, undefined) as Promise<T>;
	};

	pdsProcedure = <T>(nsid: string, init: CallInit = {}) => {
		return this.send(nsid, "procedure", init, undefined) as Promise<T>;
	};

	appViewQuery = <T>(nsid: string, init: CallInit = {}) => {
		return this.send(nsid, "query", init, this.appViewProxy) as Promise<T>;
	};

	appViewProcedure = <T>(nsid: string, init: CallInit = {}) => {
		return this.send(nsid, "procedure", init, this.appViewProxy) as Promise<T>;
	};

	pdsBlob = (cid: string) => {
		return this.fetchBlob(
			"com.atproto.sync.getBlob",
			{ did: this.did, cid },
			undefined,
		);
	};

	appViewBlob = (nsid: string, params: Params) => {
		return this.fetchBlob(nsid, params, this.appViewProxy);
	};

	serviceAuth = async (request: ServiceAuthRequest): Promise<string> => {
		const { token } = await this.pdsQuery<{ token: string }>(SERVICE_AUTH, {
			params: request,
		});

		return token;
	};

	nodesFor = (app: string): NodeDirectory | null => {
		if (app === this.appViewDid) return this.nodes;
		if (!this.nodes) return null;

		const origin = appViewOrigin(app);

		if (!origin) return null;

		const known = this.remoteNodes.get(origin);

		if (known) return known;

		const directory = new NodeDirectory({
			mainUrl: origin,
			fetch: this.request,
			storage: this.storage,
			storageKey: `${STORAGE_KEY}:${origin}`,
		});

		this.remoteNodes.set(origin, directory);

		return directory;
	};

	private send = async (
		nsid: string,
		kind: "query" | "procedure",
		init: CallInit,
		proxy: string | undefined,
	): Promise<unknown> => {
		const headers = new Headers();

		if (proxy) headers.set("atproto-proxy", proxy);

		let body: BodyInit | undefined;

		if (init.raw) {
			headers.set("content-type", init.raw.encoding);
			body = init.raw.data;
		} else if (kind === "procedure" && init.body !== undefined) {
			headers.set("content-type", "application/json");
			body = JSON.stringify(canonicalSpaceUris(init.body));
		}

		const path = `/xrpc/${nsid}${encodeParams(canonicalSpaceUris(init.params))}`;
		const attempts = init.attempts ?? (kind === "query" ? RETRY_ATTEMPTS : 1);

		const upload = init.onProgress
			? registerUpload(init.onProgress)
			: undefined;

		if (upload) headers.set(UPLOAD_ID_HEADER, upload.id);

		let failure: ColibriError | undefined;

		try {
			for (let attempt = 1; attempt <= attempts; attempt++) {
				try {
					const response = await this.session.fetchHandler(path, {
						method: kind === "query" ? "GET" : "POST",
						headers,
						body,
						signal: init.signal,
					});

					if (response.ok) return await readBody(response);

					failure = classifyResponse({
						status: response.status,
						body: await response.text(),
						method: nsid,
						retryAfter: response.headers.get("retry-after"),
					});
				} catch (cause) {
					failure = classifyThrown(cause, { method: nsid });
				}

				if (!failure.retryable || isOffline() || init.signal?.aborted) break;
				if (waitsTooLong(failure)) break;

				if (attempt < attempts) await sleep(retryDelay(failure, attempt));
			}
		} finally {
			upload?.release();
		}

		const error =
			failure ?? new ColibriError({ code: "Unexpected", method: nsid });

		log.warn("request failed", { method: nsid, code: error.code });

		if (error.code === "ScopesMissing") this.onScopesRejected?.(nsid);

		throw error;
	};

	private fetchBlob = async (
		nsid: string,
		params: Params,
		proxy: string | undefined,
	): Promise<Blob> => {
		const path = `/xrpc/${nsid}${encodeParams(canonicalSpaceUris(params))}`;
		const headers = new Headers();

		if (proxy) headers.set("atproto-proxy", proxy);

		let response: Response;

		try {
			response = await this.session.fetchHandler(path, {
				method: "GET",
				headers,
			});
		} catch (cause) {
			throw classifyThrown(cause, { method: nsid });
		}

		if (!response.ok) {
			throw classifyResponse({
				status: response.status,
				body: await response.text(),
				method: nsid,
				retryAfter: response.headers.get("retry-after"),
			});
		}

		return response.blob();
	};
}
