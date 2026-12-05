import { isTimestampStyle, type TimestampStyle } from "@colibri-social/lib";
import {
	type Accessor,
	createMemo,
	createSignal,
	type ParentProps,
	Show,
} from "solid-js";
import { useNow } from "../../utils/now";
import { formatTimestamp } from "../../utils/rich-text/format-timestamp";
import { MentionChip, timeChipClass } from "../Badge/Badge";
import type { RichTextResolvers } from "./context";

export type SpoilerReveal = {
	revealed: Accessor<boolean>;
	reveal: () => void;
};

export const Spoiler = (props: ParentProps<{ state?: SpoilerReveal }>) => {
	const [localRevealed, setLocalRevealed] = createSignal(false);

	const revealed = () => {
		return props.state ? props.state.revealed() : localRevealed();
	};

	const reveal = () => {
		if (props.state) return props.state.reveal();

		setLocalRevealed(true);
	};

	return (
		<Show
			when={revealed()}
			fallback={
				// biome-ignore lint/a11y/useSemanticElements: spoilers can wrap links, which a button element may not contain
				<span
					data-facet-type="spoiler"
					data-revealed="false"
					role="button"
					tabIndex={0}
					aria-label="Spoiler, press to reveal"
					class="cursor-pointer rounded-[2px] bg-muted text-transparent outline-none select-none [box-decoration-break:clone] [-webkit-box-decoration-break:clone] hover:bg-secondary-highlight focus-ring [&_*]:bg-transparent! [&_*]:text-transparent! [&_*]:decoration-transparent!"
					onClick={(event) => {
						event.preventDefault();
						event.stopPropagation();
						reveal();
					}}
					onKeyDown={(event) => {
						if (event.key !== "Enter" && event.key !== " ") return;

						event.preventDefault();
						reveal();
					}}
				>
					<span inert aria-hidden="true">
						{props.children}
					</span>
				</span>
			}
		>
			<span
				data-facet-type="spoiler"
				data-revealed="true"
				class="rounded-[2px] bg-[color-mix(in_srgb,var(--muted-foreground)_15%,transparent)] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]"
			>
				{props.children}
			</span>
		</Show>
	);
};

export const PreviewSpoiler = (props: { text: string }) => {
	return (
		<span
			data-preview-spoiler=""
			role="img"
			aria-label="Spoiler"
			class="rounded-[2px] bg-muted text-transparent select-none [box-decoration-break:clone] [-webkit-box-decoration-break:clone]"
		>
			<span aria-hidden="true">{props.text}</span>
		</span>
	);
};

const LiveTimestamp = (props: { datetime: string; style: TimestampStyle }) => {
	const now = useNow();

	const label = createMemo(() =>
		formatTimestamp(props.datetime, props.style, new Date(now())),
	);

	return <>{label()}</>;
};

export const Timestamp = (props: {
	datetime: string;
	style?: unknown;
	fallback: string;
}) => {
	const valid = () => {
		return !Number.isNaN(new Date(props.datetime).getTime());
	};

	const style = (): TimestampStyle => {
		return isTimestampStyle(props.style) ? props.style : "relative";
	};

	return (
		<Show when={valid()} fallback={props.fallback}>
			<time
				data-facet-type="time"
				dateTime={props.datetime}
				title={formatTimestamp(props.datetime, "datetime-long")}
				class={timeChipClass}
			>
				<Show
					when={style() === "relative"}
					fallback={formatTimestamp(props.datetime, style())}
				>
					<LiveTimestamp datetime={props.datetime} style={style()} />
				</Show>
			</time>
		</Show>
	);
};

export const MentionFacet = (props: {
	did: string;
	text: string;
	ctx: RichTextResolvers;
}) => {
	const member = createMemo(() => props.ctx.member?.(props.did), undefined, {
		equals: (a, b) => a?.did === b?.did && a?.name === b?.name,
	});

	return (
		<Show
			when={member()}
			keyed
			fallback={
				<Show
					when={!props.ctx.plainUnresolvedMentions}
					fallback={
						<span data-facet-type="mention" data-did={props.did}>
							{props.text}
						</span>
					}
				>
					<MentionChip
						kind="unknown"
						data-facet-type="mention"
						data-chip=""
						data-did={props.did}
					>
						{props.text}
					</MentionChip>
				</Show>
			}
		>
			{(resolved) => {
				const chip = (
					<MentionChip
						kind="user"
						data-facet-type="mention"
						data-chip=""
						data-did={props.did}
					>
						{props.text}
					</MentionChip>
				);

				return props.ctx.wrapMention
					? props.ctx.wrapMention(resolved, chip)
					: chip;
			}}
		</Show>
	);
};

export const RoleFacet = (props: {
	rkey: string;
	text: string;
	ctx: RichTextResolvers;
}) => {
	const role = createMemo(() => props.ctx.role?.(props.rkey), undefined, {
		equals: (a, b) =>
			a?.rkey === b?.rkey && a?.name === b?.name && a?.color === b?.color,
	});

	return (
		<Show
			when={role()}
			keyed
			fallback={
				<MentionChip
					kind="role"
					data-facet-type="role"
					data-chip=""
					data-role={props.rkey}
				>
					@Unknown role
				</MentionChip>
			}
		>
			{(resolved) => {
				const chip = (
					<MentionChip
						kind="role"
						roleColor={resolved.color ?? "currentColor"}
						data-facet-type="role"
						data-chip=""
						data-role={props.rkey}
					>
						{props.text}
					</MentionChip>
				);

				return props.ctx.wrapRole ? props.ctx.wrapRole(resolved, chip) : chip;
			}}
		</Show>
	);
};

export const BridgedMentionFacet = (props: {
	platform: string;
	registration?: string;
	remoteId?: string;
	text: string;
	ctx: RichTextResolvers;
}) => {
	const resolves = () => {
		return !!props.ctx.bridgedMember && props.remoteId !== undefined;
	};

	const name = createMemo(() =>
		resolves()
			? props.ctx.bridgedMember?.({
					registration: props.registration,
					platform: props.platform,
					remoteId: props.remoteId,
				})?.name
			: props.text,
	);

	const label = () => {
		const value = name();

		if (!value || !resolves()) return value;

		return value.startsWith("@") ? value : `@${value}`;
	};

	return (
		<Show
			when={label()}
			fallback={
				<span data-facet-type="bridgedMention" data-remote-id={props.remoteId}>
					{props.text}
				</span>
			}
		>
			{(text) => (
				<MentionChip
					kind="bridged"
					platform={
						props.ctx.bridgePlatformName?.(props.platform) ?? props.platform
					}
					data-facet-type="bridgedMention"
					data-chip=""
					data-remote-id={props.remoteId}
				>
					{text()}
				</MentionChip>
			)}
		</Show>
	);
};
