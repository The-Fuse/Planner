export interface Slot {
    name: string;
    subject: string;
    task: string;
    completed: boolean;
    /** Day it was marked done ("YYYY-MM-DD"); absent on marks made before
        this was recorded. Lets the streak tell same-day work from catch-up. */
    completedOn?: string | null;
    /** Estimated reading time from the scheduler (hardness-weighted) */
    minutes?: number;
}

export interface DayPlan {
    date: string;
    day: string;
    slots: Slot[];
    /** Frozen history from before a replan. Completed slots are the record of
        work done; incomplete ones were folded into the live plan, so they are
        neither catch-up nor pending anywhere in the UI. */
    archived?: boolean;
    /** A day deliberately taken off. Nothing was scheduled and no pages were
        consumed — the reading moved on by a day. The streak walks past it,
        as it does any day with no slots. */
    rest?: boolean;
}

export interface SubjectStats {
    total: number;
    completed: number;
}
