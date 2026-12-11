import { cx } from "../../utils/cx";
import { mentionChipClass } from "../Badge/Badge";

export const PACK_CHIP_FALLBACK_LABEL = "Emoji pack";
export const WEBTILE_CHIP_FALLBACK_LABEL = "Webtile";
export const MESSAGE_CHIP_LABEL = "Message";

export const LINK_CLASS =
	"font-medium text-primary-highlight underline-offset-2 decoration-1 outline-none hover:underline focus-visible:underline focus-ring rounded-[2px]";

export const CHIP_CLASS =
	"rounded-[2px] px-0.5 no-underline [box-decoration-break:clone] [-webkit-box-decoration-break:clone] outline-none focus-ring";

export const CHANNEL_CLASS = cx(
	mentionChipClass("user", true),
	"font-medium outline-none focus-ring",
);

export const LOCKED_CLASS = cx(
	CHIP_CLASS,
	"cursor-pointer bg-[color-mix(in_srgb,var(--muted-foreground)_15%,transparent)] text-muted-foreground",
	"hover:bg-[color-mix(in_srgb,var(--muted-foreground)_25%,transparent)]",
);

export const CHIP_GLYPH_CLASS =
	"mx-px inline-block size-[0.875em]! align-[-0.09375em]";

export const CHIP_SPACE_ICON_CLASS =
	"mx-px inline-block size-[1em] overflow-hidden rounded-[3px] align-[-0.15625em]";
