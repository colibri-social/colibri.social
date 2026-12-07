type Listener = (event: {
	data?: unknown;
	code?: number;
	reason?: string;
}) => void;

export class FakeSocket {
	readyState = 0;
	sent: unknown[] = [];
	listeners = new Map<string, Listener[]>();

	constructor(
		readonly url: string,
		readonly protocols: string[],
	) {}

	addEventListener(type: string, listener: Listener) {
		this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
	}

	send(data: string) {
		this.sent.push(JSON.parse(data));
	}

	close() {
		if (this.readyState === 3) return;

		this.readyState = 3;
		this.emit("close", { code: 1000, reason: "" });
	}

	emit(
		type: string,
		event: { data?: unknown; code?: number; reason?: string } = {},
	) {
		for (const listener of this.listeners.get(type) ?? []) listener(event);
	}

	open() {
		this.readyState = 1;
		this.emit("open");
	}

	drop(code = 1006, reason = "") {
		this.readyState = 3;
		this.emit("close", { code, reason });
	}

	receive(frame: unknown) {
		this.emit("message", { data: JSON.stringify(frame) });
	}

	frames(name: string) {
		return this.sent.filter(
			(frame) =>
				(frame as { $type: string }).$type ===
				`social.colibri.beta.sync.defs#${name}`,
		);
	}
}
