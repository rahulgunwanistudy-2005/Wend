// Every round closes at midnight UTC on its date. These turn that moment into
// the player's own clock, so the close never comes as a surprise.
const DAY = 86_400_000;

export const closesAt = (date: string) => Date.parse(`${date}T00:00:00Z`) + DAY;

export const localTime = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function closesIn(date: string, now = Date.now()) {
  const left = Math.max(0, closesAt(date) - now);
  const hours = Math.floor(left / 3_600_000);
  const minutes = Math.ceil((left % 3_600_000) / 60_000);
  const span = hours ? `${hours}h ${minutes}m` : `${minutes} min`;
  return `Closes in ${span}, at ${localTime(closesAt(date))} your time.`;
}
