import { Agent } from "@atproto/api";
import type {
	AuthorizeOptions,
	OAuthSession,
} from "@atproto/oauth-client-browser";
import {
	buildScopes,
	ColibriError,
	classifyOAuthError,
	classifyOAuthParams,
	classifyThrown,
	configureXrpc,
	getMissingScopeMethods,
	getMissingScopeSets,
	isSignInDenial,
	isStorageFailure,
	scopeFeatureLabel,
} from "@colibri-social/lib";
import {
	batch,
	createMemo,
	createSignal,
	getOwner,
	onCleanup,
	untrack,
} from "solid-js";
import { isHidden, watchResume, watchWake, whenVisible } from "../data/resume";
import { openAppLink } from "../native/deep-links";
import { openNotificationLink } from "../native/push/activation";
import { reportError } from "../sentry/report";
import { rememberLaunchPath } from "../shell/message-jump";
import { markStartup } from "../startup-timing";
import { appViewDid } from "./appview";
import {
	asSignInError,
	BEFORE_SIGN_OUT_TIMEOUT_MS,
	type DatabaseOptions,
	defaultLoadClient,
	expiresSoon,
	FALLBACK_DATABASE,
	FALLBACK_FLAG_KEY,
	GRANT_REFRESH_AFTER_MS,
	HANDLED_LINK_KEY,
	hostOf,
	isDocsReturnPath,
	isNearExpiry,
	isReturnablePath,
	LAST_HANDLE_KEY,
	log,
	METADATA_RETRY_MS,
	PRIMARY_DATABASE,
	RECONNECT_BASE_MS,
	RECONNECT_MAX_MS,
	RETURN_KEY,
	readField,
	readStringList,
	refreshPending,
	SCOPE_PAUSED_KEY,
	SCOPE_REAPPROVAL_KEY,
	SIGN_IN_TIMEOUT_MS,
	STARTUP_TIMEOUT_MS,
	SUB_KEY,
	safeStorage,
	scopeNoticeKey,
	withTimeout,
} from "./auth-helpers";
import type {
	Auth,
	AuthOptions,
	AuthStatus,
	BoundAgent,
	OAuthClientLike,
	ScopeNotice,
	SignInOptions,
	SignInPhase,
	SignOutOptions,
} from "./auth-types";
import {
	callbackIssuerHost,
	callbackParamsFrom,
	classifyCallback,
	nativeCallbackParams,
	SIGN_IN_PATH,
} from "./callback";
import { makeClientId, makeClientMetadata } from "./client-id";
import { withDeadline } from "./deadline";
import { normalizeHandle, resolveHandleToDid } from "./identity";
import {
	cancelWebAuth as cancelNativeWebAuth,
	classifyNativeError,
	currentDeepLinks,
	isNativeErrorEnvelope,
	isNativeShell,
	listenForDeepLinks,
	startWebAuth,
} from "./native";
import { createNonceGate } from "./nonce-gate";
import {
	REFRESHED_AT_KEY,
	reportSessionEnd,
	type SessionEndSource,
	SIGNED_IN_AT_KEY,
} from "./session-end";
import { createSessionHealth } from "./session-health";

