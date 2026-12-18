// Count each account once, using its original join date even after a rejoin.
// Match the browser's local dates in the member list, including on DST changes.
export function membershipStats(records, now = new Date()) {
  const midnight = (date, offset = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
  const monthStart = midnight(now, -29);
  const tomorrow = midnight(now, 1);
  const days = Array.from({length:7}, (_,i) => ({date:midnight(now,i-6), count:0}));
  const byDay = new Map(days.map(day => [day.date.getTime(),day]));
  const statuses = {all:records.length, active:0, suspended:0, left:0, removed:0};
  let month = 0;
  for (const {status,joinedAt} of records) {
    statuses[status]++;
    if (joinedAt >= monthStart && joinedAt < tomorrow) {
      month++;
      const day = byDay.get(midnight(joinedAt).getTime());
      if (day) day.count++;
    }
  }
  const week = days.reduce((sum,day) => sum + day.count, 0);
  return {statuses, days, today:days[6].count, week, month, tomorrow};
}
