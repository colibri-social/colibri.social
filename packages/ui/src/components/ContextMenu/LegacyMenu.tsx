import { MinusCircleIcon } from "@solar-icons/solid/bold/minus-circle";
import {
	type DropdownMenuEntry,
	MenuDrawer,
} from "../DropdownMenu/DropdownMenu";
import {
	EntryContextMenu,
	sectionEntries,
	type TargetContextMenuProps,
} from "./menu-entries";

export type LegacySpaceMenuActions = {
	onRemove?: () => void;
};

export const legacySpaceMenuLabel = (name: string) => {
	return `${name}, community options`;
};

export const legacySpaceMenuEntries = (
	actions: LegacySpaceMenuActions,
): DropdownMenuEntry[] => {
	return sectionEntries([
		{
			items: [
				actions.onRemove && {
					label: "Remove from sidebar",
					get icon() {
						return <MinusCircleIcon />;
					},
					tone: "destructive",
					onSelect: actions.onRemove,
				},
			],
		},
	]);
};

export type LegacySpaceContextMenuProps = LegacySpaceMenuActions &
	TargetContextMenuProps & { name: string };

export const LegacySpaceContextMenu = (props: LegacySpaceContextMenuProps) => {
	return (
		<EntryContextMenu
			label={legacySpaceMenuLabel(props.name)}
			entries={() => legacySpaceMenuEntries(props)}
			disabled={props.disabled}
			onOpenChange={props.onOpenChange}
			class={props.class}
		>
			{props.children}
		</EntryContextMenu>
	);
};

export type LegacySpaceDrawerProps = LegacySpaceMenuActions & {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	name: string;
};

export const LegacySpaceDrawer = (props: LegacySpaceDrawerProps) => {
	return (
		<MenuDrawer
			open={props.open}
			onOpenChange={props.onOpenChange}
			label={legacySpaceMenuLabel(props.name)}
			title={props.name}
			items={legacySpaceMenuEntries(props)}
		/>
	);
};
