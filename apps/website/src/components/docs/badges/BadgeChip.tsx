import {
	type BadgeDefinition,
	BOT_BADGE_DEFINITION,
	badgeAppearanceStyle,
	FALLBACK_BADGE_DEFINITIONS,
} from "@colibri-social/app/badges";
import { Show } from "solid-js";

const DEFINITIONS = [...FALLBACK_BADGE_DEFINITIONS, BOT_BADGE_DEFINITION];

type BadgeChipProps = { identifier: string } | { definition: BadgeDefinition };

export const BadgeChip = (props: BadgeChipProps) => {
	const definition = () => {
		return "definition" in props
			? props.definition
			: DEFINITIONS.find((entry) => entry.identifier === props.identifier);
	};

	return (
		<Show when={definition()}>
			{(badge) => (
				<span
					data-badge={badge().identifier}
					class="inline-flex items-center px-1.5 text-sm leading-5 font-bold whitespace-nowrap"
					classList={{
						"rounded-md": badge().appearance?.variant !== "gradientBorder",
						"rounded-full border border-transparent":
							badge().appearance?.variant === "gradientBorder",
						"bg-(--sl-color-gray-6)": !badge().appearance,
					}}
					style={badgeAppearanceStyle(badge().appearance)}
				>
					{badge().name}
				</span>
			)}
		</Show>
	);
};
