import { Button } from "../Button/Button";
import { Modal, ModalContent } from "../Modal/Modal";

export type SlowDownDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
};

export const SlowDownDialog = (props: SlowDownDialogProps) => {
	let okButton: HTMLButtonElement | undefined;

	return (
		<Modal open={props.open} onOpenChange={props.onOpenChange}>
			<ModalContent
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					okButton?.focus();
				}}
				title="Slow down!"
				description="You're sending messages too fast. Wait a moment, then send again."
				footer={
					<Button
						ref={okButton}
						variant="primary"
						onClick={() => props.onOpenChange(false)}
					>
						OK
					</Button>
				}
			/>
		</Modal>
	);
};
