import type { CallOutputKind, CallOutputRoute } from "@colibri-social/ui";
import { createEffect, createSignal, on, onCleanup } from "solid-js";

export type CallAudioRoutePort = {
	list: () => CallOutputRoute[];
	select: (id: string) => void;
	refresh: () => void;
	onChange: (listener: () => void) => () => void;
};

type RouteBridge = {
	routes?: () => string;
	refreshRoutes?: () => void;
	setRoute?: (id: string) => void;
};

const ROUTE_EVENT = "colibri-call-route";

const KINDS: readonly CallOutputKind[] = [
	"speaker",
	"earpiece",
	"bluetooth",
	"wired",
	"usb",
	"car",
];

const isRoute = (value: unknown): value is CallOutputRoute => {
	if (typeof value !== "object" || value === null) return false;

	const route = value as Record<string, unknown>;

	return (
		typeof route.id === "string" &&
		KINDS.includes(route.kind as CallOutputKind) &&
		typeof route.active === "boolean" &&
		(route.name === undefined ||
			route.name === null ||
			typeof route.name === "string")
	);
};

export const parseCallAudioRoutes = (json: string): CallOutputRoute[] => {
	try {
		const value: unknown = JSON.parse(json);

		return Array.isArray(value) ? value.filter(isRoute) : [];
	} catch {
		return [];
	}
};

const bridgeCallAudioRoutePort = (): CallAudioRoutePort | undefined => {
	if (typeof window === "undefined") return undefined;

	const bridge = (window as unknown as { __colibriCall?: RouteBridge })
		.__colibriCall;

	const routes = bridge?.routes;
	const setRoute = bridge?.setRoute;

	if (!bridge || !routes || !setRoute) return undefined;

	return {
		list: () => parseCallAudioRoutes(routes.call(bridge)),
		select: (id) => setRoute.call(bridge, id),
		refresh: () => bridge.refreshRoutes?.call(bridge),
		onChange: (listener) => {
			window.addEventListener(ROUTE_EVENT, listener);

			return () => window.removeEventListener(ROUTE_EVENT, listener);
		},
	};
};

export const createCallAudioRoutes = (
	inCall: () => boolean,
	port: CallAudioRoutePort | undefined = bridgeCallAudioRoutePort(),
) => {
	const [routes, setRoutes] = createSignal<CallOutputRoute[]>([]);

	if (!port) return { routes, select: (_id: string) => {} };

	const read = () => {
		setRoutes(inCall() ? port.list() : []);
	};

	onCleanup(port.onChange(read));

	createEffect(
		on(inCall, (active) => {
			read();

			if (active) port.refresh();
		}),
	);

	return { routes, select: (id: string) => port.select(id) };
};
