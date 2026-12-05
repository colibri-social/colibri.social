import { adminCategoryPermissions } from "./category-permissions.contract";

export default adminCategoryPermissions.view({
	render: ({ slots: s }) => (
		<div class="flex min-h-0 flex-1 flex-col bg-popover">
			<s.Header />
			<div
				data-scroll-y=""
				class="min-h-0 flex-1 overflow-y-auto overscroll-contain"
			>
				<div class="flex min-h-full flex-col gap-6 pt-4 px-safe-offset-4 pb-safe-offset-6">
					<s.Body />
					<s.Bar />
				</div>
			</div>
		</div>
	),
});
