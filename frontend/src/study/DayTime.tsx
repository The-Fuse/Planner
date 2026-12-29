// How long a day has, and what fits in it. The day changes as the time does, before anything is saved.
import { CSSProperties, useState } from 'react';
import { Modal } from './Session';
import { Cover } from './Cover';
import { Glyph } from './Glyph';
import { Draft, Part, Subject, dayTimes, hours, shortTime } from './model';

// One thing in the day: what it is, a line about it, and how long it takes.
export type DayRow = { kind: string; title: string; about?: string; pages?: string; length: string; subject?: Subject; done?: boolean; added?: boolean };
export const reviseKind = (part?: Part) => (part === 'pages' ? 'Read again' : part === 'rest' ? 'Recall and answer' : 'Revise');
const last = dayTimes.length - 1;
export const pageRange = (from: number, to: number) => (from === to ? '' + from : from + '\u2060–\u2060' + to);
export const pagesOf = (d: Draft) => (d.from === d.through ? 'page\u00a0' : 'pages\u00a0') + pageRange(d.from, d.through);

// Page numbers at the end of a row. The word is only read aloud, or it would repeat on every row.
export const Pages = ({ range }: { range?: string | false }) =>
    range ? (
        <>
            {' · '}
            <span className="unseen">pages </span>
            {range}
        </>
    ) : null;

export function DayRows({ rows }: { rows: DayRow[] }) {
    return (
        <ol className="dayRows" tabIndex={0} aria-label="What the day holds">
            {rows.map((r, i) => (
                <li key={i} className={r.done ? 'done' : undefined}>
                    {r.subject ? (
                        <Cover subject={r.subject} />
                    ) : (
                        <span className="cover">
                            <Glyph name="rate" />
                        </span>
                    )}
                    <div>
                        <b>{r.title}</b>
                        <small>
                            <span>{r.kind}</span>
                            {r.about && ' · ' + r.about}
                            <Pages range={r.pages} />
                        </small>
                    </div>
                    <span className="dayRowTime">
                        {r.done ? <Glyph name="done" label="Done" /> : r.length}
                        {r.added && <small>Added</small>}
                    </span>
                </li>
            ))}
        </ol>
    );
}

export function DayTime({
    title,
    minutes,
    fill,
    save,
    close,
}: {
    title: string;
    minutes: number;
    fill: (minutes: number) => DayRow[];
    save: (minutes: number) => void;
    close: () => void;
}) {
    const [n, set] = useState(minutes || 60);
    const at = Math.max(0, dayTimes.findIndex((x) => x >= n));
    const move = (i: number) => set(dayTimes[Math.min(last, Math.max(0, i))]);
    // What the longer day has that the saved one does not.
    const had = minutes ? fill(minutes).map((r) => r.kind + r.title) : undefined;
    const rows = fill(n).map((r) => {
        const i = had ? had.indexOf(r.kind + r.title) : 0;
        if (i >= 0) had?.splice(i, 1);
        return { ...r, added: i < 0 };
    });
    return (
        <Modal title={title} under=".dayLength" close={close}>
            <div className="dayTime">
                <div className="stepper">
                    <button aria-label="Less time" disabled={!at} onClick={() => move(at - 1)}>
                        <Glyph name="less" />
                    </button>
                    <output aria-live="polite">{hours(n)}</output>
                    <button aria-label="More time" disabled={at === last} onClick={() => move(at + 1)}>
                        <Glyph name="add" />
                    </button>
                </div>
                <div className="dayScale">
                    <input
                        type="range"
                        aria-label="Time for the day"
                        aria-valuetext={hours(n)}
                        min={0}
                        max={last}
                        value={at}
                        style={{ '--at': at / last } as CSSProperties}
                        onChange={(e) => move(Number(e.target.value))}
                    />
                    <div aria-hidden="true">
                        {dayTimes.map((m, i) =>
                            m % 120 ? null : (
                                <small key={m} style={{ '--at': i / last } as CSSProperties}>
                                    {shortTime(m)}
                                </small>
                            ),
                        )}
                    </div>
                </div>
                <DayRows rows={rows} />
                <div className="dayTimeEnd">
                    {minutes > 0 && (
                        <button className="secondary" onClick={() => save(0)}>
                            Day off
                        </button>
                    )}
                    <button className="primary" onClick={() => save(n)}>
                        Done
                    </button>
                </div>
            </div>
        </Modal>
    );
}
