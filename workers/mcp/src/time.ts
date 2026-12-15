export const TIME_ZONE = "Europe/London";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const londonParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function partsOf(at: Date | string): Record<string, string> {
  return Object.fromEntries(londonParts.formatToParts(new Date(at)).map((part) => [part.type, part.value]));
}

/** YYYY-MM-DD in Europe/London. */
export function londonDate(at: Date | string): string {
  const { year, month, day } = partsOf(at);
  return `${year}-${month}-${day}`;
}

/** HH:MM, 24-hour, in Europe/London. */
export function londonTime(at: Date | string): string {
  const { hour, minute } = partsOf(at);
  return `${hour}:${minute}`;
}

function utcDay(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

/** 0 for Monday to 6 for Sunday. */
export function mondayIndex(date: string): number {
  return (utcDay(date).getUTCDay() + 6) % 7;
}

/** "Tuesday 15 December 2026" */
export function longDay(date: string): string {
  const day = utcDay(date);
  return `${DAY_NAMES[mondayIndex(date)]} ${day.getUTCDate()} ${MONTH_NAMES[day.getUTCMonth()]} ${day.getUTCFullYear()}`;
}

/** "Tue 15 Dec" */
export function shortDay(date: string): string {
  const day = utcDay(date);
  return `${DAY_NAMES[mondayIndex(date)].slice(0, 3)} ${day.getUTCDate()} ${MONTH_NAMES[day.getUTCMonth()].slice(0, 3)}`;
}

export function isDate(value: string): boolean {
  const match = DATE.exec(value);
  if (!match) return false;
  const day = utcDay(value);
  return !Number.isNaN(day.getTime()) && day.getUTCFullYear() === Number(match[1]) && day.getUTCMonth() + 1 === Number(match[2]) && day.getUTCDate() === Number(match[3]);
}

/** Calendar maths in UTC, so clock changes never shift a date. */
export function addDays(date: string, days: number): string {
  const day = utcDay(date);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}
