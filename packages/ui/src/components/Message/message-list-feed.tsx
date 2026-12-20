import { type Accessor, type JSX, Show } from "solid-js";
import type {
	CustomContainerComponentProps,
	CustomItemComponentProps,
} from "virtua/solid";
import type { GroupableMessage } from "../../utils/message-groups";
import type { TimeInput } from "../../utils/time";
import { NewMessagesDivider } from "../Thread/Thread";
import { DayDivider } from "./DayDivider";
import { MigrationDivider } from "./MigrationDivider";
import {
	MessageListItemContext,
	type MessageListItemState,
} from "./message-list-context";
import type { MessageListEntry } from "./message-list-model";

export type FeedRow<T extends GroupableMessage> = {
	key: string;
	entry: Accessor<MessageListEntry<T>>;
	write: (entry: MessageListEntry<T>) => void;
};

export type FeedPartsOptions<T extends GroupableMessage> = {
	label: () => string;
	busy: () => boolean;
	setFeed: (element: HTMLDivElement) => void;
	onKeyDown: (event: KeyboardEvent) => void;
	onFocusIn: (event: FocusEvent) => void;
	onFocusOut: (event: FocusEvent) => void;
	onTouch: (event: Event) => void;
	setSize: () => number;
	active: (key: string) => boolean;
	jumped: (key: string) => boolean;
	now: () => TimeInput | undefined;
	locale: () => string | undefined;
	unreadLabel: () => string | undefined;
	seamLabel: () => string | undefined;
	children: (entry: Accessor<MessageListEntry<T>>) => JSX.Element;
};

export const createFeedParts = <T extends GroupableMessage>(
	options: FeedPartsOptions<T>,
) => {
	const FeedContainer = (container: CustomContainerComponentProps) => {
		const style = () => {
			const { "pointer-events": _, ...rest } = container.style;

			return rest;
		};

		return (
			<div
				ref={(element: HTMLDivElement) => {
					options.setFeed(element);

					if (typeof container.ref === "function") container.ref(element);
				}}
				style={style()}
				role="feed"
				tabIndex={-1}
				aria-label={options.label()}
				aria-busy={options.busy() || undefined}
				data-message-feed=""
				onKeyDown={options.onKeyDown}
				onFocusIn={options.onFocusIn}
				onFocusOut={options.onFocusOut}
				onPointerDown={options.onTouch}
				onContextMenu={options.onTouch}
			>
				{container.children}
			</div>
		);
	};

	const FeedItem = (item: CustomItemComponentProps) => {
		const style = () => {
			const { visibility: _, ...rest } = item.style;

			return rest;
		};

		return (
			<div
				ref={item.ref}
				style={style()}
				data-message-list-item=""
				data-index={item.index}
			>
				{item.children}
			</div>
		);
	};

	const renderRow = (row: FeedRow<T>) => {
		const state: MessageListItemState = {
			key: row.key,
			position: () => row.entry().position,
			setSize: options.setSize,
			active: () => options.active(row.key),
			jumped: () => options.jumped(row.key),
		};

		const seamLabel = () => {
			return row.entry().seamEnd ? options.seamLabel() : undefined;
		};

		return (
			<MessageListItemContext.Provider value={state}>
				<Show when={row.entry().newDay}>
					<DayDivider
						date={row.entry().message.timestamp}
						now={options.now()}
						locale={options.locale()}
						class="mt-(--chat-group-gap)"
					/>
				</Show>
				<Show when={row.entry().unreadStart}>
					<NewMessagesDivider
						label={options.unreadLabel()}
						class="mt-(--chat-group-gap) pr-(--chat-divider-end-padding) pl-(--chat-row-padding)"
					/>
				</Show>
				{options.children(row.entry)}
				<Show when={seamLabel()}>
					{(label) => (
						<MigrationDivider label={label()} class="mt-(--chat-group-gap)" />
					)}
				</Show>
			</MessageListItemContext.Provider>
		);
	};

	return { FeedContainer, FeedItem, renderRow };
};
