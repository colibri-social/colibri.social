import { AnimatedImage, Button, SortableList, toast } from "@colibri-social/ui";
import { GripVerticalIcon } from "@solar-icons/solid/bold/grip-vertical";
import { createSignal, Show } from "solid-js";

export type OrderablePack = {
	id: string;
	name: string;
	detail?: string;
	preview?: string;
};

const PACK_ORDER_COPY = {
	hint: "Drag packs to change their order here and in the emoji picker.",
	list: "Emoji packs in order",
	saveFailed: "Couldn't save the new order. Try again.",
} as const;

const listBox =
	"flex flex-col overflow-hidden rounded-control bg-secondary has-data-dragging:overflow-visible";

const PackOrderList = (props: {
	label: string;
	packs: readonly OrderablePack[];
	disabled: boolean;
	onReorder: (ids: string[]) => void;
}) => {
	const byId = () => {
		return new Map(props.packs.map((pack) => [pack.id, pack]));
	};

	return (
		<Show when={props.packs.length > 1}>
			<div class="flex flex-col gap-2">
				<div class={listBox}>
					<SortableList
						items={props.packs}
						getId={(pack) => pack.id}
						itemLabel={(pack) => byId().get(pack.id)?.name ?? ""}
						onReorder={props.onReorder}
						disabled={props.disabled}
						aria-label={props.label}
						class="divide-y divide-border"
						itemClass="bg-secondary data-dragging:scale-[1.03] data-dragging:rounded-control data-dragging:bg-secondary-highlight data-dragging:shadow-overlay"
					>
						{(pack, controls) => (
							<div
								data-pack-order-row={pack.id}
								class={
									controls.grabbed()
										? "flex h-10 mobile:h-11 w-full items-center gap-2 bg-secondary-highlight pr-1 pl-3"
										: "flex h-10 mobile:h-11 w-full items-center gap-2 pr-1 pl-3"
								}
							>
								<Show
									when={pack.preview}
									fallback={
										<span
											aria-hidden="true"
											class="size-6 shrink-0 rounded-full bg-accent"
										/>
									}
								>
									{(preview) => (
										<AnimatedImage
											src={preview()}
											alt=""
											width={24}
											height={24}
											class="size-6 shrink-0 object-contain"
										/>
									)}
								</Show>
								<span class="min-w-0 flex-1 truncate text-sm font-semibold">
									{pack.name}
								</span>
								<Show when={pack.detail}>
									{(detail) => (
										<span class="max-w-[40%] truncate text-xs text-muted-foreground">
											{detail()}
										</span>
									)}
								</Show>
								<button
									{...controls.handleProps}
									type="button"
									aria-label={`Move ${pack.name}`}
									class="flex size-8 shrink-0 cursor-grab items-center justify-center rounded-control-sm text-muted-foreground hover:text-foreground focus-ring-inset aria-pressed:bg-primary/15 aria-pressed:text-primary-highlight [&>svg]:size-5"
								>
									<GripVerticalIcon />
								</button>
							</div>
						)}
					</SortableList>
				</div>
			</div>
		</Show>
	);
};

export const EmojiPackOrder = (props: {
	packs: readonly OrderablePack[];
	onSave: (ids: string[]) => Promise<boolean>;
	onDone: () => void;
}) => {
	const [ids, setIds] = createSignal(props.packs.map((pack) => pack.id));
	const [saving, setSaving] = createSignal(false);

	const arranged = () => {
		const byId = new Map(props.packs.map((pack) => [pack.id, pack]));

		return ids().flatMap((id) => {
			const pack = byId.get(id);

			return pack ? [pack] : [];
		});
	};

	const changed = () => {
		return ids().some((id, index) => id !== props.packs[index]?.id);
	};

	const save = async () => {
		setSaving(true);

		const saved = await props.onSave(ids());

		setSaving(false);

		if (!saved) {
			toast.error(PACK_ORDER_COPY.saveFailed);

			return;
		}

		props.onDone();
	};

	return (
		<div class="flex flex-col gap-6">
			<p class="m-0 text-sm text-muted-foreground">{PACK_ORDER_COPY.hint}</p>
			<PackOrderList
				label={PACK_ORDER_COPY.list}
				packs={arranged()}
				disabled={saving()}
				onReorder={setIds}
			/>
			<div class="flex justify-end gap-2">
				<Button variant="secondary" onClick={props.onDone} disabled={saving()}>
					Cancel
				</Button>
				<Button
					onClick={() => void save()}
					loading={saving()}
					disabled={!changed()}
				>
					Save order
				</Button>
			</div>
		</div>
	);
};
