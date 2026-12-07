import type { Presence } from "@colibri-social/sdk";
import type { Presence as UiPresence } from "@colibri-social/ui";

const PRESENCE: Record<Presence["onlineState"], UiPresence> = {
	online: "online",
	away: "idle",
	dnd: "dnd",
	offline: "offline",
};

export const uiPresence = (presence: Presence | undefined): UiPresence => {
	return presence ? (PRESENCE[presence.onlineState] ?? "offline") : "offline";
};
