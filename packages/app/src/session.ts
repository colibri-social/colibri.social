import {
	APPVIEW_FRAGMENT,
	ColibriError,
	classifyThrown,
	createLogger,
	EVENTS_LXM,
	serviceRefFor,
	spaceAuthority,
} from "@colibri-social/lib";
import { appViewOrigin } from "@colibri-social/sdk";
import { LiveConnection } from "@colibri-social/sdk/live";
import { NodeDirectory, socketOrigin } from "@colibri-social/sdk/nodes";
import { Transport } from "@colibri-social/sdk/transport";
import {
	type Accessor,
	createEffect,
	createSignal,
	getOwner,
	on,
	onCleanup,
	runWithOwner,
	untrack,
} from "solid-js";
import {
	type Auth,
	appViewDid,
	appViewHost,
	appViewServiceRef,
	appViewUrl,
} from "./auth";
import { withDeadline } from "./auth/deadline";
import { createOAuthFetch } from "./auth/fetch";
import { endsSession } from "./auth/session-health";
import { isExperimentOn, VOICE_RELAY_EXPERIMENT } from "./data/experiments";
import { clearFederationCache } from "./data/federation-storage";
import { browserLiveEnvironment } from "./data/live-environment";
import { type ReactiveLive, reactiveLive } from "./data/live-signals";
import {
	cacheNamespace,
	clearDeviceCache,
	createMessageCache,
} from "./data/message-cache";
import { createOutboxQueue } from "./data/outbox/queue";
import { setMediaOrigins } from "./data/remote/media-origin";
import { createRemoteSource } from "./data/remote/source";
import { deferUnlessDesktop, installResumeSync } from "./data/resume";
import { effectiveScreenCodec } from "./data/screen-codec-override";
import { createSpaceCache } from "./data/space-cache";
import { createDataStore, type DataStore } from "./data/store";
import { installVoiceEngine } from "./data/voice/install";
import { installBadge } from "./native/badge";
import { installNativeCall } from "./native/call";
import { deviceNotifications } from "./native/notifications/device";
import { osNotifier } from "./native/notifications/index";
import {
	bindPush,
	createPush,
	createReadSweep,
	currentPush,
	pushActivations,
	readTargets,
	teardownLeftoverPush,
} from "./native/push/index";
import {
	oauthRefreshSettled,
	QUIT_DRAIN_MS,
	setBeforeExit,
} from "./native/quit-guard";
import { usePlatform } from "./screen/platform";
import { reportError } from "./sentry/report";
import { isNativeShell } from "./shell/desktop/window-chrome";

const log = createLogger("session");

const SESSION_START_TIMEOUT_MS = 30_000;

const nativeFetch: typeof fetch = async (input, init) => {
	const { fetch: tauriFetch } = await import("@tauri-apps/plugin-http");

	return tauriFetch(input, init);
};

const SIGN_OUT_DRAIN_MS = 2_500;

type SignedInSession = {
	store: DataStore;
	live: ReactiveLive<LiveConnection>;
	node: Accessor<string>;
	warm: boolean;
};

export type SessionState =
	| { kind: "idle" }
	| { kind: "loading" }
	| { kind: "ready"; session: SignedInSession }
	| { kind: "failed"; error: ColibriError };

