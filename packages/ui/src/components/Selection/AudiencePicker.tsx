import { createMemo, createSignal, For, Show } from "solid-js";
import { cx } from "../../utils/cx";
import { foldText } from "../../utils/fold-text";
import { SectionLabel } from "../List/List";
import { VirtualRows } from "../List/VirtualRows";
import type { MemberIdentityData } from "../Members/MemberIdentity";
import type { RoleIdentity } from "../Roles/RoleBadge";
import { createMemberSearch } from "../Roles/RoleMembers";
import { SearchField } from "../TextField/TextField";
import { MemberSelectRow, RoleSelectRow } from "./SelectionRows";

const MEMBER_ROW_HEIGHT = 56;

export type AudienceRole = RoleIdentity & { id: string };

export type AudiencePickerProps = {
	roles: readonly AudienceRole[];
	members: readonly MemberIdentityData[];
	selectedRoles: readonly string[];
	selectedMembers: readonly string[];
	onRolesChange: (ids: string[]) => void;
	onMembersChange: (ids: string[]) => void;
	canSelectRole?: (id: string) => boolean;
	canSelectMember?: (id: string) => boolean;
	searchLabel?: string;
	class?: string;
};

const toggled = (list: readonly string[], id: string, on: boolean) => {
	const rest = list.filter((entry) => entry !== id);

	return on ? [...rest, id] : rest;
};

export const AudiencePicker = (props: AudiencePickerProps) => {
	const [query, setQuery] = createSignal("");

	const needle = () => {
		return foldText(query().trim());
	};

	const visibleRoles = createMemo(() =>
		props.roles.filter((role) => foldText(role.name).includes(needle())),
	);

	const [pinnedSnapshot, setPinnedSnapshot] =
		createSignal<ReadonlySet<string>>();

	const pinned = () => {
		return pinnedSnapshot() ?? new Set(props.selectedMembers);
	};

	const search = createMemberSearch(() => props.members);
	const selectedMembers = createMemo(() => new Set(props.selectedMembers));
	const selectedRoles = createMemo(() => new Set(props.selectedRoles));

	const toggleMember = (id: string, on: boolean) => {
		if (!pinnedSnapshot()) setPinnedSnapshot(new Set(props.selectedMembers));

		props.onMembersChange(toggled(props.selectedMembers, id, on));
	};

	const visibleMembers = createMemo(() => {
		const matches = search(query());
		const first = pinned();

		return [
			...matches.filter((member) => first.has(member.id)),
			...matches.filter((member) => !first.has(member.id)),
		];
	});

	const label = () => {
		return props.searchLabel ?? "Search members and roles";
	};

	return (
		<div data-audience-picker="" class={cx("flex flex-col gap-6", props.class)}>
			<SearchField
				aria-label={label()}
				placeholder={`${label()}...`}
				value={query()}
				onChange={setQuery}
			/>
			<Show when={visibleRoles().length > 0}>
				<section data-section="roles" class="flex flex-col gap-2">
					<SectionLabel label="Roles" />
					<div class="flex flex-col">
						<For each={visibleRoles()}>
							{(role) => (
								<RoleSelectRow
									role={role}
									disabled={props.canSelectRole?.(role.id) === false}
									checked={selectedRoles().has(role.id)}
									onChange={(on) =>
										props.onRolesChange(
											toggled(props.selectedRoles, role.id, on),
										)
									}
								/>
							)}
						</For>
					</div>
				</section>
			</Show>
			<Show when={visibleMembers().length > 0}>
				<section data-section="members" class="flex flex-col gap-2">
					<SectionLabel label="Members" />
					<VirtualRows
						data={visibleMembers()}
						itemSize={MEMBER_ROW_HEIGHT}
						keyOf={(member) => member.id}
						class="flex flex-col"
					>
						{(member) => (
							<MemberSelectRow
								member={member}
								disabled={props.canSelectMember?.(member.id) === false}
								checked={selectedMembers().has(member.id)}
								onChange={(on) => toggleMember(member.id, on)}
							/>
						)}
					</VirtualRows>
				</section>
			</Show>
			<Show when={visibleRoles().length === 0 && visibleMembers().length === 0}>
				<p class="m-0 py-6 text-center text-sm text-muted-foreground">
					{query().trim()
						? `No roles or members match "${query().trim()}".`
						: "There are no roles or members to pick from."}
				</p>
			</Show>
		</div>
	);
};
