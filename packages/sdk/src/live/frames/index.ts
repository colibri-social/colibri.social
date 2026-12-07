import type { ServerFrame } from "@colibri-social/lib";
import type { LiveEvent } from "../../events.js";
import { messageFrameEvents } from "./messages.js";
import type { FrameContext } from "./shared.js";
import { spaceFrameEvents } from "./spaces.js";

export type { FrameContext } from "./shared.js";

export const toLiveEvents = (
	frame: ServerFrame,
	context: FrameContext = {},
): LiveEvent[] => {
	return messageFrameEvents(frame) ?? spaceFrameEvents(frame, context) ?? [];
};
