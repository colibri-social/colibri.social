import { RefreshIcon } from "@solar-icons/solid/bold/refresh";
import { TrashBinTrashIcon } from "@solar-icons/solid/bold/trash-bin-trash";
import { Show } from "solid-js";
import { Drawer, DrawerContent } from "../Drawer/Drawer";
import { DestructiveRow, ListGroup } from "../List/List";

export type FailedMessageDrawerProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	reason?: string;
	onRetry?: () => void;
	onDelete?: () => void;
};

export const FailedMessageDrawer = (props: FailedMessageDrawerProps) => {
	const run = (action?: () => void) => {
		props.onOpenChange(false);
		action?.();
	};

	return (
		<Drawer open={props.open} onOpenChange={props.onOpenChange}>
			<DrawerContent
				title="Failed to send"
				description={props.reason ?? "This message couldn't be delivered."}
			>
				<ListGroup>
					<Show when={props.onRetry}>
						<DestructiveRow
							icon={<RefreshIcon />}
							label="Retry"
							class="text-foreground"
							onClick={() => run(props.onRetry)}
						/>
					</Show>
					<Show when={props.onDelete}>
						<DestructiveRow
							icon={<TrashBinTrashIcon />}
							label="Delete message"
							onClick={() => run(props.onDelete)}
						/>
					</Show>
				</ListGroup>
			</DrawerContent>
		</Drawer>
	);
};
