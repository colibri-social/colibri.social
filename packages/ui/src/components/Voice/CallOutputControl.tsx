import { BluetoothIcon } from "@solar-icons/solid/bold/bluetooth";
import { HeadphonesRoundIcon } from "@solar-icons/solid/bold/headphones-round";
import { SmartphoneIcon } from "@solar-icons/solid/bold/smartphone";
import { VolumeLoudIcon } from "@solar-icons/solid/bold/volume-loud";
import { WheelIcon } from "@solar-icons/solid/bold/wheel";
import { createSignal, type JSX } from "solid-js";
import { MenuDrawer } from "../DropdownMenu/DropdownMenu";
import { CallControlButton, type CallControlSize } from "./CallControls";

export type CallOutputKind =
	| "speaker"
	| "earpiece"
	| "bluetooth"
	| "wired"
	| "usb"
	| "car";

export type CallOutputRoute = {
	id: string;
	kind: CallOutputKind;
	name?: string | null;
	active: boolean;
};

export type CallOutputControlProps = {
	routes: CallOutputRoute[];
	onSelect: (id: string) => void;
	size?: CallControlSize;
};

export const CALL_OUTPUT_COPY = {
	label: "Audio output",
	speaker: "Speaker",
	earpiece: "Phone",
	bluetooth: "Bluetooth",
	wired: "Headphones",
	usb: "USB audio",
	car: "Car",
} as const;

const ICONS: Record<CallOutputKind, () => JSX.Element> = {
	speaker: () => <VolumeLoudIcon />,
	earpiece: () => <SmartphoneIcon />,
	bluetooth: () => <BluetoothIcon />,
	wired: () => <HeadphonesRoundIcon />,
	usb: () => <HeadphonesRoundIcon />,
	car: () => <WheelIcon />,
};

export const callOutputLabel = (route: CallOutputRoute) => {
	return route.name?.trim() || CALL_OUTPUT_COPY[route.kind];
};

export const CallOutputControl = (props: CallOutputControlProps) => {
	const [open, setOpen] = createSignal(false);

	const active = () => {
		return props.routes.find((route) => route.active) ?? props.routes[0];
	};

	const label = () => {
		const current = active();

		return current
			? `${CALL_OUTPUT_COPY.label}: ${callOutputLabel(current)}`
			: CALL_OUTPUT_COPY.label;
	};

	return (
		<>
			<CallControlButton
				label={label()}
				size={props.size}
				icon={ICONS[active()?.kind ?? "speaker"]()}
				onClick={() => setOpen(true)}
			/>
			<MenuDrawer
				open={open()}
				onOpenChange={setOpen}
				label={CALL_OUTPUT_COPY.label}
				title={CALL_OUTPUT_COPY.label}
				items={[
					{
						kind: "radio",
						value: active()?.id,
						onChange: (id) => {
							props.onSelect(id);
							setOpen(false);
						},
						options: props.routes.map((route) => ({
							value: route.id,
							label: callOutputLabel(route),
							icon: ICONS[route.kind](),
						})),
					},
				]}
			/>
		</>
	);
};
