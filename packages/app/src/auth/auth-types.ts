import type { Agent } from "@atproto/api";
import type {
	BrowserOAuthClient,
	OAuthSession,
} from "@atproto/oauth-client-browser";
import type { ColibriError, ColibriErrorCode } from "@colibri-social/lib";
import type { Accessor } from "solid-js";
import type { ResumeEnvironment } from "../data/resume";
import type { DatabaseOptions } from "./auth-helpers";
import type { ClientMetadata } from "./client-id";
import type { SessionHealth } from "./session-health";

export type SignOutOptions = {
	beforeSignOut?: () => Promise<unknown>;
};

export type SignInOptions = {
	create?: boolean;
	handle?: string;
};

export type OAuthClientLike = Pick<
	BrowserOAuthClient,
	"init" | "restore" | "revoke" | "callback" | "authorize" | "signIn"
> & { clientMetadata: { redirect_uris: readonly string[] } };

export type LoadOAuthClient = (options: {
	clientId: string;
	clientMetadata?: ClientMetadata;
	database: DatabaseOptions;
	onSessionDeleted: (sub: string, cause: unknown) => void;
	onSessionUpdated: () => void;
}) => Promise<OAuthClientLike>;

export type AuthStatus =
	| "loading"
	| "failed"
	| "signedOut"
	| "completing"
	| "signedIn"
	| "offline"
	| "resuming"
	| "expired";

export type SignInPhase = "checking" | "redirecting" | "browser";

export type BoundAgent = {
	agent: Agent;
	bind: (oauth: OAuthSession) => void;
	hold: () => void;
	release: () => void;
};

export type ScopeNotice = {
	methods: string[];
	features: string[];
};

export type AuthOptions = {
	native?: boolean;
	loadClient?: LoadOAuthClient;
	storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
	session?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
	location?: Pick<
		Location,
		"hostname" | "host" | "port" | "pathname" | "search" | "hash"
	>;
	navigate?: (path: string) => void;
	leave?: (path: string) => void;
	openBrowser?: (url: string) => void;
	webAuth?: (url: string, scheme: string) => Promise<string>;
	cancelWebAuth?: () => Promise<void>;
	onSignedOut?: () => void | Promise<void>;
	startupTimeoutMs?: number;
	beforeSignOutTimeoutMs?: number;
	appVersion?: string;
	resumeEnvironment?: ResumeEnvironment | null;
	reconnectBaseMs?: number;
};

export type Auth = {
	status: Accessor<AuthStatus>;
	agent: Accessor<Agent | undefined>;
	did: Accessor<string | undefined>;
	accountHost: Accessor<string | undefined>;
	accountIssuer: Accessor<string | undefined>;
	phase: Accessor<SignInPhase | undefined>;
	signInUrl: Accessor<string | undefined>;
	error: Accessor<ColibriError | undefined>;
	startupError: Accessor<ColibriError | undefined>;
	missingScopes: Accessor<string[]>;
	scopeNotice: Accessor<ScopeNotice | undefined>;
	dismissScopeNotice: () => void;
	expiredCode: Accessor<ColibriErrorCode | undefined>;
	health: SessionHealth;
	init: () => Promise<void>;
	retryInit: () => Promise<void>;
	signIn: (handle: string, options?: SignInOptions) => Promise<void>;
	reauthorize: () => Promise<void>;
	signOut: (options?: SignOutOptions) => Promise<void>;
	hasStoredAccount: () => boolean;
	lastHandle: () => string | undefined;
	completeCallback: (params: URLSearchParams) => Promise<boolean>;
	cancelSignIn: () => void;
	openSignInInBrowser: () => void;
	retrySignIn: () => Promise<void>;
	redirectToSignIn: () => void;
	clearError: () => void;
	onAuthFailure: (code: ColibriErrorCode) => void;
};
