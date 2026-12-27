export type BadgeAppearance = {
	variant: "solid" | "gradientBorder";
	colors: string[];
	foreground: string;
};

export type BadgeDefinition = {
	identifier: string;
	name: string;
	description: string;
	precedence?: number;
	appearance?: BadgeAppearance;
};

export type BadgeStyle = {
	background?: string;
	"background-color"?: string;
	color: string;
};

export const BOT_BADGE_DEFINITION: BadgeDefinition = {
	identifier: "bot",
	name: "BOT",
	description: "Self-declared to be automated",
	appearance: {
		variant: "solid",
		colors: ["#fafafa"],
		foreground: "#0a0a0a",
	},
};

export const TEAM_BADGE_DEFINITION: BadgeDefinition = {
	identifier: "team",
	name: "TEAM",
	description: "Official Colibri Maintainer",
	precedence: 0,
	appearance: {
		variant: "solid",
		colors: ["var(--primary-fill, #8b4dfb)"],
		foreground: "var(--primary-foreground, #ffffff)",
	},
};

export const FALLBACK_BADGE_DEFINITIONS: readonly BadgeDefinition[] = [
	TEAM_BADGE_DEFINITION,
	{
		identifier: "contributor",
		name: "CONTRIBUTOR",
		description: "Has meaningfully contributed to Colibri",
		precedence: 1,
		appearance: {
			variant: "solid",
			colors: ["#10b981"],
			foreground: "#000000",
		},
	},
	{
		identifier: "play-store-tester",
		name: "PLAY STORE TESTER",
		description: "Helped test the Colibri App for the Play Store release",
		precedence: 2,
		appearance: {
			variant: "gradientBorder",
			colors: ["#ff4d4d", "#ffcc00", "#22c55e", "#3b82f6"],
			foreground: "#ffffff",
		},
	},
	{
		identifier: "sponsor-twenty-five",
		name: "$25 SPONSOR",
		description: "Sponsors Colibri with a $25 monthly donation",
		precedence: 3,
		appearance: {
			variant: "solid",
			colors: ["#60a5fa"],
			foreground: "#000000",
		},
	},
	{
		identifier: "supporter-ten",
		name: "$10 SUPPORTER",
		description: "Supports Colibri with a $10 monthly donation",
		precedence: 4,
		appearance: {
			variant: "solid",
			colors: ["#e870df"],
			foreground: "#000000",
		},
	},
	{
		identifier: "backer-five",
		name: "$5 BACKER",
		description: "Backs Colibri with a $5 monthly donation",
		precedence: 5,
		appearance: {
			variant: "solid",
			colors: ["#22d3ee"],
			foreground: "#000000",
		},
	},
	{
		identifier: "donator",
		name: "DONATOR",
		description: "Made a donation to support Colibri",
		precedence: 6,
		appearance: {
			variant: "solid",
			colors: ["#2dd4bf"],
			foreground: "#000000",
		},
	},
];

const GRADIENT_FILL_MIX = 18;

const gradientStops = (colors: readonly string[]) => {
	return colors.length === 1 ? `${colors[0]}, ${colors[0]}` : colors.join(", ");
};

export const badgeAppearanceStyle = (
	appearance: BadgeAppearance | undefined,
): BadgeStyle | undefined => {
	if (!appearance) return undefined;

	if (appearance.variant === "gradientBorder") {
		const fill = appearance.colors.map(
			(entry) => `color-mix(in srgb, ${entry} ${GRADIENT_FILL_MIX}%, black)`,
		);

		return {
			background: `linear-gradient(90deg, ${gradientStops(fill)}) padding-box, linear-gradient(90deg, ${gradientStops(appearance.colors)}) border-box`,
			color: appearance.foreground,
		};
	}

	return {
		"background-color": appearance.colors[0],
		color: appearance.foreground,
	};
};

export const OPEN_COLLECTIVE_BADGES: ReadonlySet<string> = new Set([
	"sponsor-twenty-five",
	"supporter-ten",
	"backer-five",
	"donator",
]);
