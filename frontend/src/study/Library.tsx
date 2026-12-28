import { FeedbackText, localPlanner, PlanConnection } from './PlanConnection';
import { download } from './sync';
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import {
    Sparkles,
    RotateCcw,
    BookOpen,
    ChevronRight,
    Play,
    Download,
    ExternalLink,
    Search,
    Upload,
} from 'lucide-react';
import {
    cardId,
    State,
    Update,
    Topic,
    Subject,
    shortcuts,
    findChapters,
    subjects,
    names,
    pages,
    parseIndex,
    position,
    schema,
    reviews,
    label,
    Entry,
} from './model';
import { Modal } from './Session';
import { exercise } from './exam';
import { papers, syllabus } from './questions';

type Shared = { s: State; update: Update; close: () => void };
export function IndexEditor({ s, update, close }: Shared) {
    const [title, setTitle] = useState(s.geoTitle);
    const [input, setInput] = useState(
        s.geo.map((t) => [t.chapter, t.start + '–' + t.end, t.hardness].join(' | ')).join('\n'),
    );
    const [error, setError] = useState('');
    return (
        <Modal title="Geography book index" close={close}>
            <p>
                Add one chapter per line. Enter its name, page range and optionally a difficulty from 1 to 5.
                This replaces the practice list in your rotation.
            </p>
            <label>
                Book name
                <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label>
                Chapters
                <textarea
                    rows={8}
                    placeholder={'1. Chapter title | 1–12 | 2\n2. Another chapter | 13–28 | 3'}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                />
            </label>
            {error && <p role="alert">{error}</p>}
            <button
                className="primary"
                disabled={!input.trim() || !title.trim()}
                onClick={() => {
                    try {
                        const geo = parseIndex(input);
                        const matches = (t: Topic) =>
                            t.subject !== 'Geography' ||
                            geo.some(
                                (x) => x.chapter === t.chapter && x.start === t.start && x.end === t.end,
                            );
                        if (s.drafts.some((d) => !matches(d.topic)))
                            throw new Error(
                                'Finish the open Geography session before replacing its chapter.',
                            );
                        update({
                            geo,
                            geoTitle: title.trim(),
                            selected: s.selected && matches(s.selected) ? s.selected : null,
                        });
                        close();
                    } catch (e) {
                        setError((e as Error).message);
                    }
                }}
            >
                Save index
            </button>
        </Modal>
    );
}
export function Books({
    s,
    choose,
    review,
    start,
    ask,
    focusSearch,
}: {
    s: State;
    choose: (topic: Topic) => void;
    review: (topic: Topic) => void;
    start?: (topic: Topic) => void;
    ask: (t: Topic) => void;
    focusSearch: boolean;
}) {
    const [filter, setFilter] = useState<Subject | ''>('');
    const [q, setQ] = useState('');
    const query = q.trim();
    const rows = query || filter ? findChapters(s, query, filter || undefined) : shortcuts(s);
    return (
        <>
            <section className="panel catalog">
                <div className="catalogTools">
                    <div className="search">
                        <Search />
                        <input
                            autoFocus={focusSearch}
                            type="search"
                            aria-label="Search chapters"
                            placeholder={filter ? 'Search chapters' : 'Search across all books'}
                            value={q}
                            onChange={(e) => setQ(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && rows[0] && !e.nativeEvent.isComposing)
                                    (start ?? choose)(rows[0]);
                            }}
                        />
                    </div>
                    {filter && (
                        <select
                            aria-label="Browse a subject"
                            value={filter}
                            onChange={(e) => {
                                setFilter(e.target.value as Subject | '');
                                setQ('');
                            }}
                        >
                            <option value="">All books</option>
                            {subjects.map((x) => (
                                <option key={x} value={x}>
                                    {names[x]}
                                </option>
                            ))}
                        </select>
                    )}
                </div>
                {filter === 'Geography' && <small>{s.geo.length ? s.geoTitle : 'Practice topics'}</small>}
                {!query && !filter && <h2>Continue &amp; up next</h2>}
                {rows.map((t) => {
                    const p = position(s, t);
                    const draft = s.drafts.find((d) => d.topic.id === t.id);
                    return (
                        <div key={t.id} className="chapterRow">
                            <button className="chapterTitle" onClick={() => choose(t)} title="Show on Today">
                                <span>{filter ? t.chapter : label(t)}</span>
                                <small>
                                    {!filter && names[t.subject] + ' · '}
                                    {pages(t)}
                                    {draft
                                        ? ' · Draft' +
                                          (draft.from && draft.from !== t.start ? ' at p. ' + draft.from : '')
                                        : p > t.end
                                          ? ' · Studied'
                                          : p > t.start
                                            ? ' · Continue at p. ' + p
                                            : ''}
                                </small>
                            </button>
                            <button
                                className="icon aiIcon"
                                title="AI study guide"
                                aria-label={'AI study guide · ' + label(t)}
                                onClick={() => ask(t)}
                            >
                                <Sparkles />
                            </button>
                            <button
                                className="icon"
                                title="Quick recall"
                                onClick={() => review(t)}
                                aria-label={'Recall ' + label(t)}
                            >
                                <RotateCcw />
                            </button>
                            {start && (
                                <button
                                    className="icon"
                                    title={draft ? 'Resume session' : 'Start session'}
                                    aria-label={(draft ? 'Resume ' : 'Start ') + label(t)}
                                    onClick={() => start(t)}
                                >
                                    <Play />
                                </button>
                            )}
                        </div>
                    );
                })}
                {!rows.length && <p>No chapters found. Try another title or subject.</p>}
                {!filter && !query && (
                    <>
                        <h2>Browse by subject</h2>
                        <div className="shelf">
                            {subjects.map((x) => (
                                <button key={x} onClick={() => setFilter(x)}>
                                    {names[x]}
                                    <ChevronRight />
                                </button>
                            ))}
                        </div>
                    </>
                )}
            </section>
            <div className="actions">
                <a className="link" href={syllabus} target="_blank" rel="noreferrer">
                    UPSC syllabus <ExternalLink />
                </a>
                <a className="link" href={papers} target="_blank" rel="noreferrer">
                    Previous papers <ExternalLink />
                </a>
            </div>
        </>
    );
}
export const scores = { again: 'Blank', hard: 'With help', good: 'On my own', easy: 'Could teach' };
export function Journal({
    s,
    review,
    update,
}: {
    s: State;
    update: Update;
    review: (t: Topic, id?: string, timed?: boolean) => void;
}) {
    const [q, setQ] = useState('');
    const [undo, setUndo] = useState(false);
    const clips = s.notes.filter((n) =>
        [n.title, n.text, n.topic.subject, n.topic.chapter]
            .join(' ')
            .toLowerCase()
            .includes(q.trim().toLowerCase()),
    );
    const rows = s.journal
        .slice()
        .reverse()
        .filter((e) =>
            [
                e.date,
                e.topic.subject,
                e.topic.chapter,
                e.note,
                e.recall,
                e.answer,
                e.correction,
                e.question,
                e.aiFocus,
                e.recallProbe,
                e.writingProbe,
            ]
                .join(' ')
                .toLowerCase()
                .includes(q.toLowerCase()),
        );
    return (
        <section className="panel library">
            <div className="row between wrap">
                <h2>Study notes</h2>
                <div className="search">
                    <Search />
                    <input
                        type="search"
                        aria-label="Search notes"
                        value={q}
                        placeholder="Search notes"
                        onChange={(e) => setQ(e.target.value)}
                    />
                </div>
            </div>
            {clips.map((n, i) => (
                <details key={'clip-' + i + n.title}>
                    <summary>
                        {n.title}{' '}
                        <small>
                            {label(n.topic)} · {format(parseISO(n.date), 'd MMM yyyy')}
                        </small>
                    </summary>
                    <FeedbackText text={n.text} />
                </details>
            ))}
            {!rows.length && !clips.length && (
                <p>
                    {q
                        ? 'No matches.'
                        : 'Your explanations, practice answers and corrections will appear here after you rate your recall.'}
                </p>
            )}
            {rows.map((e, i) => (
                <details key={i + e.topic.id}>
                    <summary>
                        {label(e.topic)}{' '}
                        <small>
                            {format(parseISO(e.date), 'd MMM yyyy')} ·{' '}
                            {e.weekly
                                ? 'Weekly test'
                                : e.practice
                                  ? 'Timed answer'
                                  : e.quick
                                    ? 'Quick revision'
                                    : e.topic.starter
                                      ? 'Practice'
                                      : 'pp. ' + e.from + '–' + e.through}{' '}
                            · {scores[e.rating]}
                        </small>
                        {e.correction && <span className="takeaway">{e.correction}</span>}
                    </summary>
                    <EntryText entry={e} />
                    <div className="row wrap">
                        {!e.bankId && (
                            <button className="secondary" onClick={() => review(e.topic, cardId(e))}>
                                Try again
                            </button>
                        )}
                        {!e.weekly && e === s.journal.at(-1) && (
                            <button className="link" onClick={() => setUndo(true)}>
                                Undo last entry
                            </button>
                        )}
                    </div>
                    {undo && e === s.journal.at(-1) && (
                        <div className="callout">
                            Remove this entry and its review rating? This will also remove the saved text.
                            <div className="actions">
                                <button onClick={() => setUndo(false)}>Cancel</button>
                                <button
                                    className="secondary"
                                    onClick={() => {
                                        update({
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
        </section>
    );
}
export function EntryText({ entry: e }: { entry: Entry }) {
    return (
        <>
            {[
                e.note,
                e.question,
                e.recallProbe,
                e.recall,
                e.quick || !e.answer ? null : exercise(e.topic, e.from, e.question).apply,
                e.writingProbe,
                e.answer,
                e.correction,
            ].map(
                (text, i) =>
                    text && (
                        <div key={i}>
                            <h3>
                                {
                                    [
                                        'Notes',
                                        'Question',
                                        'Recall prompt',
                                        'Recall',
                                        'Application',
                                        'Writing prompt',
                                        'Answer',
                                        'Correction',
                                    ][i]
                                }
                            </h3>
                            <FeedbackText text={text} />
                        </div>
                    ),
            )}
        </>
    );
}
export function ReviewList({
    s,
    day,
    review,
}: {
    s: State;
    day: string;
    review: (t: Topic, id?: string, timed?: boolean) => void;
}) {
    const rows = reviews(s);
    return (
        <section className="panel library">
            {s.reviewDrafts.length > 0 && (
                <>
                    <h2>Continue practising</h2>
                    {s.reviewDrafts.map((d) => (
                        <button
                            className="item"
                            key={d.key}
                            onClick={() => review(d.topic, cardId(d), d.practice)}
                        >
                            <div className="grow">
                                <h3>{label(d.topic)}</h3>
                                <small>{d.practice ? 'Timed answer' : 'Recall'} · Draft</small>
                            </div>
                            <ChevronRight />
                        </button>
                    ))}
                    <hr />
                </>
            )}
            {rows.length > 0 && <h2>Recall schedule</h2>}
            {rows.map(({ entry: e, state }) => (
                <button key={cardId(e)} className="item" onClick={() => review(e.topic, cardId(e))}>
                    <div className="grow">
                        <h3>{label(e.topic)}</h3>
                        <small>
                            {e.topic.subject}
                            {!e.topic.starter && ' · p. ' + e.from} · {scores[e.rating]}
                        </small>
                    </div>
                    <small>{state.due <= day ? 'Ready now' : format(parseISO(state.due), 'd MMM')}</small>
                    <ChevronRight />
                </button>
            ))}
        </section>
    );
}
export function Settings({ s, update, close }: Shared) {
    const [name, setName] = useState(s.name);
    const [weekday, work] = useState(s.weekday);
    const [weekend, off] = useState(s.weekend);
    const [rotation, setRotation] = useState(s.rotation);
    const [err, setErr] = useState('');
    const [restore, setRestore] = useState<State | null>(null);
    return (
        <Modal title="Study preferences" close={close}>
            {localPlanner() && (
                <details className="extra connection">
                    <summary>ChatGPT tutor</summary>
                    <PlanConnection />
                </details>
            )}
            <label>
                First name
                <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            </label>
            <div className="row">
                {[weekday, weekend].map((n, i) => (
                    <label className="grow" key={i}>
                        {i ? 'Weekend' : 'Weekday'} focus
                        <select value={n} onChange={(e) => (i ? off : work)(Number(e.target.value))}>
                            {[0, 15, 30, 45, 60, 90, 120, 150, 180].map((x) => (
                                <option key={x} value={x}>
                                    {x ? x + ' minutes' : 'Rest'}
                                </option>
                            ))}
                        </select>
                    </label>
                ))}
            </div>
            <h3>Subject rotation</h3>
            <p>Each focus session moves the rotation forward. Days off leave it in place.</p>
            <div className="tabs">
                {['Both subjects', 'Philosophy only', 'Geography only'].map((text, i) => {
                    const options: Subject[][] = [
                        ['Western Philosophy', 'Geography', 'Indian Philosophy', 'Geography'],
                        ['Western Philosophy', 'Indian Philosophy'],
                        ['Geography'],
                    ];
                    return (
                        <button
                            key={i}
                            aria-pressed={rotation.join() === options[i].join()}
                            onClick={() => setRotation(options[i])}
                        >
                            {text}
                        </button>
                    );
                })}
            </div>
            <button
                className="primary"
                disabled={!name.trim()}
                onClick={() => {
                    update({
                        name: name.trim(),
                        weekday,
                        weekend,
                        rotation,
                        turn: rotation === s.rotation ? s.turn : 0,
                    });
                    close();
                }}
            >
                Save preferences
            </button>
            <hr />
            <h3>Study data</h3>
            <p>Your planner syncs with the database. Export a private backup at any time.</p>
            <div className="row wrap">
                <button className="secondary" onClick={() => download(s)}>
                    <Download /> Export
                </button>
                <label className="secondary">
                    <Upload /> Restore
                    <input
                        type="file"
                        accept=".json"
                        className="file"
                        onChange={async (e) => {
                            const file = e.currentTarget.files?.[0];
                            if (!file) return;
                            setRestore(null);
                            try {
                                setRestore(schema.parse(JSON.parse(await file.text())));
                                setErr('');
                            } catch {
                                setErr('Choose a valid study plan backup.');
                            }
                        }}
                    />
                </label>
            </div>
            {err && <p role="alert">{err}</p>}
            {restore && (
                <div className="callout">
                    Replace the synced plan on all devices with {restore.journal.length} entries from the
                    backup?
                    <div className="actions">
                        <button onClick={() => setRestore(null)}>Cancel</button>
                        <button
                            className="secondary"
                            onClick={() => {
                                update(restore);
                                close();
                            }}
                        >
                            Replace data
                        </button>
                    </div>
                </div>
            )}
            <hr />
            <a className="link" href="?classic" target="_blank" rel="noreferrer">
                <BookOpen /> Open previous planner & history <ExternalLink />
            </a>
        </Modal>
    );
}
