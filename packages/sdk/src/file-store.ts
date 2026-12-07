import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { KeyValueStore } from "./store.js";

const readValues = (file: string): Map<string, string> => {
	try {
		const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;

		if (typeof parsed !== "object" || parsed === null) return new Map();

		return new Map(
			Object.entries(parsed).filter(
				(entry): entry is [string, string] => typeof entry[1] === "string",
			),
		);
	} catch {
		return new Map();
	}
};

export class FileStore implements KeyValueStore {
	private file: string;
	private values: Map<string, string>;

	constructor(file: string) {
		this.file = file;
		this.values = readValues(file);
	}

	get = (key: string): string | undefined => {
		return this.values.get(key);
	};

	set = (key: string, value: string) => {
		if (this.values.get(key) === value) return;

		this.values.set(key, value);
		this.write();
	};

	delete = (key: string) => {
		if (!this.values.delete(key)) return;

		this.write();
	};

	private write = () => {
		const temporary = `${this.file}.${process.pid}.tmp`;

		mkdirSync(dirname(this.file), { recursive: true });

		writeFileSync(
			temporary,
			JSON.stringify(Object.fromEntries(this.values), null, "\t"),
			{ mode: 0o600 },
		);

		renameSync(temporary, this.file);
	};
}
