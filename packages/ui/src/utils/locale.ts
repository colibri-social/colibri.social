import { createSignal } from "solid-js";

const [locale, setLocale] = createSignal<string | undefined>(undefined);

export const systemLocale = () => {
	return locale();
};

export const setSystemLocale = (tag: string | undefined) => {
	setLocale(tag);
};
