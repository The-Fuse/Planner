import { useState } from 'react';
import { ArrowRight, Brain, CalendarCheck, ChevronRight, RotateCcw, Target } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { cardId, label, names, State, TestItem, Topic } from './model';
import { markTest, understanding, unfinished, variations, weak, weeklyItems, weeklyPrompt } from './learning';
import { Modal } from './Session';
import { PromptBox, Tutor } from './Tutor';
import { SaveNote } from './Lab';
import { sync } from './Connection';

export function Progress({
    s,
    day,
    review,
    retry,
    books,
}: {
    s: State;
    day: string;
    review: (topic: Topic, id: string) => void;
    retry: (id: string) => void;
    books: () => void;
}) {
    const [tab, choose] = useState<'gaps' | 'independent' | 'mistakes'>('gaps');
    const rows = understanding(s);
    const gaps = rows.filter((r) => !r.independent);
    const independent = rows.filter((r) => r.independent);
    const mistakes = s.cards.filter((c) => c.misses && c.due).sort((a, b) => b.misses - a.misses);
    const saved = s.assessments.filter((a) => !unfinished(a));

    const list = tab === 'gaps' ? gaps : independent;
    return (
        <div className="grid insightGrid">
            <section className="panel library insight">
                <h2>What can I explain?</h2>
                <p>Latest recall rating for each section. Repeated difficulties appear first.</p>
                <div className="insightTabs">
                    {(
                        [
                            ['gaps', 'Needs work', gaps.length],
                            ['independent', 'On my own', independent.length],
                            ['mistakes', 'Mistakes', mistakes.length],
                        ] as const
                    ).map(([key, title, count]) => (
                        <button key={key} aria-pressed={tab === key} onClick={() => choose(key)}>
                            <strong>{count}</strong>
                            {title}
                        </button>
                    ))}
                </div>
                {tab === 'mistakes' ? (
                    mistakes.length ? (
                        mistakes.map((c) => (
                            <button className="item" key={c.id} onClick={() => retry(c.id)}>
                                <div className="grow">
                                    <small>
                                        {label(c.topic)} · {c.misses} {c.misses === 1 ? 'miss' : 'misses'}
                                    </small>
                                    <h3>{c.original?.trim() || c.question}</h3>
                                </div>
                                <ChevronRight />
                            </button>
                        ))
                    ) : (
                        <p>No missed questions waiting for another attempt.</p>
                    )
                ) : list.length ? (
                    list.map(({ entry: e, due, struggles }) => (
                        <button className="item" key={cardId(e)} onClick={() => review(e.topic, cardId(e))}>
                            <div className="grow">
                                <small>
                                    {names[e.topic.subject]} · {label(e.topic)}
                                    {!e.topic.starter ? ' · p. ' + e.from : ''}
                                </small>
                                <h3>{e.question}</h3>
                                <small>
                                    {due <= day ? 'Due now' : 'Review ' + format(parseISO(due), 'd MMM')}
                                    {struggles > 1 ? ' · Needed help ' + struggles + ' times' : ''}
                                </small>
                            </div>
                            <RotateCcw />
                        </button>
                    ))
                ) : rows.length ? (
                    <p>
                        {tab === 'gaps'
                            ? 'No sections currently rated blank or with help.'
                            : 'Rate a section “On my own” or “Could teach” to see it here.'}
                    </p>
                ) : (
                    <>
                        <p>After your first recall, you’ll see which ideas to revisit here.</p>
                        <button className="link" onClick={books}>
                            Find a chapter <ArrowRight />
                        </button>
                    </>
                )}
            </section>
            <aside>
                <section className="panel testPanel">
                    <small>
                        <CalendarCheck /> Last seven days
                    </small>
                    <h2>Weekly test</h2>
                    <p>Up to three questions from your reading and practice. Missed questions come first.</p>
                    <small>{weeklyItems(s, day).length} of 3 questions available</small>
                </section>
                {!!saved.length && (
                    <section className="panel library testHistory">
                        <h2>Recent tests</h2>
                        {saved.map((a, i) => (
                            <details className="extra" key={a.started + i}>
                                <summary>
                                    {format(parseISO(a.started), 'd MMM')} ·{' '}
                                    {a.items.filter((q) => q.rating && !weak(q.rating)).length} of{' '}
                                    {a.items.length} unaided
                                </summary>
                                {a.items.map((q, j) => (
                                    <div key={j}>
                                        <h3>{q.question}</h3>
                                        <p className="writing">{q.answer}</p>
                                        {q.correction && <p>{q.correction}</p>}
                                        <small>{weak(q.rating!) ? 'Needs practice' : 'Independent'}</small>
                                    </div>
                                ))}
                            </details>
                        ))}
                    </section>
                )}
            </aside>
        </div>
    );
}

