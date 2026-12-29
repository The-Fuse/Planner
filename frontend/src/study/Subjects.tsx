// Every subject is a poster under its exam paper. Inside one: the next step, then its chapters, notes and mistakes.
import { ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { sync } from './Connection';
import { Cover } from './Cover';
import { Glyph } from './Glyph';
import { Modal } from './Session';
import { Mistakes } from './Mistakes';
import { PastTests, PastWork } from './Past';
import { BookRows, Chapters, FreshnessStrip } from './Chapters';
import { ChapterNotesText, Notes, RecallToggle, chapterLine } from './Notes';
import { Held, chapterNotes, held, mistakes, subjectNotes } from './memory';
import { unfinished } from './learning';
import { mcqTitle } from './practice';
import { papers, syllabus } from './questions';
import {
    PracticeCard,
    ReviewDraft,
    State,
    Subject,
    Topic,
    book,
    brief,
    charted,
    examPapers,
    findChapters,
    label,
    names,
    pages,
    clock,
    bookDates,
    pickQuick,
    reviseMinutes,
    revisionQueue,
    position,
    revisable,
    suggest,
} from './model';
import { useWide } from './wide';
import './subjects.css';
import './memory.css';

export type Actions = {
    choose: (topic: Topic) => void; // make it today's chapter
    start?: (topic: Topic) => void; // read it now
    revise: (topic: Topic) => void;
    again: (topic: Topic, id: string) => void; // one earlier question
    resume: (draft: ReviewDraft) => void;
    fix: (cards: PracticeCard[], title: string) => void;
    open: (id: string) => void; // a saved past-paper question
};
const range = (t: Topic) => (t.starter ? '' : t.start + '–' + t.end);
const chapters = (n: number) => n + (n === 1 ? ' chapter' : ' chapters');
const threeSteps = (x: Subject) => (revisable as readonly Subject[]).includes(x);
const reviseTime = (t: Topic) => clock(threeSteps(t.subject) ? reviseMinutes(t) : 10);

type Door = 'Chapters' | 'Notes' | 'Mistakes';
type Panel = Door | 'Chapter';
// Left to right. Chapters keeps the far right, with the chapter opened from it beside it.
const places: Panel[] = ['Notes', 'Mistakes', 'Chapter', 'Chapters'];

// The day a book is due to end, as the calendar has it.
const endDate = (iso: string, short = false) => format(parseISO(iso), short ? 'd MMM' : 'd MMMM');
function Poster({
    s,
    subject,
    day,
    ends,
    open,
}: {
    s: State;
    subject: Subject;
    day: string;
    ends?: string;
    open: () => void;
}) {
    const done = charted(s, subject);
    const total = book(s, subject).length;
    const word = s.revise.includes(subject) ? 'revised' : 'studied';
    const fading = held(s, subject, day).filter((h) => h.grip === 'fading').length;
    return (
        <button
            className="poster"
            aria-label={
                `${names[subject]}, ${done} of ${chapters(total)} ${word}` +
                (ends ? `, ends ${endDate(ends)}` : '') +
                (fading ? `, ${fading} to revise today` : '')
            }
            onClick={open}
        >
            <Cover subject={subject} />
            {fading > 0 ? (
                <span className="posterDue">{fading}</span>
            ) : (
                done === total && (
                    <span className="posterTick">
                        <Glyph name="done" />
                    </span>
                )
            )}
            <span className="posterText">
                <strong>{names[subject]}</strong>
                <small>
                    {done} / {total}
                </small>
                {ends && <small>Ends {endDate(ends, true)}</small>}
            </span>
            <i className="posterLine">
                <i style={{ width: (done / total) * 100 + '%' }} />
            </i>
        </button>
    );
}

export function Subjects({
    s,
    day,
    searching,
    setSearching,
    editGeo,
    today,
    ...given
}: Actions & {
    s: State;
    day: string;
    searching: boolean;
    setSearching: (on: boolean) => void;
    editGeo: () => void;
    today: { due: number; test: boolean };
}) {
    const { ends, days } = useMemo(() => bookDates(s, day, today), [s, day, today.due, today.test]);
    const actions = { ...given, start: given.start ?? given.choose };
    const [subject, setSubject] = useState<Subject>();
    const [view, setView] = useState<'home' | 'chapters' | 'notes'>('home');
    const [topic, setTopic] = useState<Topic>();
    const [open, setOpen] = useState<Panel[]>([]); // beside the painting on a wide screen, the latest last
    const [picked, pick] = useState<Topic>(); // and the chapter opened from its list
    const wide = useWide();
    const [q, setQ] = useState('');
    const [past, showPast] = useState(false);
    // Going back returns to the same place on the page before.
    const trail = useRef<number[]>([]);
    const land = useRef<number>();
    useLayoutEffect(() => {
        if (land.current === undefined) return;
        window.scrollTo(0, land.current);
        land.current = undefined;
    });
    function into(move: () => void) {
        trail.current.push(window.scrollY);
        land.current = 0;
        move();
    }
    function back(move: () => void) {
        land.current = trail.current.pop() ?? 0;
        move();
    }
    // A chapter found by searching: its own page on a phone, its subject with the chapter open on a wide screen.
    function visit(t: Topic) {
        into(() => {
            if (!wide) return setTopic(t);
            endSearch();
            setSubject(t.subject);
            setView('home');
            setOpen(['Chapters', 'Chapter']);
            pick(t);
        });
    }
    const query = q.trim();
    const found = query ? findChapters(s, query) : [];
    const words = query.toLowerCase().split(/\s+/);
    const inNotes = query
        ? examPapers
              .flatMap(([, list]) => list)
              .flatMap((x) => subjectNotes(s, x))
              .flatMap((c) => c.notes.map((n) => ({ topic: c.topic, text: (n.title ? n.title + ' ' : '') + n.text })))
              .filter((n) => words.every((w) => n.text.toLowerCase().includes(w)))
              .slice(0, 30)
        : [];
    function endSearch() {
        setQ('');
        setSearching(false);
    }
    const tests = s.assessments.filter((a) => !unfinished(a));
    const shelves = (
        <div className="papers">
            {examPapers.map(([paper, list]) => (
                <section key={paper} className={list.length > 1 ? 'of' + list.length : undefined}>
                    <h2>{paper}</h2>
                    <div className="posters">
                        {list.map((x) => (
                            <Poster
                                key={x}
                                s={s}
                                subject={x}
                                day={day}
                                ends={ends[x]}
                                open={() =>
                                    into(() => {
                                        endSearch();
                                        setSubject(x);
                                        setOpen(['Mistakes', 'Notes']); // already open on arrival
                                        pick(undefined);
                                        setView('home');
                                    })
                                }
                            />
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );
    if (topic)
        return (
            <div className="subjects within">
                <ChapterPage
                    key={topic.id}
                    s={s}
                    day={day}
                    topic={topic}
                    back={() => back(() => setTopic(undefined))}
                    {...actions}
                />
            </div>
        );
    if (searching)
        return (
            <div className={'subjects' + (subject ? ' within' : '')}>
                <h1 className="unseen">Subjects</h1>
                <div className="search">
                    <Glyph name="search" />
                    <input
                        autoFocus
                        type="search"
                        aria-label="Search chapters and notes"
                        placeholder="Search chapters and notes"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Escape') endSearch();
                            if (e.key === 'Enter' && found[0] && !e.nativeEvent.isComposing)
                                visit(found[0]);
                        }}
                    />
                    <button className="icon" aria-label="Close search" onClick={endSearch}>
                        <Glyph name="close" />
                    </button>
                </div>
                {!query ? (
                    shelves
                ) : (
                    <>
                        {(found.length > 0 || !inNotes.length) && (
                            <ul className="chapterList card">
                                {found.map((t) => (
                                    <li key={t.id}>
                                        <button className="chapterRow found" onClick={() => visit(t)}>
                                            <span className="thumb">
                                                <Cover subject={t.subject} />
                                            </span>
                                            <span className="grow">
                                                <strong>{label(t)}</strong>
                                                <small>{names[t.subject]}</small>
                                            </span>
                                            <small>{range(t)}</small>
                                        </button>
                                    </li>
                                ))}
                                {!found.length && <li className="none">Nothing found. Try another word.</li>}
                            </ul>
                        )}
                        {inNotes.length > 0 && (
                            <>
                                <h2 className="sectionTitle">In your notes</h2>
                                <ul className="chapterList card">
                                    {inNotes.map((n, i) => (
                                        <li key={i}>
                                            <button
                                                className="chapterRow noteFound"
                                                onClick={() => visit(n.topic)}
                                            >
                                                <span>{n.text}</span>
                                                <small>{label(n.topic)}</small>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                    </>
                )}
            </div>
        );
    const next = subject && decide(s, day, subject, actions);
    if (subject)
        return (
            <div className="subjects within">
                {view === 'chapters' && !wide ? (
                    <Chapters
                        {...{ s, day, subject, days }}
                        rows={held(s, subject, day)}
                        current={next?.where ?? next?.reads}
                        place={
                            <Place
                                subject={subject}
                                small={progressLine(s, subject, ends[subject])}
                                title={names[subject]}
                                back={() => back(() => setView('home'))}
                                backTo={'Back to ' + names[subject]}
                                search={() => setSearching(true)}
                            />
                        }
                        pick={(t) => into(() => setTopic(t))}
                        action={
                            next?.run && next.action
                                ? { label: next.action + (next.reads ? ' reading' : ''), run: next.run }
                                : undefined
                        }
                    />
                ) : view === 'notes' && !wide ? (
                    <Notes s={s} day={day} subject={subject} back={() => back(() => setView('home'))} />
                ) : (
                    <SubjectPage
                        key={subject}
                        s={s}
                        day={day}
                        subject={subject}
                        ends={ends[subject]}
                        back={() => back(() => setSubject(undefined))}
                        show={(x) => into(() => setView(x))}
                        {...{ panels: open, setPanels: setOpen, picked, pick }}
                        search={() => setSearching(true)}
                        editGeo={editGeo}
                        {...actions}
                    />
                )}
            </div>
        );
    return (
        <div className="subjects">
            <div className="subjectsTop">
                <h1>Subjects</h1>
                <button className="icon" aria-label="Search chapters and notes" onClick={() => setSearching(true)}>
                    <Glyph name="search" />
                </button>
                {tests.length > 0 && (
                    <button className="icon" aria-label="Past weekly tests" onClick={() => showPast(true)}>
                        <Glyph name="more" />
                    </button>
                )}
            </div>
            {shelves}
            {past && <PastTests tests={tests} close={() => showPast(false)} />}
        </div>
    );
}

// The painting with its title, and the bar that stays once it has scrolled away.
function Place({
    subject,
    small,
    title,
    back,
    backTo,
    search,
    more,
}: {
    subject: Subject;
    small: string;
    title: string;
    back: () => void;
    backTo: string;
    search?: () => void; // on a phone, only where there is no menu
    more?: () => void;
}) {
    const [passed, setPassed] = useState(false);
    const place = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const watch = new IntersectionObserver(([x]) => setPassed(!x.isIntersecting), {
            rootMargin: '-72px 0px 0px',
        });
        watch.observe(place.current!);
        return () => watch.disconnect();
    }, []);
    return (
        <>
            <div className={'subjectBar' + (passed ? ' solid' : '')}>
                <button className="icon" aria-label={backTo} onClick={back}>
                    <Glyph name="back" />
                </button>
                <strong aria-hidden="true">{title}</strong>
                {search && (
                    <button
                        className={'icon' + (more ? ' wide' : '')}
                        aria-label="Search chapters and notes"
                        onClick={search}
                    >
                        <Glyph name="search" />
                    </button>
                )}
                {more && (
                    <button className="icon" aria-label="More" onClick={more}>
                        <Glyph name="more" />
                    </button>
                )}
            </div>
            <div className="place" ref={place}>
                <Cover subject={subject} />
                <div className="placeText">
                    <small>{small}</small>
                    <h1>{title}</h1>
                </div>
            </div>
        </>
    );
}

// `where` is a chapter to revise, `reads` one to read.
type Next = { title: string; where?: Topic; reads?: Topic; why: string; action?: string; run?: () => void };
// The app decides: finish what was left, then what is fading, then the next chapter.
function decide(
    s: State,
    day: string,
    subject: Subject,
    { start, revise, resume }: Pick<Required<Actions>, 'start' | 'revise' | 'resume'>,
): Next | undefined {
    const rows = held(s, subject, day);
    const revising = s.revise.includes(subject);
    const left = s.reviewDrafts.find((d) => d.topic.subject === subject);
    if (left)
        return {
            title: brief(left.topic),
            where: left.topic,
            why: 'You left this halfway.',
            action: 'Continue',
            run: () => resume(left),
        };
    const fading = rows
        .filter((h) => h.grip === 'fading')
        .sort((a, b) => a.due!.localeCompare(b.due!))[0];
    if (fading)
        return {
            title: brief(fading.topic),
            where: fading.topic,
            why: fading.missed ? 'You missed some of this last time.' : 'You’re starting to forget this one.',
            action: 'Revise · ' + reviseTime(fading.topic),
            run: () => revise(fading.topic),
        };
    const unread = rows.some((h) => position(s, h.topic) <= h.topic.end);
    const reading = s.drafts.some((d) => d.topic.subject === subject);
    if (revising && rows.some((h) => h.grip === 'new')) {
        // The chapter Today would revise next in this book.
        const t = revisionQueue(s, day).find((x) => x.subject === subject) ?? pickQuick(s, subject, day);
        return {
            title: brief(t),
            where: t,
            why: 'You haven’t revised this one yet.',
            action: 'Revise · ' + reviseTime(t),
            run: () => revise(t),
        };
    }
    if (!revising && (unread || reading)) {
        // The chapter Today would offer for this book, so both screens agree on what comes next.
        const t = suggest({ ...s, rotation: [subject], turn: 0 });
        const at = position(s, t);
        const begun = s.drafts.some((d) => d.topic.id === t.id);
        return {
            title: brief(t),
            reads: t,
            why: t.starter
                ? 'Next to study.'
                : at > t.start && at <= t.end
                  ? 'You’re on page ' + at + '.'
                  : 'Next in the book, ' + pages(t) + '.',
            action: begun || (at > t.start && at <= t.end) ? 'Continue' : 'Start',
            run: () => start(t),
        };
    }
    if (threeSteps(subject) && !revising) return;
    const soon = rows.filter((h) => h.due).sort((a, b) => a.due!.localeCompare(b.due!))[0];
    return {
        title: 'All fresh',
        why: soon ? `${brief(soon.topic)} comes back on ${format(parseISO(soon.due!), 'd MMM')}.` : '',
    };
}
const progressLine = (s: State, subject: Subject, ends?: string) =>
    `${charted(s, subject)} of ${chapters(book(s, subject).length)} ${s.revise.includes(subject) ? 'revised' : 'done'}` +
    (ends ? ' · ends ' + endDate(ends) : '');
function SubjectPage({
    s,
    day,
    subject,
    ends,
    back,
    show,
    panels,
    setPanels,
    picked,
    pick,
    search,
    start,
    revise,
    resume,
    fix,
    editGeo,
    ...others
}: Required<Actions> & {
    s: State;
    day: string;
    subject: Subject;
    ends?: string;
    back: () => void;
    show: (view: 'chapters' | 'notes') => void;
    panels: Panel[];
    setPanels: (panels: Panel[]) => void;
    picked?: Topic;
    pick: (topic?: Topic) => void;
    search: () => void;
    editGeo: () => void;
}) {
    const [menu, setMenu] = useState(false);
    const wide = useWide();
    const rows = held(s, subject, day);
    const revising = s.revise.includes(subject);
    const canRevise = threeSteps(subject);
    const count = (grip: Held['grip']) => rows.filter((h) => h.grip === grip).length;
    const notes = subjectNotes(s, subject).reduce((n, c) => n + c.notes.length, 0);
    const missed = mistakes(s, day, subject);
    const setRevise = (on: boolean) =>
        sync.update({ revise: on ? [...s.revise, subject] : s.revise.filter((x) => x !== subject) });

    const next = decide(s, day, subject, { start, revise, resume });
    const row = (title: string, n: number, open: () => void) => (
        <button
            className="partRow"
            disabled={!n}
            onClick={open}
        >
            <span className="grow">{title}</span>
            <small>{n || 'None yet'}</small>
            {n > 0 && <Glyph name="open" />}
        </button>
    );
    return (
        <div className="subject">
            <Place
                subject={subject}
                small={progressLine(s, subject, ends)}
                title={names[subject]}
                back={back}
                backTo="All subjects"
                search={search}
                more={() => setMenu(true)}
            />
            <div className="subjectLists">
                {next ? (
                    <section className="card doNow">
                        <h2>{next.title}</h2>
                        {next.why && <p>{next.why}</p>}
                        {next.where && !next.where.starter && <small className="wide">{chapterLine(next.where)}</small>}
                        {next.action && (
                            <button className="primary" onClick={next.run}>
                                {next.action} <Glyph name="next" />
                            </button>
                        )}
                    </section>
                ) : (
                    <section className="card doNow">
                        <h2>Start revising it?</h2>
                        <p>You’ve finished this book. One chapter comes back each day.</p>
                        <button className="primary" onClick={() => setRevise(true)}>
                            Start revising <Glyph name="next" />
                        </button>
                    </section>
                )}
                {wide ? (
                    <Panels
                        {...{ s, day, subject, rows, missed, panels, setPanels, picked, pick }}
                        next={next?.where?.id}
                        actions={{ start, revise, resume, fix, ...others }}
                    />
                ) : (
                    <section className="card parts">
                        <button className="partRow chaptersPart" onClick={() => show('chapters')}>
                            <span className="partTitle">
                                <span className="grow">Chapters</span>
                                <Glyph name="open" />
                            </span>
                            <FreshnessStrip rows={rows} />
                            <span className="legend">
                                {count('fresh') > 0 && (
                                    <span>
                                        <i className="grip" data-grip="fresh" />
                                        {count('fresh')} fresh
                                    </span>
                            )}
                            {count('fading') > 0 && (
                                <span>
                                    <i className="grip" data-grip="fading" />
                                    {count('fading')} fading
                                </span>
                            )}
                            {count('new') > 0 && (
                                <span>
                                    <i className="grip" data-grip="new" />
                                    {count('new')} {revising ? 'to revise' : 'new'}
                                </span>
                            )}
                        </span>
                    </button>
                    {row('Notes', notes, () => show('notes'))}
                    {row('Mistakes', missed.length, () => fix(missed, names[subject]))}
                </section>
                )}
            </div>
            {menu && (
                <Modal title={names[subject]} under=".subjectBar .icon:last-child" close={() => setMenu(false)}>
                    <div className="subjectMenu">
                        {canRevise && (
                            <button
                                className="reviseSwitch"
                                role="switch"
                                aria-checked={revising}
                                onClick={() => setRevise(!revising)}
                            >
                                <span className="grow">
                                    I’ve finished this book
                                    <small>Adds one chapter to revise each day</small>
                                </span>
                                <i className="track" />
                            </button>
                        )}
                        {subject === 'Geography' && (
                            <button
                                onClick={() => {
                                    setMenu(false);
                                    editGeo();
                                }}
                            >
                                <span className="grow">
                                    {s.geo.length ? 'Edit chapters' : 'Add your own book’s chapters'}
                                </span>
                                <Glyph name="open" />
                            </button>
                        )}
                        <a href={syllabus} target="_blank" rel="noreferrer">
                            <span className="grow">UPSC syllabus</span>
                            <Glyph name="external" />
                        </a>
                        <a href={papers} target="_blank" rel="noreferrer">
                            <span className="grow">Previous papers</span>
                            <Glyph name="external" />
                        </a>
                    </div>
                </Modal>
            )}
        </div>
    );
}

// On a wide screen nothing leaves the page: chapters, notes and mistakes open side by side across it, and a cross puts each away.
function Panels({
    s,
    day,
    subject,
    rows,
    missed,
    next,
    panels,
    setPanels,
    picked,
    pick,
    actions,
}: {
    s: State;
    day: string;
    subject: Subject;
    rows: Held[];
    missed: PracticeCard[];
    next?: string;
    panels: Panel[];
    setPanels: (panels: Panel[]) => void;
    picked?: Topic;
    pick: (topic?: Topic) => void;
    actions: Required<Actions>;
}) {
    const [recall, setRecall] = useState(false);
    const [run, setRun] = useState<PracticeCard[]>(); // fixed when it starts, so an answer never reshuffles it
    const most = useWide(1200) ? 3 : 2; // how many fit side by side; opening one more closes the oldest
    const list = useRef<HTMLDivElement>(null);
    const groups = subjectNotes(s, subject);
    const counts = {
        Chapters: rows.length,
        Notes: groups.reduce((n, g) => n + g.notes.length, 0),
        Mistakes: missed.length,
    };
    const shown = panels.slice(-most);
    function show(x: Panel) {
        const next = [...shown.filter((y) => y !== x), x];
        // A chapter never pushes out the list it was opened from.
        while (next.length > most) next.splice(x === 'Chapter' && next[0] === 'Chapters' ? 1 : 0, 1);
        setPanels(next);
    }
    function hide(x: Panel) {
        if (x === 'Mistakes') setRun(undefined);
        if (x === 'Notes') setRecall(false);
        setPanels(shown.filter((y) => y !== x));
    }
    // Escape closes the last thing opened.
    const close = () => {
        const last = shown[shown.length - 1];
        if (last === 'Mistakes' && run) setRun(undefined);
        else if (last) hide(last);
    };
    const latest = useRef(close);
    latest.current = close;
    useEffect(() => {
        const key = (e: KeyboardEvent) =>
            e.key === 'Escape' && !document.querySelector('dialog:modal') && latest.current();
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    }, []);
    // The list opens at the chapter that comes next, a little below the top.
    useLayoutEffect(() => {
        const at = list.current?.querySelector<HTMLElement>('[aria-current]');
        if (!at) return;
        const box = list.current!;
        box.scrollTop += at.getBoundingClientRect().top - box.getBoundingClientRect().top - 72;
    }, [shown.includes('Chapters')]);
    const cross = (x: Door) => (
        <button className="icon" aria-label={'Close ' + x.toLowerCase()} onClick={() => hide(x)}>
            <Glyph name="close" />
        </button>
    );
    const body: Record<Panel, () => ReactNode> = {
        Chapter: () =>
            picked && (
                <ChapterPage
                    key={picked.id}
                    {...{ s, day, topic: picked, ...actions }}
                    back={() => hide('Chapter')}
                    fix={(cards) => {
                        setRun(cards);
                        show('Mistakes');
                    }}
                    inside
                />
            ),
        Chapters: () => (
            <>
                <header>
                    <h2>Chapters</h2>
                    {cross('Chapters')}
                </header>
                <div className="panelBody" ref={list}>
                    <ul className="bookList">
                        <BookRows
                            rows={rows}
                            current={(shown.includes('Chapter') && picked?.id) || next}
                            pick={(t) => {
                                pick(t);
                                show('Chapter');
                            }}
                        />
                    </ul>
                </div>
            </>
        ),
        Notes: () => (
            <>
                <header>
                    <h2>Notes</h2>
                    {groups.length > 0 && <RecallToggle on={recall} set={setRecall} />}
                    {cross('Notes')}
                </header>
                <div className="panelBody">
                    {groups.map(({ topic, notes }) => (
                        <ChapterNotesText key={topic.id + recall} heading {...{ s, day, topic, notes, recall }} />
                    ))}
                    {!groups.length && <p className="none">The lines you save while studying will show here.</p>}
                </div>
            </>
        ),
        Mistakes: () =>
            run ? (
                <Mistakes inside cards={run} title={names[subject]} close={() => setRun(undefined)} />
            ) : (
                <>
                    <header>
                        <h2>Mistakes</h2>
                        {cross('Mistakes')}
                    </header>
                    <div className="panelBody">
                        <ul className="missedList">
                            {missed.map((c) => (
                                <li key={c.id}>
                                    <button onClick={() => setRun([c])}>
                                        <span className="grow">
                                            {mcqTitle(c.question)}
                                            <small>{label(c.topic)}</small>
                                        </span>
                                        <Glyph name="open" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                        {!missed.length && <p className="none">Questions you get wrong will wait here.</p>}
                    </div>
                    {missed.length > 1 && (
                        <footer>
                            <button className="primary" onClick={() => setRun(missed)}>
                                Go through all {missed.length} <Glyph name="next" />
                            </button>
                        </footer>
                    )}
                </>
            ),
    };
    return (
        <>
            <div className="doors">
                {(['Notes', 'Mistakes', 'Chapters'] as const).map((x) => (
                    <button
                        key={x}
                        aria-pressed={shown.includes(x)}
                        onClick={() => (shown.includes(x) ? hide(x) : show(x))}
                    >
                        {x}
                        <small>{counts[x]}</small>
                    </button>
                ))}
            </div>
            {shown.length > 0 && (
                <div className="panels">
                    {places
                        .filter((x) => shown.includes(x))
                        .map((x) => (
                            <section className="sidePanel" key={x} aria-label={x}>
                                {body[x]()}
                            </section>
                        ))}
                </div>
            )}
        </>
    );
}

function ChapterPage({
    s,
    day,
    topic: t,
    back,
    choose,
    start,
    revise,
    again,
    fix,
    open,
    inside,
}: Required<Actions> & {
    s: State;
    day: string;
    topic: Topic;
    back: () => void;
    inside?: boolean; // in a panel of its subject's page
}) {
    const [menu, setMenu] = useState<'more' | 'past'>();
    const [recall, setRecall] = useState(false);
    const wide = useWide();
    const notes = chapterNotes(s, t);
    const missed = mistakes(s, day, t.subject, t);
    const state = held(s, t.subject, day).find((h) => h.topic.id === t.id);
    const at = position(s, t);
    const draft = s.drafts.some((d) => d.topic.id === t.id);
    const revising = s.revise.includes(t.subject);
    // Revise what has been read, or belongs to a finished book; otherwise read on.
    const canRevise = state?.grip === 'fading' || state?.grip === 'fresh' || revising;
    const lead = canRevise && !(draft && !revising);
    const past =
        s.journal.some((e) => e.topic.id === t.id) || s.cards.some((c) => c.kind === 'paper' && c.topic.id === t.id);
    const read = draft ? 'Continue' : at > t.start ? 'Read on' : 'Start';
    const item = (title: ReactNode, run: () => void) => (
        <button
            onClick={() => {
                setMenu(undefined);
                run();
            }}
        >
            <span className="grow">{title}</span>
            <Glyph name="open" />
        </button>
    );
    return (
        <div className="subject chapter">
            {!wide ? (
                <div className="pageBar chapterBar">
                    <div className="pageBarRow">
                        <button className="icon" aria-label="Back" onClick={back}>
                            <Glyph name="back" />
                        </button>
                        <div className="grow">
                            <h1>{brief(t)}</h1>
                            <small>{chapterLine(t)}</small>
                        </div>
                        {notes.length > 0 && <RecallToggle on={recall} set={setRecall} />}
                        <button className="icon" aria-label="More" onClick={() => setMenu('more')}>
                            <Glyph name="more" />
                        </button>
                    </div>
                </div>
            ) : (
                !inside && (
                    <Place
                        subject={t.subject}
                        small={chapterLine(t)}
                        title={brief(t)}
                        back={back}
                        backTo="Back"
                        more={() => setMenu('more')}
                    />
                )
            )}
            <div className="chapterWork">
                <header className="sheetHead wide">
                    <div className="grow">
                        <small>{chapterLine(t)}</small>
                        <h2>{brief(t)}</h2>
                    </div>
                    {notes.length > 0 && <RecallToggle on={recall} set={setRecall} />}
                    <button className="icon" aria-label="More" onClick={() => setMenu('more')}>
                        <Glyph name="more" />
                    </button>
                    {inside && (
                        <button className="icon" aria-label="Close" onClick={back}>
                            <Glyph name="close" />
                        </button>
                    )}
                </header>
                {notes.length ? (
                    <ChapterNotesText key={String(recall)} {...{ s, day, topic: t, notes, recall }} />
                ) : (
                    <p className="none">No notes yet. The lines you save while studying will show here.</p>
                )}
                <div className="chapterDock">
                    {missed.length > 0 && (
                        <button className="mistakesButton" onClick={() => fix(missed, label(t))}>
                            {missed.length} {missed.length === 1 ? 'mistake' : 'mistakes'}
                        </button>
                    )}
                    <button className="primary" onClick={() => (lead ? revise : start)(t)}>
                        {lead ? 'Revise' : read} <Glyph name="next" />
                    </button>
                </div>
            </div>
            {menu === 'more' && (
                <Modal title={label(t)} under=".sheetHead .icon" close={() => setMenu(undefined)}>
                    <div className="subjectMenu">
                        {item('Make it today’s chapter', () => choose(t))}
                        {lead && item(at <= t.end && at > t.start ? 'Read on from page ' + at : 'Read it', () => start(t))}
                        {!lead && canRevise && item('Revise', () => revise(t))}
                        {past && (
                            <button onClick={() => setMenu('past')}>
                                <span className="grow">Past work</span>
                                <Glyph name="open" />
                            </button>
                        )}
                    </div>
                </Modal>
            )}
            {menu === 'past' && (
                <PastWork
                    s={s}
                    topic={t}
                    close={() => setMenu(undefined)}
                    again={(id) => again(t, id)}
                    open={open}
                />
            )}
        </div>
    );
}
