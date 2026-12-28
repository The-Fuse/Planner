import { useState } from 'react';
import { label, State, TestItem, tone } from './model';
import { markTest, variations, weak, weeklyItems, weeklyPrompt } from './learning';
import { Modal } from './Session';
import { PromptBox, Tutor } from './Tutor';
import { SaveNote } from './Lab';
import { sync } from './Connection';
import { Glyph } from './Glyph';
import './library.css';

export function WeeklyTest({
    s,
    day,
    close,
}: {
    s: State;
    day: string;
    close: () => void;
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
          <div className="weekTest">
            {showResult && a ? (
                <>
                    <div className="figure">
                        <strong>
                            {independent}
                            <span> / {a.items.length}</span>
                        </strong>
                        <span className="coord">Explained independently · self-assessment</span>
                    </div>
                    <p>Your corrections are in the notes of each chapter. Past tests are under the three dots in Subjects.</p>
                    {a.items
                        .filter((i) => i.rating && weak(i.rating))
                        .map((x, i) => (
                            <div key={i} className="margin">
                                <span className="coord">{label(x.topic)}</span>
                                <p>{x.correction || x.question}</p>
                            </div>
                        ))}
                    <button className="primary" onClick={close}>
                        Done
                    </button>
                </>
            ) : q ? (
                <div key={current}>
                    <span className="coord">
                        {current + 1} / {a.items.length} · {label(q.topic)}
                    </span>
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
                            Check answer <Glyph name="next" />
                        </button>
                    ) : (
                        <>
                            <div className="margin">
                                <span className="coord">Check against your source</span>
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
                            <h3 className="coord">How did you manage?</h3>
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
                            <small className="hint">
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
                    <span className="coord">Last seven days · about {items.length * 3} min</span>
                    <h2>
                        {items.length} {items.length === 1 ? 'question' : 'questions'} from your studies
                    </h2>
                    <ol className="testList">
                        {items.map((x, i) => (
                            <li key={i} className={tone(x.topic.subject)}>
                                <span className="coord">{String(i + 1).padStart(2, '0')}</span>
                                {label(x.topic)}
                            </li>
                        ))}
                    </ol>
                    <div className="row wrap">
                        <button className="primary" onClick={() => begin(items)}>
                            Start test <Glyph name="next" />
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
                                        <button className="secondary" onClick={() => begin(questions)}>
                                            Start AI test <Glyph name="next" />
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
          </div>
        </Modal>
    );
}
