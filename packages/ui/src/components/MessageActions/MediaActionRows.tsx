import { CopyAddIcon } from "@solar-icons/solid/bold/copy-add";
import { GalleryDownloadIcon } from "@solar-icons/solid/bold/gallery-download";
import { Show } from "solid-js";
import {
	downloadMediaLabel,
	hasImageActions,
	type MessageMenuImage,
} from "../ContextMenu/MessageMenu";
import { ListGroup } from "../List/List";
import { ActionRow } from "./ActionRow";

export type MediaActionRowsProps = {
	image?: MessageMenuImage;
	run: (handler?: () => void) => () => void;
};

export const MediaActionRows = (props: MediaActionRowsProps) => {
	return (
		<Show when={hasImageActions(props.image)}>
			<ListGroup>
				<Show when={props.image?.onCopy}>
					{(onCopy) => (
						<ActionRow
							icon={<CopyAddIcon />}
							label="Copy image"
							onClick={props.run(onCopy())}
						/>
					)}
				</Show>
				<Show when={props.image?.onDownload}>
					{(onDownload) => (
						<ActionRow
							icon={<GalleryDownloadIcon />}
							label={downloadMediaLabel(props.image?.kind)}
							onClick={props.run(onDownload())}
						/>
					)}
				</Show>
			</ListGroup>
		</Show>
	);
};
