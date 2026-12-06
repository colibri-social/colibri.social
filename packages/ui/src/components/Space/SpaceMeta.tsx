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

export type HandleChipRole = "owner" | "host";

const HANDLE_CHIP_COPY = {
	owner: { label: "Owner", byline: "By" },
	host: { label: "Host", byline: "Hosted by" },
} satisfies Record<HandleChipRole, { label: string; byline: string }>;

export const HandleChip = (props: {
	handle: string;
	role?: HandleChipRole;
	short?: boolean;
	class?: string;
	onClick?: (event: MouseEvent) => void;
}) => {
	const handle = () => {
		return props.handle.replace(/^@/, "");
	};

	const copy = () => {
		return HANDLE_CHIP_COPY[props.role ?? "owner"];
	};

	const chip = (interactive: boolean) => {
		return (
			<Chip
				icon={<MentionCircleIcon />}
				data-handle-chip=""
				data-role={props.role ?? "owner"}
				tooltip={props.short ? `${copy().label} @${handle()}` : undefined}
				class={cx(
					interactive &&
						"cursor-pointer transition-colors group-hover/handle-chip:bg-accent",
					!interactive && props.class,
				)}
			>
				{props.short ? (
					<>
						<span class="sr-only">{copy().label} </span>
						{handle()}
					</>
				) : (
					`${copy().byline} ${handle()}`
				)}
			</Chip>
		);
	};

	return (
		<Show when={props.onClick} fallback={chip(false)}>
			{(onClick) => (
				<button
					type="button"
					data-handle-chip-button=""
					class={cx(
						"group/handle-chip inline-flex max-w-full min-w-0 shrink-0 cursor-pointer rounded-control-xs border-0 bg-transparent p-0 outline-none focus-ring",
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
