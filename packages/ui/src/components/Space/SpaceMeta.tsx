import { MentionCircleIcon } from "@solar-icons/solid/bold/mention-circle";
import { UsersGroupRoundedIcon } from "@solar-icons/solid/bold/users-group-rounded";
import { Show } from "solid-js";
import { cx } from "../../utils/cx";
import { Chip } from "../Badge/Badge";

const memberFormat = new Intl.NumberFormat("en");

export const formatMemberCount = (count: number) => {
	return `${memberFormat.format(count)} ${count === 1 ? "member" : "members"}`;
};

export const MemberCountChip = (props: {
	count: number;
	label?: string;
	id?: string;
}) => {
	return (
		<Chip id={props.id} icon={<UsersGroupRoundedIcon />}>
			{props.label ?? formatMemberCount(props.count)}
		</Chip>
	);
};

export const OwnerChip = (props: {
	handle: string;
	short?: boolean;
	class?: string;
	onClick?: (event: MouseEvent) => void;
}) => {
	const handle = () => {
		return `@${props.handle.replace(/^@/, "")}`;
	};

	const chip = (interactive: boolean) => {
		return (
			<Chip
				icon={<MentionCircleIcon />}
				data-owner-chip=""
				tooltip={props.short ? `Owner ${handle()}` : undefined}
				class={cx(
					interactive &&
						"cursor-pointer transition-colors group-hover/owner-chip:bg-accent",
					!interactive && props.class,
				)}
			>
				{props.short ? (
					<>
						<span class="sr-only">Owner </span>
						{handle()}
					</>
				) : (
					`By ${handle()}`
				)}
			</Chip>
		);
	};

	return (
		<Show when={props.onClick} fallback={chip(false)}>
			{(onClick) => (
				<button
					type="button"
					data-owner-chip-button=""
					class={cx(
						"group/owner-chip inline-flex max-w-full min-w-0 shrink-0 cursor-pointer rounded-control-xs border-0 bg-transparent p-0 outline-none focus-ring",
						props.class,
					)}
					onClick={(event) => {
						event.stopPropagation();
						onClick()(event);
					}}
				>
					{chip(true)}
				</button>
			)}
		</Show>
	);
};
