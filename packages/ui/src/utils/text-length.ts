const encoder = new TextEncoder();

export const utf8Length = (text: string) => {
	return encoder.encode(text).length;
};
