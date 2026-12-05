import { Show } from "solid-js";
import { bridgeNew } from "./bridge-new.contract";

export default bridgeNew.view({
	render: ({ slots: s, model: m }) => (
		<div
			data-admin-bridge-new=""
			class="flex min-h-0 flex-1 flex-col bg-popover"
		>
			<s.Header />
			<div
				data-scroll-y=""
				class="min-h-0 flex-1 overflow-y-auto overscroll-contain"
			>
				<Show
					when={!m.unavailable()}
					fallback={
						<div class="flex min-h-full flex-col">
							<s.Unavailable />
						</div>
					}
				>
					<div class="flex min-h-full flex-col gap-4 pt-4 px-safe-offset-4 pb-safe-offset-6">
						<s.Featured />
					</div>
				</Show>
			</div>
		</div>
	),
});
