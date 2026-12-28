import { ComponentProps, ReactNode, useEffect } from 'react';
import { Glyph } from './Glyph';
import { FeedbackText } from './PlanConnection';
import { Evaluation, markCopy, parseEvaluation } from './evaluation';
import { soFar } from './live';

const ratings = { good: 'Good', fair: 'Fair', weak: 'Weak', missing: 'Missing' };
const statuses = { covered: 'Covered', partial: 'Half covered', missing: 'Missing' };

export function CheckedCopy({
    text,
    answer,
    total,
    note,
    add,
    again,
    onResult,
    save,
    recall = false,
    chapter = false,
    live = false,
}: {
    text: string;
    answer: string;
    total: number;
    note?: string;
    add?: (line: string) => void;
    again?: () => void;
    onResult?: (e: Evaluation) => void;
    save?: (summary: string) => ReactNode;
    recall?: boolean; // checked for what came back, not as a full answer
    chapter?: boolean; // the whole chapter from memory: what was missed comes first, then a summary
    live?: boolean; // still being written: no totals yet, and nothing to act on that would lose it
}) {
    const e = parseEvaluation(text, total);
    useEffect(() => {
        if (e && !live) onResult?.(e);
    }, [text, live]);
    if (!e) return <FeedbackText text={text} />;
    const pieces = markCopy(answer, e.remarks);
    const order = pieces.flatMap((p) => (p.remark === undefined ? [] : [p.remark]));
    const listed = [...order, ...e.remarks.map((_, i) => i).filter((i) => !order.includes(i))];
    const parts = (['intro', 'body', 'conclusion'] as const).filter((k) => e[k]);
    const line = (p: Evaluation['points'][number]) => p.point + (p.explain ? ': ' + p.explain : '');
    const written = !!answer.trim(); // recalled aloud, there is nothing to mark
    const got = chapter && written ? e.points.filter((p) => p.status === 'covered') : [];
    const listedPoints = got.length ? e.points.filter((p) => p.status !== 'covered') : e.points;
    return (
        <div className="checked">
            {written && <header className="score">
                <span className="scoreMark" aria-label={'About ' + e.marks + ' out of ' + total + ' marks'}>
                    <b>{e.marks}</b>
                    <small>/ {total}</small>
                </span>
                <div>
                    <p className="idea">{e.verdict}</p>
                    <small>
                        {recall
                            ? 'ChatGPT’s estimate of how much came back.'
                            : 'ChatGPT’s estimate. A good answer gets about ' + Math.round(total * 0.9) / 2 + '.'}
                    </small>
                </div>
            </header>}
            {e.demand && (
                <p className="demand">
                    <b>What it asked</b>
                    {e.demand}
                </p>
            )}
            {written && <section>
                <div className="checkedHead">
                    <h3>{recall ? 'What I remembered' : 'My copy'}</h3>
                    {again && !live && (
                        <button className="link" onClick={again}>
                            <Glyph name="write" /> Improve it
                        </button>
                    )}
                </div>
                <div className="copy">
                    <p className="copyText">
                        {pieces.map((p, i) =>
                            p.remark === undefined ? (
                                p.text
                            ) : (
                                <mark key={i} data-good={e.remarks[p.remark].good || undefined}>
                                    {p.text}
                                    <sup>{order.indexOf(p.remark) + 1}</sup>
                                </mark>
                            ),
                        )}
                    </p>
                    {listed.length > 0 && (
                        <ol className="remarks">
                            {listed.map((i, n) => (
                                <li key={i} data-good={e.remarks[i].good || undefined}>
                                    <span aria-hidden="true">{n < order.length ? n + 1 : '•'}</span>
                                    {e.remarks[i].remark}
                                </li>
                            ))}
                        </ol>
                    )}
                </div>
            </section>}
            {parts.length > 0 && (
                <dl className="parts">
                    {parts.map((k) => (
                        <div key={k}>
                            <dt>
                                {k === 'intro' ? 'Introduction' : k === 'body' ? 'Body' : 'Conclusion'}
                                <span data-rating={e[k]!.rating}>{ratings[e[k]!.rating]}</span>
                            </dt>
                            <dd>{e[k]!.remark}</dd>
                        </div>
                    ))}
                </dl>
            )}
            {listedPoints.length > 0 && (
                <section>
                    <div className="checkedHead">
                        <h3>{chapter && written ? 'You missed these' : recall ? 'What to remember' : 'Points the examiner wants'}</h3>
                        <small hidden={!written || live}>
                            {e.points.filter((p) => p.status === 'covered').length} of {e.points.length} covered
                        </small>
                    </div>
                    <ul className="wanted">
                        {listedPoints.map((p, i) => {
                            const added = !!note?.includes(line(p));
                            return (
                                <li key={i} data-status={written ? p.status : undefined}>
                                    <span className="tick">
                                        {written ? (
                                        <Glyph
                                            name={p.status === 'covered' ? 'done' : p.status === 'partial' ? 'less' : 'close'}
                                            label={statuses[p.status]}
                                        />
                                        ) : (
                                            i + 1
                                        )}
                                    </span>
                                    <span className="grow">
                                        <b>{p.point}</b>
                                        {p.explain}
                                    </span>
                                    {add && p.status !== 'covered' && (
                                        <button
                                            className="icon"
                                            disabled={added}
                                            aria-label={added ? 'In my short note' : 'Add to my short note: ' + p.point}
                                            title={added ? 'In my short note' : 'Add to my short note'}
                                            onClick={() => add(line(p))}
                                        >
                                            <Glyph name={added ? 'done' : 'add'} />
                                        </button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}
            {got.length > 0 && (
                <section>
                    <h3>You remembered these</h3>
                    <ul className="gotPoints">
                        {got.map((p) => (
                            <li key={p.point}>
                                <Glyph name="done" /> {p.point}
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            {e.summary.length > 0 && (
                <section>
                    <div className="checkedHead">
                        <h3>The chapter in short</h3>
                        {!live && save?.(e.summary.map((l) => '- ' + l).join('\n'))}
                    </div>
                    <ol className="inShort">
                        {e.summary.map((l) => (
                            <li key={l}>{l}</li>
                        ))}
                    </ol>
                </section>
            )}
            {e.keywords.length > 0 && (
                <section>
                    <h3>{recall ? 'Also worth knowing' : 'Use these to score more'}</h3>
                    <p className="words">
                        {e.keywords.map((k) => (
                            <span key={k}>{k}</span>
                        ))}
                    </p>
                </section>
            )}
            {e.model && (
                <details className="quiet modelAnswer">
                    <summary>Model answer</summary>
                    <FeedbackText text={e.model} />
                </details>
            )}
        </div>
    );
}
// The check as far as it has been written, once there is a mark and a verdict to show.
export function liveCopy(props: ComponentProps<typeof CheckedCopy>) {
    const text = soFar(props.text);
    return parseEvaluation(text, props.total) ? <CheckedCopy {...props} text={text} live /> : null;
}
