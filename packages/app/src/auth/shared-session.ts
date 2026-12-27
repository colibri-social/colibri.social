import {
	ColibriError,
	classifyResponse,
	classifyThrown,
} from "@colibri-social/lib";
import type { ServiceAuthRequest } from "../data/supporter-link";
import {
	asSignInError,
	BADGE_DOCS_PATH,
	defaultLoadClient,
	FALLBACK_DATABASE,
	FALLBACK_FLAG_KEY,
	log,
	PRIMARY_DATABASE,
	RETURN_KEY,
	SUB_KEY,
	safeStorage,
} from "./auth-helpers";
import type { AuthOptions } from "./auth-types";
import { SIGN_IN_PATH } from "./callback";
import { makeClientId, makeClientMetadata } from "./client-id";
import { REFRESHED_AT_KEY } from "./session-end";

const SERVICE_AUTH_METHOD = "com.atproto.server.getServiceAuth";

export type SharedSession = {
	did: string;
	serviceAuth: (request: ServiceAuthRequest) => Promise<string>;
};

export type SharedSessionResult =
	| { status: "signedOut" }
	| { status: "unreachable" }
	| { status: "signedIn"; session: SharedSession };

export type SharedSessionOptions = Pick<
	AuthOptions,
	"loadClient" | "storage" | "location"
>;

export const openSharedSession = async (
	options: SharedSessionOptions = {},
): Promise<SharedSessionResult> => {
	const local = safeStorage(() => options.storage ?? localStorage);
	const sub = local.get(SUB_KEY);

	if (!sub) return { status: "signedOut" };

	const input = {
		native: false,
		location: options.location ?? window.location,
	};

	try {
		const client = await (options.loadClient ?? defaultLoadClient)({
			clientId: makeClientId(input),
			clientMetadata: makeClientMetadata(input),
			database:
				local.get(FALLBACK_FLAG_KEY) === "1"
					? FALLBACK_DATABASE
					: PRIMARY_DATABASE,
			onSessionDeleted: () => {},
			onSessionUpdated: () => {
				local.set(REFRESHED_AT_KEY, String(Date.now()));
			},
		});

		const oauth = await client.restore(sub);

		const serviceAuth = async (request: ServiceAuthRequest) => {
			const params = new URLSearchParams({
				aud: request.aud,
				lxm: request.lxm,
				exp: String(request.exp),
			});

			try {
				const res = await oauth.fetchHandler(
					`/xrpc/${SERVICE_AUTH_METHOD}?${params}`,
				);

				if (!res.ok) {
					throw classifyResponse({
						status: res.status,
						body: await res.text().catch(() => ""),
						method: SERVICE_AUTH_METHOD,
						retryAfter: res.headers.get("retry-after"),
					});
				}

				const { token } = (await res.json()) as { token?: unknown };

				if (typeof token !== "string" || !token) {
					throw new ColibriError({
						code: "MalformedResponse",
						method: SERVICE_AUTH_METHOD,
					});
				}

				return token;
			} catch (err) {
				throw classifyThrown(err, { method: SERVICE_AUTH_METHOD });
			}
		};

		return { status: "signedIn", session: { did: oauth.did, serviceAuth } };
	} catch (err) {
		const failure = asSignInError(err);

		log.warn("the saved sign-in could not be opened outside the app", {
			code: failure.code,
		});

		return { status: failure.needsReauth ? "signedOut" : "unreachable" };
	}
};

export const signInFromBadgeDocs = () => {
	safeStorage(() => sessionStorage).set(RETURN_KEY, BADGE_DOCS_PATH);
	window.location.assign(SIGN_IN_PATH);
};
