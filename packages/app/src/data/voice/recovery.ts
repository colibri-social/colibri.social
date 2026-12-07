import {
	type ClientVoiceFrame,
	createLogger,
	moveNowFrame,
	rttReportFrame,
	type ServerVoiceFrame,
	VOICE_SIGNAL_PATH,
} from "@colibri-social/lib";
import { socketOrigin } from "@colibri-social/sdk/nodes";
import type { VoiceMoveNotice } from "./types";

const log = createLogger("voice");

export const RECONNECT_BUDGET_MS = 120_000;

const PROBE_TIMEOUT_MS = 3_000;

const MOVE_FALLBACK_MS = 60_000;

export type VoiceServer = {
	appViewHost: string;
	serviceRef: string;
	pickHost?: (avoid: ReadonlySet<string>) => string | null;
	describeNode?: (host: string) => { id: string; region: string } | undefined;
};

export type NodeFailureCause = "socket" | "timeout" | "server" | "ice";

export type VoiceRecoveryDeps = {
	server: () => VoiceServer;
	hasSession: () => boolean;
	connected: () => boolean;
	teardownMedia: () => void;
	abandonSignaling: () => void;
	enterReconnecting: () => void;
	retry: () => void;
	giveUp: (reason: "lost" | "nodesDown") => void;
	isOffline?: () => boolean;
	now?: () => number;
};

type ProposalFrame = Extract<
	ServerVoiceFrame,
	{ $type: "social.colibri.beta.voice.defs#migrationProposal" }
>;

export type ProposalDeps = {
	probe: (url: string) => Promise<number | null>;
	stillCurrent: () => boolean;
	send: (frame: ClientVoiceFrame) => void;
	emitMove: (move: VoiceMoveNotice) => void;
};

