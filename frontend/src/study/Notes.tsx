// A subject's notes as one long read. Recall hides them, so they are remembered before they are seen.
import { useState } from 'react';
import { localToday } from '../day';
import { sync } from './Connection';
import { Glyph } from './Glyph';
import { FeedbackText, Spans } from './PlanConnection';
import { mcqLines } from './practice';
import { Note, cue, held, recalled, returns, subjectNotes } from './memory';
import { State, Subject, Topic, brief, ordinal, pages } from './model';

export function NoteBody({ note: n }: { note: Note }) {
    const long = !n.question && n.text.length > 500;
    const [open, setOpen] = useState(false);
    if (n.question)
        return (
            <div className="note">
                <p className="noteAsk">{mcqLines(n.title!)}</p>
                <p className="noteAnswer">{n.text}</p>
                {n.more &&
                    (open ? (
                        <FeedbackText text={n.more} />
                    ) : (
                        <button className="noteMore" onClick={() => setOpen(true)}>
                            Why
                        </button>
                    ))}
            </div>
        );
    if (!n.title)
        return (
            <p className="note">
                <Spans text={n.text} />
            </p>
        );
    return (
        <div className="note">
            <p className="noteAsk">{n.title}</p>
            <div className={long && !open ? 'noteCut' : undefined}>
                <FeedbackText text={n.text} />
            </div>
            {long && !open && (
                <button className="noteMore" onClick={() => setOpen(true)}>
                    Show all
                </button>
            )}
        </div>
    );
}

function Hidden({ note, show }: { note: Note; show: () => void }) {
    const rest = note.text.length - (note.title ? 0 : cue(note).length);
    return (
        <button className="note noteHidden" aria-label={cue(note) + ' Show'} onClick={show}>
            <span>{note.question ? mcqLines(note.title!) : cue(note)}</span>
            <i />
            {rest > 45 && <i className="short" />}
        </button>
    );
}

// One chapter's notes. With Recall on, each stays hidden until it is tapped, then the chapter is marked.
export function ChapterNotesText({
    s,
    day,
    topic: t,
    notes,
    recall,
    heading = false,
}: {
    s: State;
    day: string;
    topic: Topic;
    notes: Note[];
    recall: boolean;
    heading?: boolean;
}) {
    const [shown, setShown] = useState<ReadonlySet<string>>(new Set());
    const [marked, setMarked] = useState(false);
    const open = !recall || marked;
    const back = marked ? held(s, t.subject, day).find((h) => h.topic.id === t.id)?.due : undefined;
    function mark(all: boolean) {
        sync.update(recalled(sync.snapshot().s, t, localToday(), all));
        setMarked(true);
    }
    return (
        <section className="notesText">
            {heading && (
                <header>
                    <small>{chapterLine(t)}</small>
                    <h2>{brief(t)}</h2>
                </header>
            )}
            {notes.map((n) =>
                open || shown.has(n.id) ? (
                    <NoteBody key={n.id} note={n} />
                ) : (
                    <Hidden key={n.id} note={n} show={() => setShown(new Set([...shown, n.id]))} />
                ),
            )}
            {!open && notes.every((n) => shown.has(n.id)) && (
                <div className="recallMark">
                    <button onClick={() => mark(false)}>Missed some</button>
                    <button className="had" onClick={() => mark(true)}>
                        Had it all
                    </button>
                </div>
            )}
            {recall && marked && (
                <p className="recallDone" role="note">
                    <Glyph name="done" /> {back ? 'Comes back ' + returns(back, day) : 'Saved'}
                </p>
            )}
        </section>
    );
}
export const chapterLine = (t: Topic) =>
    [ordinal(t) && 'Chapter ' + ordinal(t), pages(t)].filter(Boolean).join(' · ');
export function RecallToggle({ on, set }: { on: boolean; set: (on: boolean) => void }) {
    return (
        <button className="recallToggle" aria-pressed={on} onClick={() => set(!on)}>
            Recall
        </button>
    );
}

export function Notes({
    s,
    day,
    subject,
    back,
}: {
    s: State;
    day: string;
    subject: Subject;
    back: () => void;
}) {
    const [recall, setRecall] = useState(false);
    const groups = subjectNotes(s, subject);
    return (
        <div className="plainPage">
            <div className="pageBar">
                <div className="pageBarRow">
                    <button className="icon" aria-label="Back" onClick={back}>
                        <Glyph name="back" />
                    </button>
                    <h1>Notes</h1>
                    {groups.length > 0 && <RecallToggle on={recall} set={setRecall} />}
                </div>
            </div>
            {!groups.length && <p className="none">No notes yet. The lines you save while studying will show here.</p>}
            {groups.map(({ topic, notes }) => (
                <ChapterNotesText
                    key={topic.id + recall} // turning Recall on or off starts the chapter again
                    heading
                    {...{ s, day, topic, notes, recall }}
                />
            ))}
        </div>
    );
}
