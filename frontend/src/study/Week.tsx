import { useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { ChevronLeft, ChevronRight, PenLine, Check, Clock3, Play, Coffee, CalendarDays } from 'lucide-react';
import {
    State,
    Topic,
    suggest,
    budget,
    stamp,
    label,
    reviews,
    names,
    validRange,
    projectWeek,
    scheduledReviews,
} from './model';

export function practiceTopic(s: State, day: string) {
    const ready = reviews(s).filter((r) => r.state.due <= day);
    return (
        ready.find((r) => ['again', 'hard'].includes(r.entry.rating))?.entry.topic ??
        s.journal.findLast((e) => !e.quick)?.topic ??
        s.selected ??
        suggest(s)
    );
}
export function Week({
    s,
    day,
    edit,
    practice,
    revision,
    start,
}: {
    s: State;
    day: string;
    edit: (day: string) => void;
    practice: (t: Topic, id?: string) => void;
    revision: () => void;
    start: (t: Topic) => void;
}) {
    const [offset, set] = useState(0);
    const days = projectWeek(s, day, offset);
    const first = addDays(parseISO(day), offset * 7);
    const choice = practiceTopic(s, day);
    const counts = scheduledReviews(s, day);
    return (
        <section className="schedule panel">
            <div className="scheduleBar">
                <div className="row arrows">
                    <button
                        aria-label="Previous week"
                        disabled={offset <= -26}
                        onClick={() => set(offset - 1)}
                    >
                        <ChevronLeft />
                    </button>
                    <button onClick={() => set(0)} title="Return to this week">
                        <CalendarDays />
                        {format(first, 'd MMM')} – {format(addDays(first, 6), 'd MMM')}
                    </button>
                    <button aria-label="Next week" disabled={offset >= 8} onClick={() => set(offset + 1)}>
                        <ChevronRight />
                    </button>
                </div>
                {choice && (
                    <button className="secondary" onClick={() => practice(choice)}>
                        <PenLine />
                        Timed answer
                    </button>
                )}
            </div>
            {days.map(({ iso, reading, entry }) => {
                const d = parseISO(iso),
                    mins = budget(s, d),
                    t = reading?.topic;
                const today = iso === day;
                const count = counts.get(iso) ?? 0;
                const canStart = today && !!mins && !entry && t;
                const range =
                    reading && validRange(reading) && !t?.starter
                        ? ' · pp. ' + reading.from + '–' + reading.through
                        : '';
                return (
                    <div key={iso} className={'scheduleRow' + (today ? ' today' : '')}>
                        <time dateTime={iso}>
                            <strong>{today ? 'Today' : format(d, 'EEE')}</strong>
                            <small>{format(d, 'd MMM')}</small>
                        </time>
                        <div className="lessonGroup">
                            <button className="lesson" onClick={() => (canStart ? start(t) : edit(iso))}>
                                {t ? (
                                    <>
                                        <span>
                                            {names[t.subject]}
                                            {range}
                                        </span>
                                        <strong>{label(t)}</strong>
                                    </>
                                ) : (
                                    <span>
                                        {!mins ? (
                                            <>
                                                <Coffee /> Rest
                                            </>
                                        ) : iso < day ? (
                                            'No session'
                                        ) : (
                                            'Open'
                                        )}
                                    </span>
                                )}
                            </button>
                            {count > 0 && (
                                <button
                                    className="link reviewCount"
                                    onClick={revision}
                                    aria-label={'Open Revision · ' + count + ' due ' + format(d, 'd MMM')}
                                >
                                    {count} {count === 1 ? 'review' : 'reviews'} due <ChevronRight />
                                </button>
                            )}
                        </div>
                        {entry ? (
                            <button title="View session" onClick={() => edit(iso)}>
                                <Check /> {entry.quick ? 'Revision' : 'Studied'}
                            </button>
                        ) : iso >= day ? (
                            <button
                                className="editTime"
                                aria-label={'Change time for ' + iso}
                                onClick={() => edit(iso)}
                            >
                                <Clock3 /> {mins ? mins + 'm' : 'Rest'}
                            </button>
                        ) : (
                            <span />
                        )}
                        {canStart && (
                            <button
                                className="icon"
                                aria-label="Start today’s chapter"
                                onClick={() => start(t)}
                            >
                                <Play />
                            </button>
                        )}
                    </div>
                );
            })}
            <small className="estimate">Future pages are estimates. They adjust to where you stop.</small>
        </section>
    );
}
