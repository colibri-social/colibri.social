import {
	Agent,
	type AtpSessionData,
	type AtpSessionEvent,
	CredentialSession,
} from "@atproto/api";
import { classifyThrown, createLogger } from "@colibri-social/lib";
import type { KeyValueStore } from "../store.js";
import { type IdentityOptions, resolveDid, resolvePds } from "./identity.js";

export type PasswordLogin = IdentityOptions & {
	identifier: string;
	password: string;
	service?: string;
	store: KeyValueStore;
};

type StoredSession = {
	service: string;
	session: AtpSessionData;
};

const log = createLogger("client/session");

const SESSION_KEY = "colibri.session.v1";

const keyFor = (identifier: string) => {
	return `${SESSION_KEY}:${identifier.trim().replace(/^@/, "").toLowerCase()}`;
};

const readStored = (
	store: KeyValueStore,
	key: string,
): StoredSession | undefined => {
	const raw = store.get(key);

	if (!raw) return undefined;

	try {
		const parsed = JSON.parse(raw) as Partial<StoredSession>;

		return parsed.service && parsed.session?.refreshJwt
			? (parsed as StoredSession)
			: undefined;
	} catch {
		return undefined;
	}
};

const sessionFor = (login: PasswordLogin, service: string, key: string) => {
	const persist = (
		event: AtpSessionEvent,
		session: AtpSessionData | undefined,
	) => {
		if (event === "expired" || event === "create-failed") {
			login.store.delete(key);

			return;
		}

		if (session && (event === "create" || event === "update")) {
			login.store.set(key, JSON.stringify({ service, session }));
		}
	};

	return new CredentialSession(new URL(service), login.fetch, persist);
};

const resumed = async (
	login: PasswordLogin,
	key: string,
): Promise<Agent | undefined> => {
	const stored = readStored(login.store, key);

	if (!stored) return undefined;

	const session = sessionFor(login, stored.service, key);

	try {
		await session.resumeSession(stored.session);

		return new Agent(session);
	} catch (error) {
		log.info("the stored session couldn't be resumed, signing in again", {
			code: classifyThrown(error).code,
		});

		login.store.delete(key);

		return undefined;
	}
};

export const passwordAgent = async (login: PasswordLogin): Promise<Agent> => {
	const key = keyFor(login.identifier);
	const existing = await resumed(login, key);

	if (existing) return existing;

	const service =
		login.service ??
		(await resolvePds(await resolveDid(login.identifier, login), login));

	const session = sessionFor(login, service, key);

	await session.login({
		identifier: login.identifier,
		password: login.password,
	});

	return new Agent(session);
};
