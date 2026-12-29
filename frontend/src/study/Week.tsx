// The calendar: today first, the coming weeks below it and finished days above.
// The star changes it in plain words. Nothing is saved until Keep it.
import './plan.css';
import { CSSProperties, Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { PlannedDay, State, Subject, Update, brief, clock, hours, label, budget, names, projectWeek, span, studied, tone } from './model';
import { Glyph } from './Glyph';
import { Cover } from './Cover';
import { Adjust } from './Adjust';
import { DayRow, DayRows, pageRange } from './DayTime';
import { Modal } from './Session';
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

// Everything one day holds, from its card.
function DaySheet({
    planned: { iso, plan, sittings },
    asked,
    openToday,
    close,
}: {
    planned: PlannedDay;
    asked: number; // questions already answered that day
    openToday?: () => void;
    close: () => void;
}) {
    const rows: DayRow[] = sittings.map(({ topic: t, draft, minutes, done }) => ({
        kind: draft ? 'Study' : 'Revise',
        title: label(t),
        pages: t.starter ? '' : draft ? (draft.through >= draft.from ? pageRange(draft.from, draft.through) : '') : pageRange(t.start, t.end),
        length: minutes ? clock(minutes) : '',
        subject: t.subject,
        done,
    }));
    const n = plan.questions;
    if (n)
        rows.unshift({
            kind: 'Revise first',
            title: n + (n === 1 ? ' question' : ' questions'),
            length: clock(n * 3),
            done: asked >= n,
        });
    if (plan.test) rows.push({ kind: 'Practice', title: 'Weekly test', length: clock(plan.test) });
    const total = n * 3 + plan.study + plan.revise + plan.test;
    return (
        <Modal title={format(parseISO(iso), 'EEEE, d MMMM')} under={`[data-day="${iso}"] .planBlock`} beside close={close}>
            <div className="dayPlan">
                <p>{total ? (total % 60 ? clock(total) : hours(total)) + ' in all' : 'What you did'}</p>
                <DayRows rows={rows} />
                {openToday && (
                    <button className="primary" onClick={openToday}>
                        Open Today <Glyph name="next" />
                    </button>
                )}
            </div>
        </Modal>
    );
}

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
    today: { due: number; asked: number; test: boolean };
    openToday: () => void;
    settings: () => void;
    adjusted: (c: Change) => Partial<State>;
    update: Update;
    say: (text: string) => void;
}) {
    const [asking, ask] = useState(false);
    const [opened, openDay] = useState<string>();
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
                    // The chapter the card before names: the card says only what is new, its pages and the chapter to revise.
                    const goesOn = !!read && days[i - 1]?.reading?.topic.id === topic?.id;
                    const block = topic && (
                        <>
                            <Cover subject={topic.subject} />
                            <span className="planText">
                                {goesOn ? (
                                    <>
                                        <strong>
                                            <span className="unseen">{brief(topic)}, pages </span>
                                            {read!.text}
                                        </strong>
                                        <small>
                                            {also ? (
                                                <>
                                                    <span className="unseen">Revise </span>
                                                    {revisions[0] ? brief(revisions[0]) : short(also)}
                                                </>
                                            ) : (
                                                names[topic.subject]
                                            )}
                                        </small>
                                    </>
                                ) : (
                                    <>
                                        <strong>{brief(topic)}</strong>
                                        <small>
                                            {names[topic.subject]}
                                            {also && ' · ' + (pin?.subject === also ? brief(pin) : short(also))}
                                        </small>
                                    </>
                                )}
                            </span>
                            {extra > 0 && (
                                <span className="planMore" title={rest}>
                                    <span aria-hidden="true">+{extra}</span>
                                    <span className="unseen">and {rest}</span>
                                </span>
                            )}
                            {read && (
                                <>
                                    {!goesOn && (
                                        <span className="planPages">
                                            <span className="unseen">Pages </span>
                                            {read.text}
                                        </span>
                                    )}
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
                                (goesOn ? ' goesOn' : '') +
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
                            ) : (
                                <button className={'planBlock ' + tone(topic.subject)} onClick={() => openDay(iso)}>
                                    {block}
                                </button>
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
            {opened && (
                <DaySheet
                    planned={days.find((x) => x.iso === opened)!}
                    asked={opened === day ? today.asked : 0}
                    openToday={opened === day ? openToday : undefined}
                    close={() => openDay(undefined)}
                />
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
