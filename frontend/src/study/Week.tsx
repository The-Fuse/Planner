// The calendar: today first, the coming weeks below it and finished days above.
// The star changes it in plain words. Nothing is saved until Keep it.
import './plan.css';
import { CSSProperties, Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { State, Subject, Update, brief, budget, names, projectWeek, span, studied, tone } from './model';
import { Glyph } from './Glyph';
import { Cover } from './Cover';
import { Adjust } from './Adjust';
import { Change, dayName, describe, weakChapter } from './replan';

const ahead = 8 * 7;
// A tip that was put away stays away on this device until that chapter has new results.
const hiddenKey = 'planner-tip-off';
const hiddenTip = () => {
    try {
        return localStorage.getItem(hiddenKey);
    } catch {
        return null;
    }
};
// The revision shares a line with the subject, so it uses the shorter name.
const short = (s: Subject) => (s === 'Polity' || s === 'History' ? s : names[s]);

export function Week({
    s,
    day,
    today,
    openToday,
    settings,
    adjusted,
    update,
    say,
}: {
    s: State;
    day: string;
    today: { due: number; test: boolean };
    openToday: () => void;
    settings: () => void;
    adjusted: (c: Change) => Partial<State>;
    update: Update;
    say: (text: string) => void;
}) {
    const [asking, ask] = useState(false);
    const [change, preview] = useState<Change>(); // shown on the calendar, not saved
    const [hidden, hide] = useState(hiddenTip);
    const shown = useMemo(() => (change ? { ...s, ...adjusted(change) } : s), [s, change]);
    const moved = (iso: string) =>
        !!change && budget(shown, parseISO(iso)) !== budget(s, parseISO(iso));
    const days = useMemo(
        () => [...studied(s, day), ...projectWeek(shown, day, 0, today, ahead)],
        [shown, day, today.due, today.test],
    );
    const found = useMemo(() => weakChapter(s, day, today), [s, day, today.due, today.test]);
    const tip = !change && found?.id !== hidden ? found : undefined;
    const top = useRef<HTMLDivElement>(null);
    const list = useRef<HTMLOListElement>(null);
    const [month, setMonth] = useState(day);
    // Open with today under the month. Finished days are one scroll up.
    useLayoutEffect(() => {
        // On a wide screen the tip floats over the calendar, so today leads there.
        const lead = matchMedia('(min-width: 900px)').matches ? '[aria-current]' : '.planTip, [aria-current]';
        const row = list.current?.querySelector<HTMLElement>(lead);
        if (!row || !row.previousElementSibling) return;
        window.scrollTo(0, row.getBoundingClientRect().top + window.scrollY - top.current!.offsetHeight);
    }, [day]);
    // Bring the first changed day into view, with the day before it.
    useEffect(() => {
        if (!change) return;
        const rows = Array.from(list.current!.children) as HTMLElement[];
        const at = rows.findIndex((x) => x.classList.contains('moved'));
        if (at < 0) return;
        const row = rows[Math.max(0, at - 1)].getBoundingClientRect();
        window.scrollTo(0, row.top + window.scrollY - top.current!.offsetHeight);
    }, [change]);
    // The month is that of the first day in view.
    useEffect(() => {
        function read() {
            const edge = top.current!.getBoundingClientRect().bottom;
            const rows = Array.from(list.current!.children) as HTMLElement[];
            const first = rows.find(
                (x) => !x.classList.contains('planTip') && x.getBoundingClientRect().bottom > edge + 12,
            );
            if (first?.dataset.day) setMonth(first.dataset.day);
        }
        read();
        window.addEventListener('scroll', read, { passive: true });
        return () => window.removeEventListener('scroll', read);
    }, [days]);
    return (
        <section className="schedule">
            <div className="planTop" ref={top}>
                <h1>{format(parseISO(month), 'MMMM')}</h1>
                <button
                    className="icon"
                    aria-label="Change the plan"
                    title="Change the plan"
                    onClick={() => ask(true)}
                >
                    <Glyph name="ai" />
                </button>
                <button className="icon" aria-label="Settings" onClick={settings}>
                    <Glyph name="settings" />
                </button>
                <ol className="weekNames wide" aria-hidden="true">
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => (
                        <li key={x}>{x}</li>
                    ))}
                </ol>
            </div>
            <ol className="planDays" ref={list}>
                {days.map(({ iso, reading, more, entry, plan, revising, revisions, done }, i) => {
                    const d = parseISO(iso);
                    const now = iso === day;
                    const topic = reading?.topic;
                    const read = reading && !entry?.quick ? span(reading) : undefined;
                    const pin = iso >= day ? shown.planned[iso] : undefined; // that day names the chapter
                    const also = (iso < day || plan.revise > 0) && revising;
                    // What the card does not name: sittings after the first chapter and the first revision.
                    const extra = plan.slots.length - 1 - (also ? 1 : 0);
                    const sittings = plan.slots.filter((x) => x.kind === 'study').length;
                    const rest = [
                        ...(sittings > more.length + 1 ? ['more of this chapter'] : []),
                        ...more.map((x) => brief(x.topic)),
                        ...revisions.slice(1).map((r) => 'revise ' + brief(r)),
                    ].join(', ');
                    const block = topic && (
                        <>
                            <Cover subject={topic.subject} />
                            <span className="planText">
                                <strong>{brief(topic)}</strong>
                                <small>
                                    {names[topic.subject]}
                                    {also && ' · ' + (pin?.subject === also ? brief(pin) : short(also))}
                                </small>
                            </span>
                            {extra > 0 && (
                                <span className="planMore" title={rest}>
                                    <span aria-hidden="true">+{extra}</span>
                                    <span className="unseen">and {rest}</span>
                                </span>
                            )}
                            {read && (
                                <>
                                    <span className="planPages">
                                        <span className="unseen">Pages </span>
                                        {read.text}
                                    </span>
                                    <span className="planLine" aria-hidden="true">
                                        <i style={{ left: read.left + '%', width: read.width + '%' }} />
                                    </span>
                                </>
                            )}
                        </>
                    );
                    return (
                        <Fragment key={iso}>
                        {now && tip && (
                            <li className="planTip" data-day={iso}>
                                <Glyph name="ai" />
                                <div>
                                    <h2>{short(tip.topic.subject)} needs one more look</h2>
                                    <p>
                                        You got {tip.right} of {tip.total} MCQs right in {brief(tip.topic)}. Revise it
                                        again {dayName(tip.on, day) === 'tomorrow' ? '' : 'on '}
                                        {dayName(tip.on, day)}?
                                    </p>
                                    <div className="row">
                                        <button
                                            className="primary"
                                            onClick={() => {
                                                const kept = Object.entries(s.planned).filter(([x]) => x >= day);
                                                update({
                                                    planned: { ...Object.fromEntries(kept), [tip.on]: tip.topic },
                                                });
                                                say('Added to ' + dayName(tip.on, day));
                                            }}
                                        >
                                            Add to {dayName(tip.on, day)}
                                        </button>
                                        <button
                                            className="quietLink"
                                            onClick={() => {
                                                hide(tip.id);
                                                try {
                                                    localStorage.setItem(hiddenKey, tip.id);
                                                } catch {
                                                    /* hidden until the page is reopened */
                                                }
                                            }}
                                        >
                                            Not now
                                        </button>
                                    </div>
                                </div>
                            </li>
                        )}
                        <li
                            data-day={iso}
                            style={{ '--weekday': d.getDay() || 7 } as CSSProperties}
                            aria-current={now ? 'date' : undefined}
                            className={
                                (topic ? 'studyDay' : 'offDay') +
                                (done ? ' done' : '') +
                                (moved(iso) ? ' moved' : '') +
                                (i > 0 && d.getDay() === 1 ? ' newWeek' : '')
                            }
                        >
                            <time dateTime={iso}>
                                {format(d, 'EEE')}{' '}
                                {done && topic && (
                                    <i className="wide" aria-hidden="true">
                                        {format(d, 'd')}
                                    </i>
                                )}
                                <b>
                                    {done && topic ? (
                                        <Glyph name="done" label={format(d, 'd') + ', done'} />
                                    ) : (
                                        format(d, 'd')
                                    )}
                                </b>
                            </time>
                            {!topic ? (
                                <small className="planOff">Day off</small>
                            ) : now ? (
                                <button className={'planBlock ' + tone(topic.subject)} onClick={openToday}>
                                    {block}
                                </button>
                            ) : (
                                <div className={'planBlock ' + tone(topic.subject)}>{block}</div>
                            )}
                        </li>
                        </Fragment>
                    );
                })}
            </ol>
            {change && (
                <div className="planChange" aria-live="polite">
                    {describe(change, day).map((line) => (
                        <strong key={line}>{line}</strong>
                    ))}
                    <p>Your chapters move to fit. Nothing is skipped.</p>
                    <div className="row">
                        <button className="secondary" onClick={() => preview(undefined)}>
                            Undo
                        </button>
                        <button
                            className="primary grow"
                            onClick={() => {
                                update(adjusted(change));
                                preview(undefined);
                                say('Plan changed');
                            }}
                        >
                            Keep it
                        </button>
                    </div>
                </div>
            )}
            {asking && (
                <Adjust
                    s={s}
                    day={day}
                    close={() => ask(false)}
                    apply={(c) => {
                        preview(c);
                        ask(false);
                    }}
                />
            )}
        </section>
    );
}
