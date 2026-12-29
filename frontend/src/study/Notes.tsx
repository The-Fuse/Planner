// A subject's notes as one long read. Recall hides them, so they are remembered before they are seen.
import { MouseEvent, useState } from 'react';
import { localToday } from '../day';
import { sync } from './Connection';
import { Drawn } from './Explain';
import { Glyph } from './Glyph';
import { FeedbackText, Spans } from './PlanConnection';
import { mcqLines } from './practice';
import { Note, cue, held, recalled, returns, subjectNotes, withoutNote } from './memory';
import { explanationText, loadExplanation, parseExplanation } from './picture';
import { State, Subject, Topic, brief, ordinal, pages } from './model';

// An idea is shown as it was drawn. One saved before notes kept the drawing uses this device's copy, if it is the same.
function ideaOf(n: Note, topic: Topic) {
    if (n.idea) return parseExplanation(n.idea);
    const kept = n.title && !n.question ? loadExplanation(topic, n.title) : undefined;
    return kept && explanationText(kept) === n.text ? kept : undefined;
}
export function NoteBody({ note: n, topic }: { note: Note; topic: Topic }) {
    const [open, setOpen] = useState(false);
    const idea = ideaOf(n, topic);
    if (idea)
        return (
            <article className="note noteIdea">
                <p className="noteAsk">{n.title}</p>
                <Drawn value={idea} />
            </article>
        );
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
        return /^\s*([-•*#]+|\d+[.)])\s/m.test(n.text) ? (
            <div className="note">
                <FeedbackText text={n.text} />
            </div>
        ) : (
            <p className="note">
                <Spans text={n.text} />
            </p>
        );
    return (
        <div className="note">
            <p className="noteAsk">{n.title}</p>
            <FeedbackText text={n.text} />
        </div>
    );
}

// Tapping a note offers to delete it. With a mouse, a bin also shows beside the one pointed at.
function Kept({ note, topic, fixed }: { note: Note; topic: Topic; fixed: boolean }) {
    const [asking, ask] = useState(false);
    if (fixed) return <NoteBody note={note} topic={topic} />;
    function tap(e: MouseEvent) {
        if (!(e.target as Element).closest('button') && !document.getSelection()?.toString()) ask(!asking);
    }
    return (
        <div className="noteItem" onClick={tap}>
            <NoteBody note={note} topic={topic} />
            <button className="noteBin" aria-label="Delete note" title="Delete note" onClick={() => ask(!asking)}>
                <Glyph name="bin" />
            </button>
            {asking && (
                <div className="noteAct">
                    <button className="cut" onClick={() => sync.update(withoutNote(sync.snapshot().s, topic, note.id))}>
                        <Glyph name="bin" /> Delete
                    </button>
                    <button onClick={() => ask(false)}>Keep</button>
                </div>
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
                    {ordinal(t) && <small>Chapter {ordinal(t)}</small>}
                    <h2>{brief(t)}</h2>
                </header>
            )}
            {notes.map((n) =>
                open || shown.has(n.id) ? (
                    <Kept key={n.id + n.text} note={n} topic={t} fixed={recall} />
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
        <button
            className="recallToggle recallIcon"
            aria-pressed={on}
            aria-label="Recall"
            title={on ? 'Show the notes' : 'Hide the notes and recall them'}
            onClick={() => set(!on)}
        >
            <Glyph name={on ? 'hidden' : 'recall'} />
        </button>
    );
}

// Every note in a book, chapter by chapter.
export function Notes({ s, day, subject, recall }: { s: State; day: string; subject: Subject; recall: boolean }) {
    const groups = subjectNotes(s, subject);
    if (!groups.length) return <p className="none">No notes yet. The lines you save while studying will show here.</p>;
    return (
        <>
            {groups.map(({ topic, notes }) => (
                <ChapterNotesText
                    key={topic.id + recall} // turning Recall on or off starts the chapter again
                    heading
                    {...{ s, day, topic, notes, recall }}
                />
            ))}
        </>
    );
}