export const createSignedInSession = (
	auth: Auth,
	options: { startTimeoutMs?: number } = {},
) => {
	const startTimeoutMs = options.startTimeoutMs ?? SESSION_START_TIMEOUT_MS;
	const [state, setState] = createSignal<SessionState>({ kind: "idle" });
	const [attempt, setAttempt] = createSignal(0);
	let activeStore: DataStore | undefined;

	createEffect(
		on([auth.agent, attempt], ([agent]) => {
			const did = agent?.did;
			const status = untrack(auth.status);

			const usable =
				status === "signedIn" || status === "offline" || status === "resuming";

			if (!agent || !did || !usable) {
				setState({ kind: "idle" });

				return;
			}

			const owner = getOwner();
			let cancelled = false;
			let session: SignedInSession | undefined;
			let clearBeforeExit: (() => void) | undefined;
			let uninstallCall: (() => void) | undefined;
			let uninstallResume: (() => void) | undefined;
			let stopFollowingNodes: (() => void) | undefined;
			let uninstallVoice: (() => void) | undefined;
			let uninstallBadge: (() => void) | undefined;
			let uninstallPush: (() => void) | undefined;
			let stopHosting: (() => void) | undefined;

			const fetch = isNativeShell() ? nativeFetch : undefined;
			const nodes = new NodeDirectory({ mainUrl: appViewUrl(), fetch });

			const transport = new Transport({
				session: {
					did,
					accountHost: auth.accountHost,
					accountIssuer: auth.accountIssuer,
					fetchHandler: (path, init) => agent.fetchHandler(path, init),
				},
				appView: appViewUrl(),
				nodes,
				fetch,
				uploadFetch: createOAuthFetch(),
				onScopesRejected: (method) => auth.health.noteScopesRejected(method),
			});

			const live = reactiveLive(
				new LiveConnection({
					transport,
					watch: "none",
					onAuthFailure: (error) => {
						if (error.code === "ScopesMissing") {
							auth.health.noteScopesRejected(EVENTS_LXM);

							return;
						}

						if (error.code === "StorageStalled") {
							log.warn("the live token couldn't be read from storage", {
								code: error.code,
							});

							return;
						}

						if (!endsSession(error.code)) {
							reportError(error, { stage: "socket" });
						}

						auth.onAuthFailure(error.code);
					},
					isSessionDead: () => auth.health.dead(),
					environment: browserLiveEnvironment(),
				}),
			);

			const adoptMediaNode = () => {
				setMediaOrigins(appViewUrl(), nodes.endpointFor("api"));
			};

			stopFollowingNodes = nodes.subscribe(adoptMediaNode);
			void transport.ready.then(adoptMediaNode);
			setState({ kind: "loading" });

			const namespace = cacheNamespace(appViewDid(), did);
			const spaces = createSpaceCache({ namespace });

			const starting = spaces
				.load()
				.catch(() => undefined)
				.then((snapshot) =>
					createRemoteSource({
						transport,
						live,
						cachedViewer:
							snapshot?.viewer?.did === did ? snapshot.viewer : undefined,
						onScopesRejected: (method) =>
							auth.health.noteScopesRejected(method),
					}).then((source) => ({ source, warm: !!snapshot })),
				);

			withDeadline(
				starting,
				startTimeoutMs,
				() => new ColibriError({ code: "Timeout", method: "session.start" }),
			).then(
				({ source, warm }) => {
					if (cancelled) return;

					const cache = createMessageCache({ namespace });

					const store = createDataStore(source, {
						cache,
						spaces,
						outbox: {
							queue: createOutboxQueue({ owner: namespace }),
							held: () => auth.health.dead() || live.writeMode() === "readOnly",
						},
						live,
					});

					activeStore = store;

					clearBeforeExit = setBeforeExit(() =>
						Promise.all([
							store.outbox.drain(QUIT_DRAIN_MS),
							oauthRefreshSettled(did),
						]),
					);

					runWithOwner(owner, () => {
						createEffect(
							on(
								[live.status, auth.health.dead, live.writeMode],
								([status, dead, mode]) => {
									if (status === "open" && !dead && mode !== "readOnly") {
										store.outbox.flush();
									}
								},
								{ defer: true },
							),
						);
					});

					stopHosting = source.startHosting();
					uninstallCall = installNativeCall(store);

					const push = createPush({
						source,
						device: deviceNotifications(),
					});

					const sweep = createReadSweep({
						targets: () => (push.active() ? readTargets(store) : []),
						dismiss: (channels) => void push.dismissRead(channels),
					});

					const unbindPush = bindPush(push);
					const stopPush = push.watch();

					uninstallPush = () => {
						sweep.cancel();
						stopPush();
						unbindPush();
					};

					uninstallResume = installResumeSync(
						{
							catchUp: () => {
								void nodes.refreshIfStale().then(live.rebalance);
								store.catchUp();
								store.outbox.flush();
								sweep.schedule();
							},
							pauseCatchUp: store.pauseCatchUp,
						},
						live,
						undefined,
						deferUnlessDesktop(() => usePlatform()() === "desktop"),
					);

					uninstallBadge = installBadge(store);

					uninstallVoice = installVoiceEngine({
						agent,
						appViewHost: appViewHost("ws"),
						pickHost: (avoid) => nodes.endpointFor("voice", avoid),
						describeNode: nodes.nodeAt,
						forceRelay: () =>
							isExperimentOn(store.preferences, VOICE_RELAY_EXPERIMENT),
						screenCodec: () =>
							effectiveScreenCodec(store.preferences.client().developerMode),
						serviceRef: appViewServiceRef(),
						serverFor: (channel) => {
							const app = live.managingApp(spaceAuthority(channel));
							const origin = appViewOrigin(app);
							const remoteNodes = transport.nodesFor(app);

							if (app === appViewDid() || !origin || !remoteNodes) {
								return undefined;
							}

							void remoteNodes.refreshIfStale();

							return {
								appViewHost: appViewHost("ws", origin),
								serviceRef: serviceRefFor(app, APPVIEW_FRAGMENT),
								pickHost: (avoid) => remoteNodes.endpointFor("voice", avoid),
								describeNode: remoteNodes.nodeAt,
							};
						},
						viewerDid: did,
					});

					session = {
						store,
						live,
						node: () => socketOrigin(live.host()),
						warm,
					};

					setState({ kind: "ready", session });
				},
				(thrown: unknown) => {
					if (cancelled) return;

					const error = classifyThrown(thrown, { method: "session.start" });

					log.warn("starting the session failed", { code: error.code });
					live.close();
					setState({ kind: "failed", error });
				},
			);

			onCleanup(() => {
				cancelled = true;
				uninstallCall?.();
				uninstallResume?.();
				stopFollowingNodes?.();
				uninstallVoice?.();
				uninstallBadge?.();
				uninstallPush?.();
				stopHosting?.();
				clearBeforeExit?.();

				if (activeStore === session?.store) activeStore = undefined;

				session?.store.dispose();
				live.close();
			});
		}),
	);

	createEffect(
		on(auth.status, (status, previous) => {
			if (status === "signedOut" && previous && previous !== "signedOut") {
				void clearDeviceCache();
				clearFederationCache();
				void osNotifier().then((notifier) => notifier.clearAll());
				void teardownLeftoverPush();
			}
		}),
	);

	return {
		state: state as Accessor<SessionState>,
		retry: () => setAttempt((value) => value + 1),
		beforeSignOut: async () => {
			pushActivations.discard();

			await Promise.all([
				currentPush()?.disable(),
				activeStore?.outbox.drain(SIGN_OUT_DRAIN_MS),
			]);
		},
	};
};
