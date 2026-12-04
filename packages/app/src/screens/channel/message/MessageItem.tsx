import { MessageSelectFrame } from "@colibri-social/ui";
import { Show } from "solid-js";
import { mediaSession } from "../composer/media/session";
import { renderDesktopRow } from "./message-item-menus";
import { renderMessageOverlays } from "./message-item-overlays";
import { createMessageItemParts } from "./message-item-parts";
import { renderMobileRow, renderRow } from "./message-item-row";
import type { MessageItemProps } from "./message-item-state";

export { DELETE_CONFIRM_COPY } from "./message-item-helpers";
export type { MessageItemProps } from "./message-item-state";

export const MessageItem = (props: MessageItemProps) => {
	const item = createMessageItemParts(props);
	const session = mediaSession();
	const { message, selection, selecting, selectable, desktop } = item.state;

	return (
		<>
			<div ref={item.targets.attachRow}>
				<MessageSelectFrame
					selecting={selecting()}
					selected={selection()?.isSelected(message().rkey) ?? false}
					disabled={!selectable()}
					onToggle={(event) => {
						const rkey = message().rkey;

						if (!rkey || !selectable()) return;

						if (event.shiftKey) selection()?.selectRange(rkey);
						else selection()?.toggle(rkey);
					}}
				>
					<Show when={desktop()} fallback={renderMobileRow(item)}>
						{renderDesktopRow(item, () => renderRow(item))}
					</Show>
				</MessageSelectFrame>
			</div>
			{renderMessageOverlays(item, session)}
		</>
	);
};
