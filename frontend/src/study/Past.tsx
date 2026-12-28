// What was done before, out of the way until it is wanted: a chapter's earlier work, and the weekly tests.
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { sync } from './Connection';
import { Glyph } from './Glyph';
import { FeedbackText } from './PlanConnection';
import { Modal } from './Session';
import { exercise } from './exam';
import { weak } from './learning';
import { Assessment, Entry, State, Topic, cardId } from './model';
import './library.css';

const kind = (e: Entry) =>
    e.weekly
        ? 'Weekly test'
        : e.fromNotes
          ? 'Notes recalled'
          : e.practice
            ? 'Mains answer'
            : e.quick
              ? 'Revision'
              : e.topic.starter
                ? 'Study'
                : 'Pages ' + e.from + '–' + e.through;
function EntryText({ entry: e }: { entry: Entry }) {
    const parts: [string, string | undefined][] = [
        ['Notes', e.note],
        ['Question', e.question],
        ['Recall prompt', e.recallProbe],
        ['Recall', e.recall],
        ['Application', e.quick || !e.answer || !e.recall ? '' : exercise(e.topic, e.from, e.question).apply],
        ['Writing prompt', e.writingProbe],
        ['Answer', e.answer],
        ['Short note', e.correction],
    ];
    return (
        <>
            {parts.map(
                ([name, text]) =>
                    text && (
                        <div key={name}>
                            <h3>{name}</h3>
                            <FeedbackText text={text} />
                        </div>
                    ),
            )}
        </>
    );
}
export function PastWork({
    s,
    topic,
    close,
    again,
    open,
}: {
    s: State;
    topic: Topic;
    close: () => void;
    again: (id: string) => void;
    open: (id: string) => void;
}) {
    const [undo, setUndo] = useState(false);
    const last = s.journal.at(-1);
    const rows = s.journal.filter((e) => e.topic.id === topic.id).reverse();
    const answers = s.cards.filter((c) => c.kind === 'paper' && c.topic.id === topic.id);
    return (
        <Modal title="Past work" close={close}>
            <div className="library past">
                {answers.map((c) => (
                    <button
                        key={c.id}
                        className="item"
                        onClick={() => {
                            close();
                            open(c.id);
                        }}
                    >
                        <span className="grow">
                            {c.original?.trim() || c.question}
                            <small>Past paper</small>
                        </span>
                        <Glyph name="open" />
                    </button>
                ))}
                {rows.map((e, i) => (
                    <details key={rows.length - i}>
                        <summary>
                            <span className="grow">
                                {kind(e)}
                                <small>
                                    {format(parseISO(e.date), 'd MMM yyyy')} · {weak(e.rating) ? 'Missed it' : 'Got it'}
                                </small>
                            </span>
                            <Glyph name="down" />
                        </summary>
                        <EntryText entry={e} />
                        <div className="entryActions">
                            {!e.bankId && !e.fromNotes && (
                                <button
                                    className="link"
                                    onClick={() => {
                                        close();
                                        again(cardId(e));
                                    }}
                                >
                                    <Glyph name="review" /> Try again
                                </button>
                            )}
                            {!e.weekly && e === last && (
                                <button className="link" onClick={() => setUndo(true)}>
                                    <Glyph name="undo" /> Undo last entry
                                </button>
                            )}
                        </div>
                        {undo && e === last && (
                            <div className="margin">
                                Remove this entry and its review date? Its saved text goes too.
                                <div className="actions">
                                    <button className="link" onClick={() => setUndo(false)}>
                                        Cancel
                                    </button>
                                    <button
                                        className="secondary"
                                        onClick={() => {
                                            sync.update({
                                                journal: s.journal.slice(0, -1),
                                                turn: (e.turnBefore ?? s.turn) % s.rotation.length,
                                            });
                                            setUndo(false);
                                        }}
                                    >
                                        Remove entry
                                    </button>
                                </div>
                            </div>
                        )}
                    </details>
                ))}
                {!rows.length && !answers.length && <p className="none">Nothing here any more.</p>}
            </div>
        </Modal>
    );
}
export function PastTests({ tests, close }: { tests: Assessment[]; close: () => void }) {
    return (
        <Modal title="Past weekly tests" close={close}>
            <div className="library past">
                {tests.map((a, i) => (
                    <details key={a.started + i}>
                        <summary>
                            <span className="grow">
                                {format(parseISO(a.started), 'd MMM yyyy')}
                                <small>
                                    {a.items.filter((q) => q.rating && !weak(q.rating)).length} of {a.items.length} on
                                    my own
                                </small>
                            </span>
                            <Glyph name="down" />
                        </summary>
                        {a.items.map((q, j) => (
                            <div key={j}>
                                <h3>{q.question}</h3>
                                <p className="writing">{q.answer}</p>
                                {q.correction && <p>{q.correction}</p>}
                            </div>
                        ))}
                    </details>
                ))}
            </div>
        </Modal>
    );
}
