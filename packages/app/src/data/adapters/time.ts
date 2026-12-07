const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const calendarMonthsBetween = (from: Date, to: Date) => {
	const months =
		(to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
		(to.getUTCMonth() - from.getUTCMonth());

	const anchor = new Date(from.getTime());

	anchor.setUTCMonth(anchor.getUTCMonth() + months);

	return anchor.getTime() > to.getTime() ? months - 1 : months;
};

export const formatAge = (value: string | Date, now: Date = new Date()) => {
	const date = value instanceof Date ? value : new Date(value);
	const elapsed = now.getTime() - date.getTime();

	if (Number.isNaN(elapsed) || elapsed < MINUTE) return "now";
	if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}m`;
	if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}h`;
	if (elapsed < 7 * DAY) return `${Math.floor(elapsed / DAY)}d`;

	const months = calendarMonthsBetween(date, now);

	if (months < 1) return `${Math.floor(elapsed / (7 * DAY))}w`;
	if (months < 12) return `${months}mo`;

	const years = Math.floor(months / 12);
	const remainder = months % 12;

	return remainder === 0 ? `${years}y` : `${years}y ${remainder}mo`;
};
