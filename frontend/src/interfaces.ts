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
}

export interface SubjectStats {
    total: number;
    completed: number;
}
