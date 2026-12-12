import { UserMinusIcon } from "@solar-icons/solid/bold/user-minus";
import { UserPlusIcon } from "@solar-icons/solid/bold/user-plus";
import {
	type Accessor,
	createMemo,
	createSignal,
	type JSX,
	Show,
} from "solid-js";
import { cx } from "../../utils/cx";
import { foldText } from "../../utils/fold-text";
import { Button } from "../Button/Button";
import { Drawer, DrawerContent } from "../Drawer/Drawer";
import { IconButton } from "../IconButton/IconButton";
import { SectionLabel } from "../List/List";
import { VirtualRows } from "../List/VirtualRows";
import {
	MemberIdentity,
	type MemberIdentityData,
} from "../Members/MemberIdentity";
import { Modal, ModalContent } from "../Modal/Modal";
import { MemberSelectRow } from "../Selection/SelectionRows";
import { SearchField } from "../TextField/TextField";

const MEMBER_ROW_HEIGHT = 56;

const memberNeedle = (query: string) => {
	return foldText(query.trim().replace(/^@/, ""));
};

export const matchesMember = (member: MemberIdentityData, query: string) => {
	const needle = memberNeedle(query);

	if (!needle) return true;

	return (
		foldText(member.name).includes(needle) ||
		foldText(member.handle ?? "").includes(needle)
	);
};

export const createMemberSearch = (
	members: Accessor<readonly MemberIdentityData[]>,
) => {
	const index = createMemo(() =>
		members().map((member) => ({
			member,
			name: foldText(member.name),
			handle: foldText(member.handle ?? ""),
		})),
	);

	return (query: string): readonly MemberIdentityData[] => {
		const needle = memberNeedle(query);

		if (!needle) return members();

		return index()
			.filter(
				(entry) => entry.name.includes(needle) || entry.handle.includes(needle),
			)
			.map((entry) => entry.member);
	};
};

const memberKey = (member: MemberIdentityData) => {
	return member.id;
};

export type MemberPickerProps = {
	candidates: readonly MemberIdentityData[];
	selected: readonly string[];
	onChange: (ids: string[]) => void;
	searchLabel?: string;
	emptyLabel?: string;
	class?: string;
};

export const MemberPicker = (props: MemberPickerProps) => {
	const [query, setQuery] = createSignal("");
	const search = createMemberSearch(() => props.candidates);
	const visible = createMemo(() => search(query()));
	const selected = createMemo(() => new Set(props.selected));

	const toggle = (id: string, on: boolean) => {
		const rest = props.selected.filter((entry) => entry !== id);

		props.onChange(on ? [...rest, id] : rest);
	};

	return (
		<div class={cx("flex flex-col gap-4", props.class)}>
			<SearchField
				aria-label={props.searchLabel ?? "Search members"}
				placeholder={props.searchLabel ?? "Search members..."}
				value={query()}
				onChange={setQuery}
			/>
			<Show
				when={visible().length > 0}
				fallback={
					<p class="m-0 py-6 text-center text-sm text-muted-foreground">
						{query().trim()
							? `No members match "${query().trim()}".`
							: (props.emptyLabel ?? "Everyone already has this role.")}
					</p>
				}
			>
				<div data-member-picker="">
					<VirtualRows
						data={visible()}
						itemSize={MEMBER_ROW_HEIGHT}
						keyOf={memberKey}
					>
						{(member) => (
							<MemberSelectRow
								member={member}
								checked={selected().has(member.id)}
								onChange={(on) => toggle(member.id, on)}
							/>
						)}
					</VirtualRows>
				</div>
			</Show>
		</div>
	);
};

export type RoleMembersProps = {
	roleName: string;
	members: readonly MemberIdentityData[];
	candidates: readonly MemberIdentityData[];
	onRemove?: (member: MemberIdentityData) => void | Promise<void>;
	onAdd?: (ids: string[]) => void | Promise<void>;
	platform?: "desktop" | "mobile";
	canManage?: boolean;
	canRemove?: (member: MemberIdentityData) => boolean;
	class?: string;
};

