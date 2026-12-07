import type { HandleChipPolicy } from "@colibri-social/sdk";

export const HANDLE_CHIP_COPY = {
	label: "Handle in the Space header",
	options: [
		{
			value: "owner",
			title: "Owner's handle",
			description: "Shows the handle of the person who owns this Space.",
		},
		{
			value: "host",
			title: "Space host's handle",
			description: "Shows the handle of the account that hosts this Space.",
		},
		{
			value: "none",
			title: "Hidden",
			description: "Shows only the member count.",
		},
	],
} satisfies {
	label: string;
	options: { value: HandleChipPolicy; title: string; description: string }[];
};

export const handleChipPolicy = (value: unknown): HandleChipPolicy => {
	return value === "host" || value === "none" ? value : "owner";
};
