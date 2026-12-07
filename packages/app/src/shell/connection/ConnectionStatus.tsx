import type {
	DrainNotice,
	LiveStatus,
	WriteMode,
} from "@colibri-social/sdk/live";
import {
	ConnectionCard,
	type ConnectionCardProps,
	type ConnectionCardState,
} from "@colibri-social/ui";
import {
	type Accessor,
	createEffect,
	createSignal,
	on,
	onCleanup,
} from "solid-js";

export const CONNECTION_GRACE_MS = 2_500;
export const RETRY_FEEDBACK_MS = 4_000;

const createOnline = (): Accessor<boolean> => {
	const [online, setOnline] = createSignal(
		typeof navigator === "undefined" || navigator.onLine !== false,
	);

	const up = () => {
		return setOnline(true);
	};

	const down = () => {
		return setOnline(false);
	};

	window.addEventListener("online", up);
	window.addEventListener("offline", down);

	onCleanup(() => {
		window.removeEventListener("online", up);
		window.removeEventListener("offline", down);
	});

	return online;
};

const createTimeout = () => {
	let timer: ReturnType<typeof setTimeout> | undefined;

	const stop = () => {
		if (timer === undefined) return;

		clearTimeout(timer);
		timer = undefined;
	};

	const start = (ms: number, run: () => void) => {
		stop();

		timer = setTimeout(() => {
			timer = undefined;
			run();
		}, ms);
	};

	onCleanup(stop);

	return { start, stop, pending: () => timer !== undefined };
};

export type ConnectionStatusProps = {
	status: LiveStatus;
	online?: boolean;
	onRetry: () => void;
	retryAt?: number;
	writeMode?: WriteMode;
	drain?: DrainNotice;
	platform: ConnectionCardProps["platform"];
};

export const ConnectionStatus = (props: ConnectionStatusProps) => {
	const browserOnline = createOnline();

	const online = () => {
		return props.online ?? browserOnline();
	};

	const [settled, setSettled] = createSignal(false);
	const [retrying, setRetrying] = createSignal(false);
	const grace = createTimeout();
	const feedback = createTimeout();

	const degraded = () => {
		return props.status === "reconnecting" || props.status === "unreachable";
	};

	createEffect(() => {
		if (!degraded()) {
			grace.stop();
			setSettled(false);

			return;
		}

		if (settled() || grace.pending()) return;

		grace.start(CONNECTION_GRACE_MS, () => setSettled(true));
	});

	createEffect(
		on(
			() => props.status,
			(status) => {
				if (status === "unreachable") return;

				feedback.stop();
				setRetrying(false);
			},
		),
	);

	const state = (): ConnectionCardState | undefined => {
		if (!online()) return "offline";
		if (settled() && props.status === "unreachable") return "unreachable";
		if (settled() && props.status === "reconnecting") return "reconnecting";
		if (props.writeMode === "readOnly") return "readOnly";
		if (props.drain && props.drain.deadline > Date.now()) return "restarting";

		return undefined;
	};

	const retry = () => {
		setRetrying(true);
		feedback.start(RETRY_FEEDBACK_MS, () => setRetrying(false));
		props.onRetry();
	};

	return (
		<ConnectionCard
			state={state() ?? "reconnecting"}
			visible={state() !== undefined}
			platform={props.platform}
			retryAt={props.retryAt}
			deadline={props.drain?.deadline}
			retrying={retrying()}
			onRetry={retry}
		/>
	);
};
