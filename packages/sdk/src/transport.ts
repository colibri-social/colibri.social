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

/**
 * The session a `Transport` signs requests with.
 */
export type RemoteSession = {
	did?: string;
	/**
	 * The host of the account's PDS, when the session knows it.
	 */
	accountHost?: () => string | undefined;
	/**
	 * The account's OAuth issuer, when the session knows it.
	 */
	accountIssuer?: () => string | undefined;
	/**
	 * Sends an authenticated request to the account's PDS.
	 */
	fetchHandler: (path: `/${string}`, init: RequestInit) => Promise<Response>;
};

export type Params = Record<
	string,
	string | number | boolean | ReadonlyArray<string> | undefined
>;

type RawBody = { data: Blob; encoding: string };

/**
 * Options for `new Transport()`.
 */
export type TransportOptions = {
	session: RemoteSession;
	/**
	 * The AppView URL. Defaults to `https://api.colibri.social`.
	 */
	appView?: string;
	/**
	 * The AppView's service DID. Defaults to the `did:web` of the `appView` host.
	 */
	appViewDid?: string;
	/**
	 * The node directory to use, or `false` to skip node discovery.
	 */
	nodes?: NodeDirectory | false;
	/**
	 * Replaces the global `fetch` for unauthenticated requests, such as node
	 * discovery.
	 */
	fetch?: typeof fetch;
	/**
	 * Sends file uploads that go straight to the AppView. Use it to report
	 * upload progress. It receives the `x-colibri-upload-id` header and must
	 * remove it before the request leaves. Defaults to `fetch`, without progress.
	 */
	uploadFetch?: typeof fetch;
	/**
	 * Caches the node list between runs.
	 */
	store?: KeyValueStore;
	/**
	 * Runs when the PDS rejects a call because the session lacks an OAuth scope.
	 */
	onScopesRejected?: (method: string) => void;
};

type ServiceAuthRequest = {
	aud: string;
	lxm: string;
	/**
	 * When the token expires, in seconds since the epoch. The PDS picks a short
	 * lifetime by default.
	 */
	exp?: number;
};

type Send = RemoteSession["fetchHandler"];
type XrpcPath = Parameters<Send>[0];

/**
 * Options for a single XRPC call.
 */
