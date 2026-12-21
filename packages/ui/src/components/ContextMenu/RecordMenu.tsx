import {
	developerItems,
	EntryContextMenu,
	type TargetContextMenuProps,
} from "./menu-entries";

export type RecordContextMenuProps = TargetContextMenuProps & {
	label: string;
	copyLabel?: string;
	onCopyAtUri?: () => void;
	onShowInExplorer?: () => void;
};

export const RecordContextMenu = (props: RecordContextMenuProps) => {
	return (
		<EntryContextMenu
			label={props.label}
			entries={() =>
				developerItems(
					{
						developerMode: true,
						onCopyAtUri: props.onCopyAtUri,
						onShowInExplorer: props.onShowInExplorer,
					},
					props.copyLabel,
				)
			}
			disabled={props.disabled}
			onOpenChange={props.onOpenChange}
			class={props.class}
		>
			{props.children}
		</EntryContextMenu>
	);
};
