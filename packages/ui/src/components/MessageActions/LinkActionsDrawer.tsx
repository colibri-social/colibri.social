import { CopyIcon } from "@solar-icons/solid/bold/copy";
import { LinkIcon } from "@solar-icons/solid/bold/link";
import { Show } from "solid-js";
import type { MessageMenuLink } from "../ContextMenu/MessageMenu";
import { Drawer, DrawerContent } from "../Drawer/Drawer";
import { ListGroup } from "../List/List";
import { ActionRow } from "./ActionRow";
import { createFreshInputGuard } from "./fresh-input";

export type LinkActionsDrawerProps = MessageMenuLink & {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	url: string;
};

export const LinkActionsDrawer = (props: LinkActionsDrawerProps) => {
	const guard = createFreshInputGuard(() => props.open);

	const handleOpenChange = (next: boolean) => {
		if (!next && !guard.allowsClose()) return;

		props.onOpenChange(next);
	};

	const run = (handler?: () => void) => {
		return () => {
			props.onOpenChange(false);
			handler?.();
		};
	};

	return (
		<Drawer
			open={props.open}
			onOpenChange={handleOpenChange}
			initialFocus="content"
		>
			<DrawerContent
				title="Link options"
				description={
					<span
						data-link-actions-url=""
						class="-mb-2 block break-all select-text"
					>
						{props.url}
					</span>
				}
			>
				<div data-link-actions="">
					<ListGroup>
						<Show when={props.onOpen}>
							<ActionRow
								icon={<LinkIcon />}
								label="Open link"
								onClick={run(props.onOpen)}
							/>
						</Show>
						<Show when={props.onCopy}>
							<ActionRow
								icon={<CopyIcon />}
								label="Copy link"
								onClick={run(props.onCopy)}
							/>
						</Show>
					</ListGroup>
				</div>
			</DrawerContent>
		</Drawer>
	);
};
