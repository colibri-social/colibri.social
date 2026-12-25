import type { MediaDeviceOption } from "./media-devices";

type MicrophoneOption = MediaDeviceOption & { aliases?: string[] };

const SPEAKERPHONE = "Speakerphone";

const PHONE_ROUTES: readonly string[] = [SPEAKERPHONE, "Headset earpiece"];

const PHONE_LABEL = "Phone microphone";

const ROUTE_LABELS = new Map([
	["Bluetooth headset", "Bluetooth microphone"],
	["Wired headset", "Headset microphone"],
	["USB audio", "USB microphone"],
]);

const phoneMicrophone = (
	routes: readonly MediaDeviceOption[],
): MicrophoneOption[] => {
	const main =
		routes.find((route) => route.label === SPEAKERPHONE) ?? routes[0];

	if (!main) return [];

	return [
		{
			id: main.id,
			label: PHONE_LABEL,
			aliases: routes
				.filter((route) => route !== main)
				.map((route) => route.id),
		},
	];
};

export const androidMicrophones = (
	routes: readonly MediaDeviceOption[],
): MicrophoneOption[] => {
	const isPhone = (route: MediaDeviceOption) => {
		return PHONE_ROUTES.includes(route.label);
	};

	const external = routes
		.filter((route) => !isPhone(route))
		.map((route) => ({
			id: route.id,
			label: ROUTE_LABELS.get(route.label) ?? route.label,
		}));

	return [...phoneMicrophone(routes.filter(isPhone)), ...external];
};

export const selectedMicrophone = (
	microphones: readonly MicrophoneOption[],
	saved: string | undefined,
) => {
	if (!saved) return undefined;

	const merged = microphones.find((option) => option.aliases?.includes(saved));

	return merged?.id ?? saved;
};
