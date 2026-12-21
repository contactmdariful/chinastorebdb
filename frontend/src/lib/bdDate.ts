/**
 * Bangladesh time (Asia/Dhaka, fixed UTC+6, no daylight saving) for every date shown or grouped in the app,
 * whatever time zone the viewing device uses. On a device already set to Bangladesh time these are identical
 * to plain date-fns. Stored timestamps stay true instants (UTC); Meta events keep Unix time, which Meta itself
 * shows in the ad account's time zone.
 */
import * as df from 'date-fns';
export * from 'date-fns';

export const BD_TIME_ZONE = 'Asia/Dhaka';
const BD_OFFSET_MIN = 6 * 60;

type D = Date | number | string;
const asDate = (d: D) => (d instanceof Date ? d : new Date(d));
/** Instant → a Date whose local clock fields read Bangladesh wall-clock time. */
export const toBdWall = (d: D) => { const x = asDate(d); return new Date(x.getTime() + (BD_OFFSET_MIN + x.getTimezoneOffset()) * 60_000); };
/** Bangladesh wall-clock Date → the real instant. */
export const fromBdWall = (w: Date) => new Date(w.getTime() - (BD_OFFSET_MIN + w.getTimezoneOffset()) * 60_000);
const wrap = (fn: (d: Date, ...a: any[]) => Date) => (d: D, ...a: any[]) => fromBdWall(fn(toBdWall(d), ...a));

export const format: typeof df.format = ((d: D, pattern: string, options?: Parameters<typeof df.format>[2]) =>
  df.format(toBdWall(d), pattern, options)) as typeof df.format;
export const startOfDay = wrap(df.startOfDay) as typeof df.startOfDay;
export const endOfDay = wrap(df.endOfDay) as typeof df.endOfDay;
export const startOfWeek = wrap(df.startOfWeek) as typeof df.startOfWeek;
export const endOfWeek = wrap(df.endOfWeek) as typeof df.endOfWeek;
export const startOfMonth = wrap(df.startOfMonth) as typeof df.startOfMonth;
export const endOfMonth = wrap(df.endOfMonth) as typeof df.endOfMonth;
export const eachDayOfInterval = ((i: { start: D; end: D }) =>
  df.eachDayOfInterval({ start: toBdWall(i.start), end: toBdWall(i.end) }).map(fromBdWall)) as unknown as typeof df.eachDayOfInterval;
export const differenceInDays = ((a: D, b: D) => df.differenceInDays(toBdWall(a), toBdWall(b))) as typeof df.differenceInDays;

/** Start of today in Bangladesh, as a real instant. */
export const bdTodayStart = () => startOfDay(new Date());
/** 'yyyy-MM-dd' (Bangladesh calendar day) → ISO instant at its first / last moment in Bangladesh. */
export const bdDayStartIso = (day: string) => (day.length <= 10 ? `${day}T00:00:00+06:00` : day);
export const bdDayEndIso = (day: string) => (day.length <= 10 ? `${day}T23:59:59.999+06:00` : day);

export { applyBangladeshTimeForDisplay } from './bdDisplayTime';
