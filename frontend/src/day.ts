/** The planner day rolls over at 06:00, not midnight — studying past 12
    still belongs to the day it started, and "tomorrow" begins in the morning.
    Anything deciding day identity (today's date, current week, is it Sunday)
    must derive it from plannerNow(); wall-clock logic (timers, notification
    times) keeps using Date / Date.now() directly. The backend and the iOS
    widget apply the same shift. */
export const DAY_ROLLOVER_HOUR = 6;

/** Now, shifted so the calendar date flips at 06:00 local time */
export function plannerNow(): Date {
    return new Date(Date.now() - DAY_ROLLOVER_HOUR * 3_600_000);
}

/** Today's date string (YYYY-MM-DD) under the 06:00 rollover */
export function localToday(): string {
    const d = plannerNow();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