export type CallInit = {
	/**
	 * Query string parameters.
	 */
	params?: Params;
	/**
	 * JSON body of a procedure.
	 */
	body?: unknown;
	/**
	 * Binary body of a procedure, such as an image. Replaces `body`.
	 */
	raw?: RawBody;
	signal?: AbortSignal;
	/**
	 * Total tries for failures that can be retried. Defaults to 3 for queries and
	 * 1 for procedures.
	 */
	attempts?: number;
	/**
	 * Receives upload progress from 0 to 1 when the `fetch` reports it.
	 */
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
const UPLOAD_TOKEN_LIFETIME_SECONDS = 240;

const PROXY_FALLBACK = new Set([
	"AuthRequired",
	"NetworkFailed",
	"Unreachable",
]);

const worksThroughPds = (error: unknown) => {
	return error instanceof ColibriError && PROXY_FALLBACK.has(error.code);
};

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

/**
 * Sends XRPC calls through a signed-in session. Calls to the AppView go
 * through the account's PDS with an `atproto-proxy` header.
 *
 * Node discovery starts when the transport is created. Queries that fail
 * with a retryable error are tried up to three times with backoff.
 *
 * @example
 * ```ts
 * const transport = new Transport({ session: agent });
 *
 * const { communities } = await transport.query(
 * 	colibri.actor.listCommunities.main,
 * );
 * ```
 */
export class Transport {
	private appViewProxy: string;
	private notifProxy: string;
	private request: typeof fetch | undefined;
	private uploadRequest: typeof fetch | undefined;
	private storage: NodeStorage | undefined;
	private remoteNodes = new Map<string, NodeDirectory>();
	private onScopesRejected: ((method: string) => void) | undefined;

	/**
	 * The session passed in the options.
	 */
	readonly session: RemoteSession;
	/**
	 * The signed-in account's DID.
	 */
	readonly did: string;
	/**
	 * The AppView's origin.
	 */
	readonly appView: string;
	/**
	 * The AppView's service DID.
	 */
	readonly appViewDid: string;
	/**
	 * The AppView's nodes, or `null` when discovery is off.
	 */
	readonly nodes: NodeDirectory | null;
	/**
	 * Resolves once the first node list has loaded or failed to load.
	 */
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
		this.uploadRequest = options.uploadFetch;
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

	/**
	 * Calls an AppView query, such as `colibri.actor.listCommunities.main`.
	 *
	 * @throws `ColibriError` with the classified failure.
	 */
	query = <M extends Method>(method: M, init: CallInit = {}) => {
		return this.send(method.nsid, "query", init, this.appViewProxy) as Promise<
			Output<M>
		>;
	};

	/**
	 * Calls an AppView procedure. Pass its input as `init.body`.
	 *
	 * @throws `ColibriError` with the classified failure.
	 */
	procedure = <M extends Method>(method: M, init: CallInit = {}) => {
		return this.send(
			method.nsid,
			"procedure",
			init,
			this.appViewProxy,
		) as Promise<Output<M>>;
	};

	/**
	 * Calls a procedure on the AppView's notification service.
	 */
	notifProcedure = <M extends Method>(method: M, init: CallInit = {}) => {
		return this.send(
			method.nsid,
			"procedure",
			init,
			this.notifProxy,
		) as Promise<Output<M>>;
	};

	/**
	 * Calls a query on the account's own PDS.
	 */
	pdsQuery = <T>(nsid: string, init: CallInit = {}) => {
		return this.send(nsid, "query", init, undefined) as Promise<T>;
	};

	/**
	 * Calls a procedure on the account's own PDS.
	 */
	pdsProcedure = <T>(nsid: string, init: CallInit = {}) => {
		return this.send(nsid, "procedure", init, undefined) as Promise<T>;
	};

	/**
	 * Calls an AppView query by NSID, for methods without a generated definition.
	 */
	appViewQuery = <T>(nsid: string, init: CallInit = {}) => {
		return this.send(nsid, "query", init, this.appViewProxy) as Promise<T>;
	};

	/**
	 * Calls an AppView procedure by NSID, for methods without a generated
	 * definition.
	 */
	appViewProcedure = <T>(nsid: string, init: CallInit = {}) => {
		return this.send(nsid, "procedure", init, this.appViewProxy) as Promise<T>;
	};

	/**
	 * Uploads a file to an AppView procedure. The file goes straight to the
	 * AppView with a service auth token. When the PDS issues no token, or the
	 * AppView can't be reached or rejects the token, it goes through the PDS.
	 */
	appViewUpload = async <T>(nsid: string, init: CallInit): Promise<T> => {
		const direct = await this.directSend(nsid);

		if (!direct) return this.appViewProcedure<T>(nsid, init);

		try {
			return (await this.send(nsid, "procedure", init, undefined, direct)) as T;
		} catch (error) {
			if (!worksThroughPds(error) || init.signal?.aborted) throw error;

			return this.appViewProcedure<T>(nsid, init);
		}
	};

	/**
	 * Downloads a blob from the account's own repository.
	 */
	pdsBlob = (cid: string) => {
		return this.fetchBlob(
			"com.atproto.sync.getBlob",
			{ did: this.did, cid },
			undefined,
		);
	};

	/**
	 * Downloads a blob through an AppView method.
	 */
	appViewBlob = (nsid: string, params: Params) => {
		return this.fetchBlob(nsid, params, this.appViewProxy);
	};

	/**
	 * Asks the PDS for a service auth token, such as the one the live socket
	 * opens with.
	 */
	serviceAuth = async (request: ServiceAuthRequest): Promise<string> => {
		const { token } = await this.pdsQuery<{ token: string }>(SERVICE_AUTH, {
			params: request,
		});

		return token;
	};

	/**
	 * Returns the node directory of an AppView, creating one for another
	 * AppView on first use.
	 *
	 * @param app The AppView's service DID.
	 * @returns `null` when discovery is off or the DID isn't a `did:web`.
	 */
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

	private directSend = async (nsid: string): Promise<Send | undefined> => {
		let token: string;

		try {
			token = await this.serviceAuth({
				aud: this.appViewProxy,
				lxm: nsid,
				exp: Math.floor(Date.now() / 1000) + UPLOAD_TOKEN_LIFETIME_SECONDS,
			});
		} catch {
			return undefined;
		}

		const request = this.uploadRequest ?? this.request ?? fetch;

		return (path, init) => {
			const headers = new Headers(init.headers);

			headers.set("authorization", `Bearer ${token}`);

			if (!this.uploadRequest) headers.delete(UPLOAD_ID_HEADER);

			return request(`${this.appView}${path}`, { ...init, headers });
		};
	};

	private send = async (
		nsid: string,
		kind: "query" | "procedure",
		init: CallInit,
		proxy: string | undefined,
		dispatch: Send = (path, request) =>
			this.session.fetchHandler(path, request),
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

		const path: XrpcPath = `/xrpc/${nsid}${encodeParams(canonicalSpaceUris(init.params))}`;
		const attempts = init.attempts ?? (kind === "query" ? RETRY_ATTEMPTS : 1);

		const upload = init.onProgress
			? registerUpload(init.onProgress)
			: undefined;

		if (upload) headers.set(UPLOAD_ID_HEADER, upload.id);

		let failure: ColibriError | undefined;

		try {
			for (let attempt = 1; attempt <= attempts; attempt++) {
				try {
					const response = await dispatch(path, {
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
		const path: XrpcPath = `/xrpc/${nsid}${encodeParams(canonicalSpaceUris(params))}`;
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