export const voiceSocketUrl = (host: string): string => {
	const url = new URL(/^[a-z]+:\/\//i.test(host) ? host : `https://${host}`);

	url.protocol =
		url.protocol === "http:" || url.protocol === "ws:" ? "ws:" : "wss:";

	url.pathname = VOICE_SIGNAL_PATH;
	url.search = "";
	url.hash = "";

	return url.toString();
};

export const hostKey = (host: string) => {
	return socketOrigin(voiceSocketUrl(host));
};

export const reconnectDelay = (attempt: number) => {
	return Math.min(1_000 * 2 ** (attempt - 1), 10_000);
};

const browserOffline = () => {
	return typeof navigator !== "undefined" && navigator.onLine === false;
};

export const probeRoundTrip = async (url: string): Promise<number | null> => {
	let best: number | null = null;

	for (let round = 0; round < 2; round += 1) {
		const started = performance.now();

		try {
			const response = await fetch(url, {
				cache: "no-store",
				signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
			});

			if (!response.ok) return null;

			const elapsed = Math.round(performance.now() - started);

			best = best === null ? elapsed : Math.min(best, elapsed);
		} catch {
			return null;
		}
	}

	return best;
};

export const answerMigrationProposal = async (
	frame: ProposalFrame,
	deps: ProposalDeps,
): Promise<void> => {
	const deadline = Date.parse(frame.deadline);

	const results = await Promise.all(
		frame.candidates.map(async (candidate) => {
			const rttMs = await deps.probe(candidate.probeUrl).catch(() => null);

			return rttMs === null
				? { nodeId: candidate.nodeId }
				: {
						nodeId: candidate.nodeId,
						rttMs: Math.max(0, Math.round(rttMs)),
					};
		}),
	);

	if (!deps.stillCurrent()) return;

	deps.send(rttReportFrame(results));

	deps.emitMove({
		deadline: Number.isFinite(deadline)
			? deadline
			: Date.now() + MOVE_FALLBACK_MS,
		moveNow: () => {
			if (deps.stillCurrent()) deps.send(moveNowFrame());
		},
	});
};

export const createVoiceRecovery = (deps: VoiceRecoveryDeps) => {
	const isOffline = deps.isOffline ?? browserOffline;
	const now = deps.now ?? Date.now;
	const failedHosts = new Set<string>();
	let hostOverride: string | null = null;
	let shunnedHost: string | null = null;
	let attempts = 0;
	let timer: ReturnType<typeof setTimeout> | null = null;
	let lostAt: number | null = null;
	let connectedOnce = false;

	const pickFrom = (avoid: ReadonlySet<string>) => {
		return deps.server().pickHost?.(avoid) ?? null;
	};

	const resolveHost = (): string | null => {
		if (hostOverride && !failedHosts.has(hostKey(hostOverride))) {
			return hostOverride;
		}

		hostOverride = null;

		const avoid = new Set(failedHosts);

		if (shunnedHost) avoid.add(shunnedHost);

		const picked = pickFrom(avoid) ?? pickFrom(failedHosts);

		if (picked) return picked;
		if (pickFrom(new Set())) return null;

		const fallback = deps.server().appViewHost;

		return failedHosts.has(hostKey(fallback)) ? null : fallback;
	};

	const shun = (host: string | null) => {
		if (!host) return;

		shunnedHost = hostKey(host);

		if (hostOverride && hostKey(hostOverride) === shunnedHost) {
			hostOverride = null;
		}
	};

	const markFailed = (host: string | null) => {
		if (!host) return;

		failedHosts.add(hostKey(host));
		shun(host);
	};

	const hasFailed = (host: string) => {
		return failedHosts.has(hostKey(host));
	};

	const overrideWith = (host: string) => {
		hostOverride = host;

		if (shunnedHost === hostKey(host)) shunnedHost = null;
	};

	const cancelReconnect = () => {
		if (timer) clearTimeout(timer);

		timer = null;
	};

	const scheduleReconnect = () => {
		if (timer || !deps.hasSession()) return;

		deps.abandonSignaling();

		lostAt ??= now();

		if (now() - lostAt >= RECONNECT_BUDGET_MS) {
			log.warn("gave up reconnecting to voice", { attempts });
			deps.giveUp("lost");

			return;
		}

		attempts += 1;
		deps.enterReconnecting();

		timer = setTimeout(() => {
			timer = null;
			deps.retry();
		}, reconnectDelay(attempts));
	};

	const noHostLeft = () => {
		if (connectedOnce) {
			log.warn("every voice node failed, waiting to retry");
			failedHosts.clear();
			scheduleReconnect();

			return;
		}

		log.warn("no voice node is left to try");
		deps.giveUp("nodesDown");
	};

	const failNode = (
		host: string | null,
		cause: NodeFailureCause,
		code?: string,
	) => {
		if (!deps.hasSession()) return;

		if (!host || isOffline()) {
			log.info("voice setup failed while offline", { cause, code });
			deps.teardownMedia();
			scheduleReconnect();

			return;
		}

		markFailed(host);

		log.warn("a voice node failed, trying another one", {
			cause,
			code,
			node: hostKey(host),
		});

		deps.teardownMedia();
		deps.abandonSignaling();
		cancelReconnect();

		if (!resolveHost()) {
			noHostLeft();

			return;
		}

		if (deps.connected()) deps.enterReconnecting();

		deps.retry();
	};

	const recovered = () => {
		attempts = 0;
		lostAt = null;
		connectedOnce = true;
	};

	const reset = () => {
		cancelReconnect();
		hostOverride = null;
		shunnedHost = null;
		failedHosts.clear();
		attempts = 0;
		lostAt = null;
		connectedOnce = false;
	};

	const clearOverride = () => {
		hostOverride = null;
	};

	const override = () => {
		return hostOverride;
	};

	const failedList = () => {
		return [...failedHosts];
	};

	return {
		resolveHost,
		shun,
		markFailed,
		hasFailed,
		overrideWith,
		clearOverride,
		override,
		failedHosts: failedList,
		scheduleReconnect,
		cancelReconnect,
		failNode,
		noHostLeft,
		recovered,
		reset,
	};
};