export function WeeklyTest({
    s,
    day,
    close,
    progress,
}: {
    s: State;
    day: string;
    close: () => void;
    progress: () => void;
}) {
    const [showResult, finish] = useState(false);
    const [custom, ask] = useState(false);
    const [a, ...past] = s.assessments;
    const [items] = useState(() => weeklyItems(s, day));
    const current = a?.items.findIndex((i) => !i.rating) ?? -1;
    const q = a?.items[current];
    function begin(questions: TestItem[]) {
        sync.update({ assessments: [{ started: day, items: questions }, ...s.assessments].slice(0, 12) });
    }
    function edit(patch: Partial<TestItem>) {
        sync.update({
            assessments: [
                { ...a, items: a.items.map((x, i) => (i === current ? { ...x, ...patch } : x)) },
                ...past,
            ],
        });
    }
    const independent = a?.items.filter((i) => i.rating && !weak(i.rating)).length;
    return (
        <Modal full title="Weekly test" close={close}>
            {showResult && a ? (
                <>
                    <small>
                        <Target /> Self-assessment
                    </small>
                    <h2>
                        {independent} of {a.items.length} explained independently
                    </h2>
                    <p>Your answers and corrections are in Journal. Revision has your next review dates.</p>
                    {a.items
                        .filter((i) => i.rating && weak(i.rating))
                        .map((x, i) => (
                            <div key={i} className="prior">
                                <strong>{label(x.topic)}</strong>
                                <p>{x.correction || x.question}</p>
                            </div>
                        ))}
                    <button className="primary" onClick={progress}>
                        View progress <ArrowRight />
                    </button>
                </>
            ) : q ? (
                <div key={current}>
                    <small>
                        <Brain /> {current + 1} of {a.items.length} · {label(q.topic)}
                    </small>
                    <h2 className="writing">{q.question}</h2>
                    <textarea
                        aria-label="Test answer"
                        maxLength={25000}
                        value={q.answer}
                        rows={6}
                        onChange={(e) => edit({ answer: e.target.value })}
                        placeholder="Explain it from memory. If you’re stuck, describe where…"
                    />
                    {!q.revealed ? (
                        <button
                            className="primary"
                            disabled={!q.answer.trim()}
                            onClick={() => edit({ revealed: true })}
                        >
                            Check answer <ArrowRight />
                        </button>
                    ) : (
                        <>
                            <div className="callout">
                                <small>Check against your source</small>
                                <p className="writing">{q.check}</p>
                            </div>
                            <Tutor
                                topic={q.topic}
                                question={q.question}
                                response={q.answer}
                                mains={false}
                                footer={(text) => (
                                    <SaveNote
                                        topic={q.topic}
                                        title="Weekly test feedback"
                                        text={q.question.slice(0, 5000) + '\n\n' + text}
                                    />
                                )}
                            />
                            <label>
                                One correction
                                <textarea
                                    maxLength={25000}
                                    rows={2}
                                    value={q.correction}
                                    placeholder="What would improve your answer?"
                                    onChange={(e) => edit({ correction: e.target.value })}
                                />
                            </label>
                            <h3>How did you manage?</h3>
                            <div className="row wrap">
                                {(['again', 'hard', 'good'] as const).map((r, i) => (
                                    <button
                                        key={r}
                                        className="secondary"
                                        disabled={!q.answer.trim()}
                                        onClick={() => {
                                            sync.update(markTest(s, day, r));
                                            if (current === a.items.length - 1) finish(true);
                                            document.querySelector('dialog')?.scrollTo(0, 0);
                                        }}
                                    >
                                        {['Blank', 'With help', 'On my own'][i]}
                                    </button>
                                ))}
                            </div>
                            <small>
                                Rating saves this answer and{' '}
                                {current === a.items.length - 1
                                    ? 'finishes your test.'
                                    : 'opens the next question.'}
                            </small>
                        </>
                    )}
                </div>
            ) : !items.length ? (
                <>
                    <h2>Build your first test</h2>
                    <p>
                        Finish a session, rate a recall or attempt a practice question. This test draws only
                        from the last seven days.
                    </p>
                    <button className="secondary" onClick={close}>
                        Back to planner
                    </button>
                </>
            ) : (
                <>
                    <small>
                        <CalendarCheck /> Last seven days · About {items.length * 3} min
                    </small>
                    <h2>
                        {items.length} {items.length === 1 ? 'question' : 'questions'} from your studies
                    </h2>
                    {items.map((x, i) => (
                        <p key={i}>
                            {i + 1}. {label(x.topic)}
                        </p>
                    ))}
                    <div className="row wrap">
                        <button className="primary" onClick={() => begin(items)}>
                            Start test <ArrowRight />
                        </button>
                        <button className="secondary" aria-pressed={custom} onClick={() => ask(!custom)}>
                            New questions with AI
                        </button>
                    </div>
                    {custom && (
                        <>
                            <p>
                                Send these exercise prompts and checks, including any corrections, for a fresh
                                variation. Your written answers stay private.
                            </p>
                            <PromptBox
                                prompt={weeklyPrompt(items)}
                                coach
                                buttonLabel="Generate weekly test"
                                renderReply={(raw) => {
                                    const questions = variations(items, raw);
                                    return questions ? (
                                        <button className="primary" onClick={() => begin(questions)}>
                                            Start AI test <ArrowRight />
                                        </button>
                                    ) : (
                                        <p role="alert">
                                            Couldn’t read the new questions. The original test is still
                                            available.
                                        </p>
                                    );
                                }}
                            />
                        </>
                    )}
                </>
            )}
        </Modal>
    );
}
