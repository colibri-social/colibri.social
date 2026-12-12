import { createLogger } from "@colibri-social/lib";
import {
	createEffect,
	ErrorBoundary,
	lazy,
	Match,
	Show,
	Suspense,
	Switch,
} from "solid-js";
import { createAuth } from "./auth";
import { AccountActionsContext } from "./auth/account-actions";
import { LiveStatusContext } from "./data/live-context";
import { createMockSource } from "./data/mock/source";
import { createMockVoiceConnection } from "./data/mock/voice";
import { reportAttribution } from "./data/report-attribution";
import { createDataStore, DataContext, type DataStore } from "./data/store";
import { setVoiceConnectionMonitor } from "./data/voice";
import { installNativeCall } from "./native/call";
import { Providers } from "./providers";
import { usePlatform } from "./screen/platform";
import { ProfileGate } from "./screens/onboarding/ProfileGate";
import { AuthGate } from "./screens/signin/AuthGate";
import { setReportingAccount } from "./sentry/account";
import { CrashReport } from "./sentry/CrashReport";
import { identifyUser } from "./sentry/init";
import { reportError } from "./sentry/report";
import { createSignedInSession } from "./session";
import { ColdStart } from "./shell/boot-gate";
import { isChunkLoadError, reloadForNewBuild } from "./shell/chunk-load-error";
import { ErrorReportsSync } from "./shell/error-reports-sync";
import { LaunchScreen } from "./shell/launch/LaunchScreen";
import { StartupError } from "./shell/launch/StartupError";
import { MobileShell } from "./shell/MobileShell";
import { MotionSync } from "./shell/motion-sync";
import { RecordExplorerSync } from "./shell/record-explorer-sync";
import { ThemeSync } from "./shell/theme-sync";
import { TimeFormatSync } from "./shell/time-format-sync";

const DesktopShell = lazy(() =>
	import("./shell/desktop/DesktopShell").then((module) => ({
		default: module.DesktopShell,
	})),
);

const useMock = import.meta.env.VITE_COLIBRI_MOCK === "1";

const log = createLogger("app");

const Shells = (props: { store: DataStore }) => {
	const platform = usePlatform();

	return (
		<DataContext.Provider value={props.store}>
			<ThemeSync />
			<MotionSync />
			<TimeFormatSync />
			<RecordExplorerSync />
			<ErrorReportsSync />
			<Show when={platform() === "desktop"} fallback={<MobileShell />}>
				<Suspense fallback={<LaunchScreen />}>
					<DesktopShell />
				</Suspense>
			</Show>
		</DataContext.Provider>
	);
};

const MockApp = () => {
	const source = createMockSource();

	const store = createDataStore(source, {
		live: {
			epoch: () => undefined,
			rateLimits: () => ({
				messages: [{ windowMs: 10_000, channel: 1, space: 100, global: 100 }],
				reactions: [],
			}),
		},
	});

	setVoiceConnectionMonitor(createMockVoiceConnection(source.world));
	installNativeCall(store);

	return <Shells store={store} />;
};

const SignedInApp = (props: {
	session: ReturnType<typeof createSignedInSession>;
}) => {
	const state = () => {
		return props.session.state();
	};

	return (
		<Switch fallback={<LaunchScreen />}>
			<Match
				when={(() => {
					const current = state();

					return current.kind === "failed" ? current : undefined;
				})()}
			>
				{(failed) => (
					<StartupError error={failed().error} onRetry={props.session.retry} />
				)}
			</Match>
			<Match
				when={(() => {
					const current = state();

					return current.kind === "ready" ? current.session : undefined;
				})()}
				keyed
			>
				{(session) => (
					<LiveStatusContext.Provider
						value={{ ...session.live, node: session.node }}
					>
						<ProfileGate store={session.store}>
							<Show
								when={session.warm}
								fallback={
									<ColdStart store={session.store}>
										<Shells store={session.store} />
									</ColdStart>
								}
							>
								<Shells store={session.store} />
							</Show>
						</ProfileGate>
					</LiveStatusContext.Provider>
				)}
			</Match>
		</Switch>
	);
};

const RemoteApp = () => {
	const platform = usePlatform();
	const auth = createAuth();
	const session = createSignedInSession(auth);
	const [includeAccount] = reportAttribution();

	createEffect(() => {
		const did = auth.did();
		const optedIn = includeAccount();

		identifyUser(optedIn ? did : undefined);
		setReportingAccount({ did, optedIn });
	});

	return (
		<AuthGate auth={auth} platform={platform()}>
			<AccountActionsContext.Provider
				value={{
					signOut: () => auth.signOut({ beforeSignOut: session.beforeSignOut }),
				}}
			>
				<ErrorBoundary fallback={(thrown) => <AppCrashed thrown={thrown} />}>
					<SignedInApp session={session} />
				</ErrorBoundary>
			</AccountActionsContext.Provider>
		</AuthGate>
	);
};

const AppCrashed = (props: { thrown: unknown }) => {
	if (isChunkLoadError(props.thrown) && reloadForNewBuild()) {
		return <LaunchScreen />;
	}

	const error = reportError(props.thrown, {
		method: "app.render",
		stage: "render",
		severity: "fatal",
	});

	log.error("the app stopped rendering", { code: error.code });

	return (
		<StartupError
			error={error}
			onRetry={() => window.location.reload()}
			report={<CrashReport eventId={error.eventId} />}
		/>
	);
};

export const App = () => {
	return (
		<Providers>
			<ErrorBoundary fallback={(thrown) => <AppCrashed thrown={thrown} />}>
				<Show when={useMock} fallback={<RemoteApp />}>
					<MockApp />
				</Show>
			</ErrorBoundary>
		</Providers>
	);
};
