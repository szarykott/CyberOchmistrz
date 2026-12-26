// ISO calendar dates are parsed at UTC midnight, so DST never changes the day count.
const millisecondsPerDay = 24 * 60 * 60 * 1000;

export function cruiseDuration(start: string, end: string) {
  const difference = Date.parse(end) - Date.parse(start);
  return difference >= 0 ? difference / millisecondsPerDay + 1 : 0;
}

export function cruiseDay(start: string, dayNumber: number) {
  return new Date(Date.parse(start) + (dayNumber - 1) * millisecondsPerDay);
}

export function cruiseEnd(start: string, duration: number) {
  return cruiseDay(start, duration).toISOString().split('T')[0];
}

export function formatCruiseDate(date: string) {
  return new Date(date).toLocaleDateString('pl-PL', { timeZone: 'UTC' });
}

export function formatDuration(days: number) {
  return days === 1 ? '1 dzień' : `${days} dni`;
}
