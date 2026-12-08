// Weeks run Monday to Sunday in UTC, matching the midnight UTC reset.
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export const epochDay = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
export const dateOf = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);
// 1970-01-01 was a Thursday, so shifting by three days puts Monday at zero.
export const weekdayOf = (date: string) => (epochDay(date) + 3) % 7;
export const mondayOf = (date: string) => dateOf(epochDay(date) - weekdayOf(date));
export const weekNumber = (date: string) => Math.floor((epochDay(date) + 3) / 7);
export const addDays = (date: string, days: number) => dateOf(epochDay(date) + days);
