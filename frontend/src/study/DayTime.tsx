// How long a day has, and what fits in it. The day changes as the time does, before anything is saved.
import { useState } from 'react';
import { Modal } from './Session';
import { Glyph } from './Glyph';
import { DayPlan, Draft, dayTimes, hours, label, names, pageCount, clock, Subject } from './model';

export function DayTime({
    title,
    minutes,
    plan,
    reading,
    revises,
    asked = 0,
    save,
    close,
}: {
    title: string;
    minutes: number;
    plan: (minutes: number) => DayPlan;
    reading: (minutes: number) => Draft | undefined;
    revises?: Subject; // the book whose turn it is
    asked?: number; // questions already answered today
    save: (minutes: number) => void;
    close: () => void;
}) {
    const [n, set] = useState(minutes || 60);
    const less = [...dayTimes].reverse().find((x) => x < n);
    const more = dayTimes.find((x) => x > n);
    const p = plan(n);
    const next = reading(n);
    const left = p.questions - asked;
    const rows = [
        left > 0 && [left + (left === 1 ? ' question' : ' questions'), clock(left * 3)],
        p.test > 0 && ['Weekly test', clock(p.test)],
        (p.revise > 0 || p.later) && [
            'Revise' + (revises ? ' ' + names[revises] : ' a chapter'),
            p.revise ? clock(p.revise) : 'Another day',
        ],
        p.study > 0 &&
            next && [label(next.topic), [clock(p.study), pageCount(next)].filter(Boolean).join(' · ')],
    ].filter((r): r is string[] => !!r);
    return (
        <Modal title={title} under=".dayLength" close={close}>
            <div className="dayTime">
                <div className="stepper">
                    <button aria-label="Less time" disabled={!less} onClick={() => less && set(less)}>
                        <Glyph name="less" />
                    </button>
                    <output aria-live="polite">{hours(n)}</output>
                    <button aria-label="More time" disabled={!more} onClick={() => more && set(more)}>
                        <Glyph name="add" />
                    </button>
                </div>
                <dl>
                    {rows.map(([what, length]) => (
                        <div key={what}>
                            <dt>{what}</dt>
                            <dd>{length}</dd>
                        </div>
                    ))}
                </dl>
                <button className="primary" onClick={() => save(n)}>
                    Done
                </button>
                {minutes > 0 && (
                    <button className="dayOff" onClick={() => save(0)}>
                        Take the day off
                    </button>
                )}
            </div>
        </Modal>
    );
}