export const createAuth = (options: AuthOptions = {}): Auth => {
	const native = options.native ?? isNativeShell();
	const loadClient = options.loadClient ?? defaultLoadClient;
	const local = safeStorage(() => options.storage ?? localStorage);
	const session = safeStorage(() => options.session ?? sessionStorage);

	const location = () => {
		return options.location ?? window.location;
	};

	const navigate =
		options.navigate ??
		((path: string) => window.history.replaceState(null, "", path));

	const leave =
		options.leave ?? ((path: string) => window.location.assign(path));

	const openBrowser =
		options.openBrowser ??
		((url: string) => {
			void import("../native/open-external").then(({ openExternalUrl }) =>
				openExternalUrl(url),
			);
		});

	const webAuth = options.webAuth ?? startWebAuth;
	const cancelWebAuth = options.cancelWebAuth ?? cancelNativeWebAuth;
	const startupTimeoutMs = options.startupTimeoutMs ?? STARTUP_TIMEOUT_MS;

	const beforeSignOutTimeoutMs =
		options.beforeSignOutTimeoutMs ?? BEFORE_SIGN_OUT_TIMEOUT_MS;

	const appVersion =
		options.appVersion ?? import.meta.env.VITE_APP_VERSION ?? "development";

	const reconnectBaseMs = options.reconnectBaseMs ?? RECONNECT_BASE_MS;

	const readPaused = (): ReadonlySet<string> => {
		const raw = local.get(SCOPE_PAUSED_KEY);

		if (readField(raw, "version") === appVersion) {
			return new Set(readStringList(raw, "methods"));
		}

		if (raw !== null) local.remove(SCOPE_PAUSED_KEY);

		return new Set();
	};

	const [pausedMethods, setPausedMethods] = createSignal(readPaused());

	const [dismissedMethods, setDismissedMethods] = createSignal<
		ReadonlySet<string>
	>(new Set());

	let justReapproved: ReadonlySet<string> = new Set();

	const pauseMethods = (methods: readonly string[]) => {
		const current = pausedMethods();
		const added = methods.filter((method) => !current.has(method));

		if (added.length === 0) return;

		const next = new Set([...current, ...added]);

		setPausedMethods(next);

		local.set(
			SCOPE_PAUSED_KEY,
			JSON.stringify({ version: appVersion, methods: [...next] }),
		);

		log.info("access is still missing after approval, pausing the prompt", {
			count: added.length,
		});
	};

	let activeOAuth: OAuthSession | undefined;

	const refreshWhenVisible = (oauth: OAuthSession) => {
		return whenVisible(options.resumeEnvironment).then(() =>
			oauth.getTokenInfo(true),
		);
	};

	const sendWhenRefreshable = async (
		oauth: OAuthSession,
		url: `/${string}`,
		init: RequestInit,
	) => {
		if (await refreshPending(oauth)) {
			await whenVisible(options.resumeEnvironment, init.signal);
		}

		return oauth.fetchHandler(url, init);
	};

	const endSession = (source: SessionEndSource, cause: unknown) => {
		reportSessionEnd({
			source,
			cause,
			native,
			stamps: local,
			host: untrack(accountHost),
		});
	};

	const health = createSessionHealth(Date.now, {
		onDead: (code) => endSession("dead", new ColibriError({ code })),
		onDeleted: (cause) => endSession("deleted", cause),
		onScopesRejected: (method) => {
			const key = scopeNoticeKey(method);

			if (justReapproved.has(key)) pauseMethods([key]);
		},
		refresh: () => {
			return activeOAuth ? refreshWhenVisible(activeOAuth) : Promise.resolve();
		},
		refreshDue: () => {
			return activeOAuth ? expiresSoon(activeOAuth) : Promise.resolve(false);
		},
	});

	const [base, setBase] = createSignal<AuthStatus>("loading");
	const [agent, setAgent] = createSignal<Agent>();
	const [grantedScope, setGrantedScope] = createSignal<string>();
	const [accountHost, setAccountHost] = createSignal<string>();
	const [accountIssuer, setAccountIssuer] = createSignal<string>();
	const [phase, setPhase] = createSignal<SignInPhase>();
	const [signInUrl, setSignInUrl] = createSignal<string>();
	const [error, setError] = createSignal<ColibriError>();
	const [startupError, setStartupError] = createSignal<ColibriError>();

	const status = createMemo<AuthStatus>(() => {
		const current = base();

		if (current === "signedIn" && health.dead()) return "expired";

		return current;
	});

	const missingScopes = createMemo(() => getMissingScopeSets(grantedScope()));

	const neededMethods = createMemo(() => {
		const fromGrant = getMissingScopeMethods(grantedScope());
		const rejected = [...health.rejectedMethods()].map(scopeNoticeKey);

		return [...new Set([...fromGrant, ...rejected])];
	});

	const scopeNotice = createMemo<ScopeNotice | undefined>(() => {
		if (status() !== "signedIn" || missingScopes().length > 0) return;

		const paused = pausedMethods();
		const dismissed = dismissedMethods();

		const methods = neededMethods().filter(
			(method) => !paused.has(method) && !dismissed.has(method),
		);

		if (methods.length === 0) return;

		const features = [
			...new Set(
				methods.flatMap((method) => {
					const label = scopeFeatureLabel(method);

					return label ? [label] : [];
				}),
			),
		];

		return { methods, features };
	});

	let client: OAuthClientLike | undefined;
	let usingFallback = local.get(FALLBACK_FLAG_KEY) === "1";
	let initializing: Promise<void> | undefined;
	let startup = 0;
	let stopDeepLinks: (() => void) | undefined;
	let webAuthAttempt = 0;

	const endWebAuth = () => {
		webAuthAttempt += 1;

		if (native) void cancelWebAuth().catch(() => {});
	};

	let stopGrantRefresh: (() => void) | undefined;
	let stopWakeWatch: (() => void) | undefined;
	let offlineAgent: BoundAgent | undefined;
	let stopReconnect: (() => void) | undefined;

	const claimedStates = new Set<string>();

	const clientInput = () => {
		return { native, location: location() };
	};

	const load = (database: DatabaseOptions) => {
		return loadClient({
			clientId: makeClientId(clientInput()),
			clientMetadata: makeClientMetadata(clientInput()),
			database,
			onSessionDeleted: (sub, cause) => {
				if (agent()?.did !== sub) return;

				health.noteSessionDeleted(cause);
			},
			onSessionUpdated: () => {
				local.set(REFRESHED_AT_KEY, String(Date.now()));
			},
		});
	};

	const boundAgent = (did: string): BoundAgent => {
		let bound: OAuthSession | undefined;
		let waiting: { promise: Promise<void>; resolve: () => void } | undefined;
		const gate = createNonceGate();

		const send = (url: `/${string}`, init: RequestInit) => {
			const oauth = bound;

			if (!oauth) {
				return Promise.reject(
					new ColibriError({ code: "Offline", method: url }),
				);
			}

			const pending = gate.run(() => {
				return isHidden(options.resumeEnvironment)
					? sendWhenRefreshable(oauth, url, init)
					: oauth.fetchHandler(url, init);
			});

			return health.observe(url, pending);
		};

		const release = () => {
			waiting?.resolve();
			waiting = undefined;
		};

		const next = new Agent({
			did,
			fetchHandler: (url, init) => {
				if (!bound && waiting) {
					return waiting.promise.then(() => send(url, init));
				}

				return send(url, init);
			},
		});

		return {
			agent: next,
			bind: (oauth) => {
				bound = oauth;
				release();
			},
			hold: () => {
				if (bound || waiting) return;

				let resolve = () => {};

				const promise = new Promise<void>((done) => {
					resolve = done;
				});

				waiting = { promise, resolve };
			},
			release,
		};
	};

	const restingStatus = (): AuthStatus => {
		if (activeOAuth) return "signedIn";

		return offlineAgent ? "offline" : "signedOut";
	};

	const stopReconnecting = () => {
		stopReconnect?.();
		stopReconnect = undefined;
	};

	const clearSession = () => {
		local.remove(SUB_KEY);
		local.remove(SIGNED_IN_AT_KEY);
		local.remove(REFRESHED_AT_KEY);
		session.remove(SCOPE_REAPPROVAL_KEY);
		stopGrantRefresh?.();
		stopGrantRefresh = undefined;
		stopWakeWatch?.();
		stopWakeWatch = undefined;
		stopReconnecting();
		offlineAgent?.release();
		offlineAgent = undefined;
		activeOAuth = undefined;

		batch(() => {
			setAgent(undefined);
			setGrantedScope(undefined);
			setAccountHost(undefined);
			setAccountIssuer(undefined);
		});
	};

	const applyGrant = (owner: Agent, scope: string | undefined) => {
		if (agent() !== owner) return;
		if (scope !== untrack(grantedScope)) health.clearScopeRejections();

		setGrantedScope(scope);
	};

	const refreshGrant = (oauth: OAuthSession, owner: Agent) => {
		return refreshWhenVisible(oauth).then(
			(info) => applyGrant(owner, info.scope),
			(err: unknown) => {
				const failure =
					classifyOAuthError(err) ??
					classifyThrown(err, { method: "oauth.getTokenInfo" });

				log.warn("refreshing access failed", { code: failure.code });
				health.noteAuthFailure(failure.code);
			},
		);
	};

	const refreshGrantIfExpiring = async (oauth: OAuthSession, owner: Agent) => {
		let info: Awaited<ReturnType<OAuthSession["getTokenInfo"]>>;

		try {
			info = await oauth.getTokenInfo(false);
		} catch {
			return;
		}

		if (!isNearExpiry(info.expiresAt)) {
			applyGrant(owner, info.scope);

			return;
		}

		return refreshGrant(oauth, owner);
	};

	const isOnline = () => {
		return typeof navigator === "undefined" || navigator.onLine;
	};

	const settleReapproval = (did: string, scope: string | undefined) => {
		const raw = session.get(SCOPE_REAPPROVAL_KEY);

		session.remove(SCOPE_REAPPROVAL_KEY);

		if (readField(raw, "did") !== did) return;

		const asked = readStringList(raw, "methods");
		const stillMissing = new Set(getMissingScopeMethods(scope));

		pauseMethods(asked.filter((method) => stillMissing.has(method)));

		justReapproved = new Set(
			asked.filter((method) => !stillMissing.has(method)),
		);
	};

	const adopt = async (
		oauth: OAuthSession,
		fresh: boolean,
		status: "signedIn" | "completing" = "signedIn",
	) => {
		const reused =
			!fresh && offlineAgent?.agent.did === oauth.did
				? offlineAgent
				: undefined;

		const bound = reused ?? boundAgent(oauth.did);
		const next = bound.agent;

		bound.bind(oauth);
		offlineAgent?.release();
		offlineAgent = undefined;
		stopReconnecting();

		let scope: string | undefined;
		let host: string | undefined;
		let issuer: string | undefined;

		try {
			const info = await oauth.getTokenInfo(false);

			scope = info.scope;
			host = hostOf(info.aud);
			issuer = info.iss;
		} catch {}

		local.set(SUB_KEY, oauth.sub);

		if (fresh) {
			local.set(SIGNED_IN_AT_KEY, String(Date.now()));
			local.set(REFRESHED_AT_KEY, String(Date.now()));
		}

		health.reset();
		activeOAuth = oauth;

		if (fresh) settleReapproval(oauth.did, scope);

		batch(() => {
			setAgent(next);
			setGrantedScope(scope);
			setAccountHost(host);
			setAccountIssuer(issuer);
			setDismissedMethods(new Set<string>());
			setBase(status);
		});

		const refreshable = () => {
			return (
				isOnline() && getMissingScopeSets(untrack(grantedScope)).length === 0
			);
		};

		stopGrantRefresh?.();

		stopGrantRefresh = watchResume({
			onResume: () => {
				if (agent() === next && untrack(grantedScope) && refreshable()) {
					void refreshGrantIfExpiring(oauth, next);
				}
			},
			afterMs: GRANT_REFRESH_AFTER_MS,
			environment: options.resumeEnvironment,
		});

		stopWakeWatch?.();

		stopWakeWatch = watchWake({
			onWake: health.noteResume,
			environment: options.resumeEnvironment,
		});
	};

	const takeDocsReturn = () => {
		const target = session.get(RETURN_KEY);

		if (native || !target || !isDocsReturnPath(target)) return undefined;

		session.remove(RETURN_KEY);

		return target;
	};

	const returnAfterSignIn = () => {
		const target = session.get(RETURN_KEY);

		session.remove(RETURN_KEY);

		const destination = target && isReturnablePath(target) ? target : "/app";

		rememberLaunchPath(destination);
		navigate(destination);
	};

	const rememberReturn = () => {
		const here = `${location().pathname}${location().search}`;

		if (isReturnablePath(here)) session.set(RETURN_KEY, here);
	};

	const reportSignInFailure = (
		failure: ColibriError,
		params: URLSearchParams,
	) => {
		reportError(failure, {
			stage: "sign-in-complete",
			tags: {
				"signin.native": String(native),
				"signin.host": callbackIssuerHost(params),
				"signin.oauth_error": params.get("error") ?? "none",
			},
		});
	};

	const completeCallback = async (params: URLSearchParams) => {
		const active = client;

		if (!active) return false;

		const kind = classifyCallback(params);
		const state = params.get("state");

		if (!kind || !state || claimedStates.has(state)) return false;

		claimedStates.add(state);

		if (kind === "failure") {
			try {
				await active.callback(params);
			} catch {}

			const failure = classifyOAuthParams(params);

			batch(() => {
				setPhase(undefined);
				setError(isSignInDenial(failure) ? undefined : failure);
				setBase(restingStatus());
			});

			if (isSignInDenial(failure)) {
				log.info("sign-in was declined");
			} else {
				log.warn("sign-in ended with an error", { code: failure.code });
				reportSignInFailure(failure, params);
			}

			return false;
		}

		setBase("completing");

		try {
			const { session: oauth } = await active.callback(params);

			const docs = takeDocsReturn();

			await adopt(oauth, true, docs ? "completing" : "signedIn");
			setPhase(undefined);

			if (docs) leave(docs);
			else returnAfterSignIn();

			return true;
		} catch (err) {
			const failure = asSignInError(err);

			log.error("finishing sign-in failed", { code: failure.code });
			reportSignInFailure(failure, params);

			batch(() => {
				setPhase(undefined);
				setError(failure);
				setBase(restingStatus());
			});

			return false;
		}
	};

	const forget = (failure: ColibriError) => {
		log.warn("the saved sign-in no longer works", { code: failure.code });
		endSession("restore", failure);
		clearSession();
		setError(new ColibriError({ code: failure.code, severity: "warning" }));
	};

	const scheduleReconnect = (attempt: number) => {
		stopReconnecting();

		const delay = Math.min(reconnectBaseMs * 2 ** attempt, RECONNECT_MAX_MS);
		const timer = setTimeout(() => void reconnect(attempt + 1), delay);

		const onOnline = () => {
			return void reconnect(0);
		};

		if (typeof window !== "undefined") {
			window.addEventListener("online", onOnline);
		}

		stopReconnect = () => {
			clearTimeout(timer);

			if (typeof window !== "undefined") {
				window.removeEventListener("online", onOnline);
			}
		};
	};

	const goOffline = (did: string) => {
		if (offlineAgent?.agent.did !== did) {
			offlineAgent?.release();
			offlineAgent = boundAgent(did);
		}

		const pending = offlineAgent;

		pending.release();

		batch(() => {
			setAgent(pending.agent);
			setBase("offline");
		});

		scheduleReconnect(0);
	};

	const reconnect = async (attempt: number) => {
		const active = client;
		const sub = local.get(SUB_KEY);

		stopReconnecting();

		if (!active || !sub || base() !== "offline") return;

		try {
			const restored = await active.restore(sub);

			if (base() !== "offline") return;

			await adopt(restored, false);
			log.info("the saved sign-in is back after being offline");
		} catch (err) {
			if (base() !== "offline") return;

			const failure = classifyThrown(err);

			if (failure.needsReauth) {
				forget(failure);
				setBase("signedOut");

				return;
			}

			log.info("the saved sign-in is still out of reach", {
				code: failure.code,
			});

			scheduleReconnect(attempt);
		}
	};

	const restore = async (active: OAuthClientLike, current: () => boolean) => {
		const sub = local.get(SUB_KEY);

		try {
			const result = await active.init();

			if (!current()) return;

			if (result) {
				await adopt(result.session, false);

				return;
			}

			if (!sub) return;

			const restored = await active.restore(sub);

			if (!current()) return;

			await adopt(restored, false);
		} catch (err) {
			if (!current()) return;

			if (isStorageFailure(err)) {
				log.warn("local storage was unusable while restoring", {
					code: classifyThrown(err).code,
				});

				return;
			}

			const failure = classifyThrown(err);

			if (failure.needsReauth) {
				forget(failure);

				return;
			}

			log.warn("refreshing the sign-in at launch failed", {
				code: failure.code,
			});

			if (!sub) return;

			try {
				const stored = await active.restore(sub, false);

				if (!current()) return;

				await adopt(stored, false);
			} catch (stale) {
				if (!current()) return;

				const staleFailure = classifyThrown(stale);

				if (staleFailure.needsReauth) {
					forget(staleFailure);

					return;
				}

				log.warn("opening from this device until the sign-in loads", {
					code: staleFailure.code,
				});

				goOffline(sub);
			}
		}
	};

	const showStoredAccount = (did: string) => {
		const pending = boundAgent(did);

		pending.hold();
		offlineAgent = pending;

		batch(() => {
			setAgent(pending.agent);
			setBase("resuming");
		});
	};

	const dropStoredAccount = () => {
		offlineAgent?.release();
		offlineAgent = undefined;

		batch(() => {
			setAgent(undefined);
			setBase("loading");
		});
	};

	const watchDeepLinks = async () => {
		const handle = (urls: string[]) => {
			for (const url of urls) {
				session.set(HANDLED_LINK_KEY, url);

				if (openNotificationLink(url)) continue;

				const params = nativeCallbackParams(url);

				if (params) {
					endWebAuth();
					void completeCallback(params);

					return;
				}

				openAppLink(url);
			}
		};

		try {
			stopDeepLinks = await listenForDeepLinks(handle);

			const launchLinks = await currentDeepLinks();
			const handled = session.get(HANDLED_LINK_KEY);

			handle(launchLinks.filter((url) => url !== handled));
		} catch {}
	};

	const boot = async (current: () => boolean) => {
		let loaded: OAuthClientLike;

		markStartup("auth-start");

		try {
			loaded = await load(usingFallback ? FALLBACK_DATABASE : PRIMARY_DATABASE);
		} catch (err) {
			if (!current()) return;

			log.error("loading sign-in failed", { code: classifyThrown(err).code });
			setError(asSignInError(err));
			setBase("signedOut");

			return;
		}

		if (!current()) return;

		client = loaded;

		const params = native ? undefined : callbackParamsFrom(location());

		if (params) {
			navigate(location().pathname);

			if (await completeCallback(params)) return;
		}

		const stored = local.get(SUB_KEY);

		if (stored && base() === "loading") showStoredAccount(stored);

		await restore(loaded, current);

		if (!current()) return;
		if (base() === "resuming") dropStoredAccount();
		if (base() === "loading") setBase(restingStatus());
		if (native && !stopDeepLinks) void watchDeepLinks();
	};

	const start = async () => {
		const attempt = ++startup;

		const current = () => {
			return attempt === startup;
		};

		try {
			await withDeadline(
				boot(current),
				startupTimeoutMs,
				() => new ColibriError({ code: "Timeout", method: "auth.init" }),
			);
		} catch (err) {
			const resuming = local.get(SUB_KEY);

			if (current() && base() === "resuming" && resuming) {
				startup += 1;

				log.warn("the saved sign-in is slow to load at launch", {
					code: classifyThrown(err, { method: "auth.init" }).code,
				});

				goOffline(resuming);

				if (native && !stopDeepLinks) void watchDeepLinks();

				return;
			}

			if (!current() || (base() !== "loading" && base() !== "completing")) {
				return;
			}

			startup += 1;

			const failure = classifyThrown(err, { method: "auth.init" });

			log.error("starting up failed", { code: failure.code });

			batch(() => {
				setStartupError(failure);
				setBase("failed");
			});
		}
	};

	const init = () => {
		initializing ??= start();

		return initializing;
	};

	const retryInit = () => {
		if (base() !== "failed") return init();

		initializing = undefined;
		client = undefined;

		batch(() => {
			setStartupError(undefined);
			setBase("loading");
		});

		return init();
	};

	const authorizeNative = async (
		active: OAuthClientLike,
		input: string,
		authorize: AuthorizeOptions,
	) => {
		const url = await withTimeout(
			active.authorize(input, {
				...authorize,
				signal: AbortSignal.timeout(SIGN_IN_TIMEOUT_MS),
			}),
			SIGN_IN_TIMEOUT_MS,
		);

		const redirectUri = active.clientMetadata.redirect_uris[0] ?? "";
		const scheme = redirectUri.split(":")[0] ?? "";
		const attempt = ++webAuthAttempt;

		batch(() => {
			setSignInUrl(url.toString());
			setPhase("browser");
		});

		let callbackUrl: string;

		try {
			callbackUrl = await webAuth(url.toString(), scheme);
		} catch (err) {
			if (attempt !== webAuthAttempt) return;

			if (isNativeErrorEnvelope(err) && err.code === "Cancelled") {
				setPhase(undefined);

				return;
			}

			if (!isNativeErrorEnvelope(err) || err.code !== "Unsupported") {
				const { code } = classifyNativeError(err, "start_web_auth");

				log.warn("the sign-in window failed, opening the browser", { code });
			}

			openBrowser(url.toString());

			return;
		}

		if (attempt !== webAuthAttempt) return;

		const params = nativeCallbackParams(callbackUrl);

		if (params) await completeCallback(params);
		else setPhase(undefined);
	};

	const authorize = async (
		active: OAuthClientLike,
		input: string,
		create: boolean,
	) => {
		const scope = buildScopes(appViewDid()).join(" ");

		const request: AuthorizeOptions = create
			? { scope, prompt: "create" }
			: { scope };

		if (native) {
			await authorizeNative(active, input, request);

			return;
		}

		rememberReturn();
		setPhase("redirecting");

		await withTimeout(
			active.signIn(input, {
				...request,
				signal: AbortSignal.timeout(SIGN_IN_TIMEOUT_MS),
			}),
			SIGN_IN_TIMEOUT_MS,
		);
	};

	const run = async (input: string, create: boolean) => {
		await init();

		const active = client;

		if (!active) return;

		try {
			await authorize(active, input, create);
		} catch (err) {
			if (!isStorageFailure(err) || usingFallback) throw err;

			log.warn("sign-in stalled in local storage, retrying with a fallback");
			local.set(FALLBACK_FLAG_KEY, "1");
			usingFallback = true;
			client = await load(FALLBACK_DATABASE);
			await authorize(client, input, create);
		}
	};

	let lastSignIn: { handle: string; create: boolean } | undefined;

	const rememberHandle = (input: string, shown: string | undefined) => {
		const handle = normalizeHandle(shown ?? input);

		if (handle && !handle.startsWith("did:")) {
			local.set(LAST_HANDLE_KEY, handle);
		}
	};

	const runRetryingMetadata = async (input: string, create: boolean) => {
		try {
			await run(input, create);
		} catch (err) {
			if (asSignInError(err).code !== "OAuthMetadataUnreachable") throw err;

			log.warn("the provider couldn't fetch our client metadata, retrying");
			setPhase("checking");
			await new Promise((resolve) => setTimeout(resolve, METADATA_RETRY_MS));
			await run(input, create);
		}
	};

	const signIn = async (handle: string, signInOptions: SignInOptions = {}) => {
		if (phase()) return;

		const create = signInOptions.create === true;

		lastSignIn = { handle, create };

		if (!create) rememberHandle(handle, signInOptions.handle);

		batch(() => {
			setError(undefined);
			setPhase("checking");
		});

		try {
			const input = create
				? handle
				: await resolveHandleToDid(normalizeHandle(handle));

			await runRetryingMetadata(input, create);
		} catch (err) {
			const failure = asSignInError(err);

			log.warn("sign-in failed", { code: failure.code });

			batch(() => {
				setPhase(undefined);
				setError(failure.code === "NativeCancelled" ? undefined : failure);
			});
		}
	};

	const reauthorize = async () => {
		const did = agent()?.did ?? local.get(SUB_KEY) ?? undefined;

		if (!did) return;

		session.set(
			SCOPE_REAPPROVAL_KEY,
			JSON.stringify({ did, methods: untrack(neededMethods) }),
		);

		await signIn(did);
	};

	const signOut = async (signOutOptions: SignOutOptions = {}) => {
		health.suspend();

		const did = agent()?.did;
		const before = signOutOptions.beforeSignOut;

		if (before) {
			await withDeadline(
				Promise.resolve().then(before),
				beforeSignOutTimeoutMs,
				() =>
					new ColibriError({ code: "Timeout", method: "auth.beforeSignOut" }),
			).catch((err: unknown) => {
				log.warn("cleaning up before sign-out failed", {
					code: classifyThrown(err).code,
				});
			});
		}

		try {
			if (did) await client?.revoke(did);
		} catch (err) {
			log.warn("revoking the sign-in failed", {
				code: classifyThrown(err).code,
			});
		} finally {
			clearSession();

			batch(() => {
				setPhase(undefined);
				setError(undefined);
				setBase("signedOut");
			});

			navigate(SIGN_IN_PATH);
			await options.onSignedOut?.();
		}
	};

	configureXrpc({
		report: (error, options) => reportError(error, options),
		sessionDead: health.dead,
		sessionDeadCode: health.deadCode,
		noteScopesRejected: ({ method }) => health.noteScopesRejected(method),
	});

	if (getOwner()) {
		onCleanup(() => {
			stopDeepLinks?.();
			stopGrantRefresh?.();
			stopWakeWatch?.();
			stopReconnecting();
		});
	}

	return {
		status,
		agent,
		did: () => agent()?.did,
		accountHost,
		accountIssuer,
		phase,
		signInUrl,
		error,
		startupError,
		missingScopes,
		scopeNotice,
		dismissScopeNotice: () => {
			const shown = untrack(scopeNotice)?.methods ?? [];

			setDismissedMethods(new Set([...untrack(dismissedMethods), ...shown]));
		},
		expiredCode: health.deadCode,
		health,
		init,
		retryInit,
		signIn,
		reauthorize,
		signOut,
		hasStoredAccount: () => !!local.get(SUB_KEY),
		lastHandle: () => local.get(LAST_HANDLE_KEY) ?? undefined,
		completeCallback,
		cancelSignIn: () => {
			endWebAuth();
			setPhase(undefined);
		},
		openSignInInBrowser: () => {
			const url = untrack(signInUrl);

			if (!url) return;

			endWebAuth();
			openBrowser(url);
		},
		retrySignIn: async () => {
			const last = lastSignIn;

			endWebAuth();
			setPhase(undefined);

			if (last) await signIn(last.handle, { create: last.create });
		},
		redirectToSignIn: () => {
			if (location().pathname === SIGN_IN_PATH) return;

			rememberReturn();
			navigate(SIGN_IN_PATH);
		},
		clearError: () => setError(undefined),
		onAuthFailure: health.noteAuthFailure,
	};
};