export const RoleMembers = (props: RoleMembersProps) => {
	const [open, setOpen] = createSignal(false);
	const [picked, setPicked] = createSignal<string[]>([]);
	const [adding, setAdding] = createSignal(false);
	const [removing, setRemoving] = createSignal<string[]>([]);

	const canManage = () => {
		return props.canManage ?? true;
	};

	const memberIds = createMemo(
		() => new Set(props.members.map((member) => member.id)),
	);

	const available = createMemo(() =>
		props.candidates.filter((member) => !memberIds().has(member.id)),
	);

	const pending = createMemo(() =>
		picked().filter((id) => !memberIds().has(id)),
	);

	const openPicker = () => {
		setPicked([]);
		setOpen(true);
	};

	const add = async () => {
		const ids = pending();

		if (ids.length === 0) return;

		setAdding(true);

		const added = await Promise.resolve(props.onAdd?.(ids)).then(
			() => true,
			() => false,
		);

		setAdding(false);

		if (added) setOpen(false);
	};

	const remove = async (member: MemberIdentityData) => {
		setRemoving((current) => [...current, member.id]);

		try {
			await props.onRemove?.(member);
		} finally {
			setRemoving((current) => current.filter((id) => id !== member.id));
		}
	};

	const addLabel = () => {
		return pending().length > 1
			? `Add ${pending().length} members`
			: pending().length === 1
				? "Add 1 member"
				: "Add members";
	};

	const picker = (): JSX.Element => {
		return (
			<MemberPicker
				candidates={available()}
				selected={pending()}
				onChange={setPicked}
			/>
		);
	};

	const footer = () => {
		return (
			<>
				<Button variant="secondary" onClick={() => setOpen(false)}>
					Cancel
				</Button>
				<Button
					onClick={add}
					loading={adding()}
					disabled={pending().length === 0}
				>
					{addLabel()}
				</Button>
			</>
		);
	};

	return (
		<section
			data-role-members=""
			class={cx("flex w-full flex-col gap-2", props.class)}
		>
			<SectionLabel
				label="Members"
				count={props.members.length}
				action={
					canManage() && props.onAdd
						? {
								label: "Add members",
								icon: <UserPlusIcon />,
								onClick: openPicker,
							}
						: undefined
				}
			/>
			<Show
				when={props.members.length > 0}
				fallback={
					<p class="m-0 rounded-control bg-secondary px-3 py-6 text-center text-sm text-muted-foreground">
						No one has the {props.roleName} role yet.
					</p>
				}
			>
				<VirtualRows
					data={props.members}
					itemSize={MEMBER_ROW_HEIGHT}
					keyOf={memberKey}
					class="overflow-hidden rounded-control bg-secondary"
				>
					{(member, index) => (
						<div
							data-role-member={member.id}
							class={cx(
								"flex h-14 items-center gap-2 py-2 pr-2 pl-2",
								index() < props.members.length - 1 && "border-b border-border",
							)}
						>
							<MemberIdentity member={member} class="flex-1" />
							<Show when={canManage() && props.onRemove}>
								<IconButton
									variant="ghost"
									size="md"
									label={`Remove ${member.name} from ${props.roleName}`}
									icon={<UserMinusIcon />}
									loading={removing().includes(member.id)}
									disabled={props.canRemove?.(member) === false}
									onClick={() => remove(member)}
									class="text-muted-foreground hover:text-destructive"
								/>
							</Show>
						</div>
					)}
				</VirtualRows>
			</Show>
			<Show
				when={props.platform === "mobile"}
				fallback={
					<Modal open={open()} onOpenChange={setOpen}>
						<ModalContent
							title={`Add members to ${props.roleName}`}
							class="md:w-[440px]"
							footer={footer()}
						>
							<div class="-mx-2 max-h-[min(420px,60dvh)] overflow-x-hidden overflow-y-auto px-2 ring-room-y">
								{picker()}
							</div>
						</ModalContent>
					</Modal>
				}
			>
				<Drawer open={open()} onOpenChange={setOpen} initialFocus="content">
					<DrawerContent
						title={`Add members to ${props.roleName}`}
						footer={<div class="flex gap-2 [&>*]:flex-1">{footer()}</div>}
					>
						{picker()}
					</DrawerContent>
				</Drawer>
			</Show>
		</section>
	);
};
