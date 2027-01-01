// Every subject is a poster under its exam paper. Inside one: the next step, then its chapters, notes and mistakes.
import { ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { sync } from './Connection';
import { Cover } from './Cover';
import { Glyph } from './Glyph';
import { Modal } from './Session';
import { Mistakes } from './Mistakes';
import { PastTests, PastWork } from './Past';
import { BookSearch, BookSlider, ChapterRows, Chapters, NotesFound, findInBook } from './Chapters';
import { ChapterNotesText, Notes, RecallToggle, chapterLine } from './Notes';
import { Held, chapterNotes, findNotes, held, mistakes, subjectNotes } from './memory';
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
    bookDates,
    pickQuick,
    revisionQueue,
    position,
    revisable,
    suggest,
} from './model';
import { useSwipe } from './swipe';
import { SyllabusList, TopicBody } from './Syllabus';
import { SyllabusTopic, syllabusTopics } from './topics';
import { useWide } from './wide';
import './subjects.css';
import './memory.css';

const tabs = ['Chapters', 'Syllabus', 'Notes', 'Mistakes'] as const;
type Tab = (typeof tabs)[number];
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
    const [tab, setTab] = useState<Tab>('Chapters'); // a phone's subject page, kept while a chapter is open
    const [topic, setTopic] = useState<Topic>();
    const [syl, setSyl] = useState<string>(); // the syllabus line open in a subject, kept while one of its chapters is open
    const [picked, pick] = useState<Topic>(); // the chapter open beside the list on a wide screen
    const wide = useWide();
    const [q, setQ] = useState('');
    const [look, setLook] = useState<string>(); // what is searched for inside one book, kept while a result is open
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
            pick(t);
        });
    }
    const query = q.trim();
    const found = query ? findChapters(s, query) : [];
    const inNotes = query ? findNotes(s, query, examPapers.flatMap(([, list]) => list)) : [];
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
                                        pick(undefined);
                                        setTab('Chapters');
                                        setSyl(undefined);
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
    if (subject)
        return (
            <div className="subjects within">
                <SubjectPage
                    key={subject}
                    s={s}
                    day={day}
                    subject={subject}
                    ends={ends[subject]}
                    back={() => back(() => setSubject(undefined))}
                    {...{ days, picked, pick, tab, setTab, syl }}
                    setSyl={(id) => (id ? into(() => setSyl(id)) : back(() => setSyl(id)))}
                    look={look}
                    setLook={(x) => {
                        // Opening and closing the search moves between pages; typing in it does not.
                        if (x === undefined) back(() => setLook(x));
                        else if (look === undefined) into(() => setLook(x));
                        else setLook(x);
                    }}
                    visit={(t) => into(() => setTopic(t))}
                    editGeo={editGeo}
                    {...actions}
                />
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
    action,
    more,
}: {
    subject: Subject;
    small: string;
    title: string;
    back: () => void;
    backTo: string;
    action?: ReactNode; // what the open tab offers
    more?: () => void;
}) {
    const [passed, setPassed] = useState(false);
    const place = useRef<HTMLDivElement>(null);
    const bar = useRef<HTMLDivElement>(null);
    useEffect(() => {
        // The bar turns solid as the painting's foot goes under it, notch included.
        const watch = new IntersectionObserver(([x]) => setPassed(!x.isIntersecting), {
            rootMargin: `-${bar.current!.offsetHeight + 1}px 0px 0px`,
        });
        watch.observe(place.current!);
        return () => watch.disconnect();
    }, []);
    return (
        <>
            <div className={'subjectBar' + (passed ? ' solid' : '')} ref={bar}>
                <button className="icon" aria-label={backTo} onClick={back}>
                    <Glyph name="back" />
                </button>
                <strong aria-hidden="true">{title}</strong>
                {action}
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

// The chapter that comes next in a book, marked in its list: what was left, then what is fading, then the next one.
function upNext(s: State, day: string, subject: Subject): Topic | undefined {
    const left = s.reviewDrafts.find((d) => d.topic.subject === subject);
    if (left) return left.topic;
    const rows = held(s, subject, day);
    const [fading] = rows.filter((h) => h.grip === 'fading').sort((a, b) => a.due!.localeCompare(b.due!));
    if (fading) return fading.topic;
    // The same chapter Today would revise, or offer to read, in this book.
    if (s.revise.includes(subject))
        return rows.some((h) => h.grip === 'new')
            ? (revisionQueue(s, day).find((x) => x.subject === subject) ?? pickQuick(s, subject, day))
            : undefined;
    const reading = s.drafts.some((d) => d.topic.subject === subject);
    if (reading || rows.some((h) => position(s, h.topic) <= h.topic.end))
        return suggest({ ...s, rotation: [subject], turn: 0 });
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
    days,
    picked,
    pick,
    tab,
    setTab,
    syl,
    setSyl,
    look,
    setLook,
    visit,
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
    tab: Tab;
    setTab: (tab: Tab) => void;
    syl?: string;
    setSyl: (id?: string) => void;
    look?: string; // what is searched for in this book, on a phone
    setLook: (x?: string) => void;
    visit: (topic: Topic) => void; // opens a chapter's own page, on a phone
    days: Record<string, [string, string]>;
    picked?: Topic;
    pick: (topic?: Topic) => void;
    editGeo: () => void;
}) {
    const [menu, setMenu] = useState(false);
    const wide = useWide();
    const rows = held(s, subject, day);
    const revising = s.revise.includes(subject);
    const canRevise = threeSteps(subject);
    const [recall, setRecall] = useState(false);
    const body = useRef<HTMLDivElement>(null);
    const opening = useRef(true);
    const notes = subjectNotes(s, subject).reduce((n, c) => n + c.notes.length, 0);
    const missed = mistakes(s, day, subject);
    const setRevise = (on: boolean) =>
        sync.update({ revise: on ? [...s.revise, subject] : s.revise.filter((x) => x !== subject) });

    // Another tab starts at its top, with the painting left as it is: in view, or already scrolled away.
    function turn(to: Tab) {
        if (to === tab) return;
        const over = body.current!.getBoundingClientRect().top - parseFloat(getComputedStyle(body.current!).scrollMarginTop);
        if (over < 0) window.scrollBy(0, over);
        opening.current = false;
        setRecall(false);
        setTab(to);
    }
    const lines = useMemo(() => syllabusTopics(s, day, subject), [s, day, subject]);
    const shown = lines.length ? tabs : tabs.filter((x) => x !== 'Syllabus');
    const line = lines.find((x) => x.id === syl);
    const swipe = useSwipe(body, shown, tab, turn);
    const counts = { Chapters: 0, Syllabus: 0, Notes: notes, Mistakes: missed.length };
    const action =
        tab === 'Chapters' ? (
            <button className="icon" aria-label="Search this book" onClick={() => setLook('')}>
                <Glyph name="search" />
            </button>
        ) : tab === 'Syllabus' ? null : tab === 'Notes' ? (
            notes > 0 && <RecallToggle on={recall} set={setRecall} />
        ) : (
            missed.length > 1 && (
                <button
                    className="icon"
                    aria-label={'Go through all ' + missed.length}
                    onClick={() => fix(missed, names[subject])}
                >
                    <Glyph name="start" />
                </button>
            )
        );
    const chapterList = (
        <Chapters
            {...{ s, day, subject, days, rows, look, setLook }}
            current={upNext(s, day, subject)?.id}
            opening={opening.current}
            pick={visit}
        />
    );
    if (!wide && look !== undefined) return <div className="subject chapterBook">{chapterList}</div>;
    if (!wide && line)
        return (
            <div className="subject chapterBook sylPage">
                <Place
                    subject={subject}
                    small={names[subject] + ' · syllabus topic'}
                    title={line.name}
                    back={() => setSyl(undefined)}
                    backTo={names[subject]}
                />
                <TopicBody {...{ s, day, visit }} t={line} revise={canRevise ? revise : undefined} />
            </div>
        );
    return (
        <div className={wide ? 'subject' : 'subject chapterBook'}>
            <Place
                subject={subject}
                small={progressLine(s, subject, ends)}
                title={names[subject]}
                back={back}
                backTo="All subjects"
                action={!wide && action}
                more={() => setMenu(true)}
            />
            {wide ? (
                <div className="subjectLists">
                    <Panels
                        {...{ s, day, subject, rows, days, missed, picked, pick, lines, syl, setSyl }}
                        next={upNext(s, day, subject)?.id}
                        actions={{ start, revise, resume, fix, ...others }}
                    />
                </div>
            ) : (
                <>
                    <div className="bookTabs" role="group" aria-label="Show" data-many={shown.length > 3 || undefined}>
                        {shown.map((x) => (
                            <button key={x} aria-pressed={x === tab} onClick={() => turn(x)}>
                                {x}
                                {counts[x] > 0 && ' ' + counts[x]}
                            </button>
                        ))}
                    </div>
                    <div className="tabBody" ref={body} {...swipe}>
                        {tab === 'Chapters' ? (
                            chapterList
                        ) : tab === 'Syllabus' ? (
                            <SyllabusList topics={lines} open={setSyl} />
                        ) : tab === 'Notes' ? (
                            <Notes {...{ s, day, subject, recall }} />
                        ) : missed.length ? (
                            <MissedList missed={missed} open={(c) => fix([c], label(c.topic))} />
                        ) : (
                            <p className="none">No mistakes. Questions you get wrong will show here.</p>
                        )}
                    </div>
                </>
            )}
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

function MissedList({ missed, open }: { missed: PracticeCard[]; open: (card: PracticeCard) => void }) {
    return (
        <ul className="missedList">
            {missed.map((c) => (
                <li key={c.id}>
                    <button onClick={() => open(c)}>
                        <span className="grow">
                            <span className="missedAsk">{mcqTitle(c.question)}</span>
                            <small>{label(c.topic)}</small>
                        </span>
                        <Glyph name="open" />
                    </button>
                </li>
            ))}
        </ul>
    );
}
function Grow({ big, set }: { big: boolean; set: (big: boolean) => void }) {
    return (
        <button
            className="icon"
            aria-label={big ? 'Make notes smaller' : 'Maximize notes'}
            title={big ? 'Make smaller' : 'Maximize'}
            onClick={() => set(!big)}
        >
            <Glyph name={big ? 'shrink' : 'grow'} />
        </button>
    );
}

// On a wide screen nothing leaves the page: the chapters stay on the left, with the book's notes over its mistakes beside them.
// A chapter, or a run through the mistakes, takes the place of those two until it is closed.
function Panels({
    s,
    day,
    subject,
    rows,
    days,
    missed,
    next,
    picked,
    pick,
    lines,
    syl,
    setSyl,
    actions,
}: {
    s: State;
    day: string;
    subject: Subject;
    rows: Held[];
    days: Record<string, [string, string]>;
    missed: PracticeCard[];
    next?: string;
    picked?: Topic;
    pick: (topic?: Topic) => void;
    lines: SyllabusTopic[];
    syl?: string;
    setSyl: (id?: string) => void;
    actions: Required<Actions>;
}) {
    const [recall, setRecall] = useState(false);
    const [big, setBig] = useState(false); // the notes fill the window
    const [run, setRun] = useState<PracticeCard[]>(); // fixed when it starts, so an answer never reshuffles it
    const panel = useRef<HTMLDivElement>(null);
    const list = useRef<HTMLUListElement>(null);
    const groups = subjectNotes(s, subject);
    const [look, setLook] = useState<string>(); // what is searched for in this book
    const [bySyllabus, setBySyllabus] = useState(!!syl); // the left list: chapters, or the syllabus
    const line = lines.find((x) => x.id === syl);
    const { found, inNotes } = findInBook(s, subject, look);
    const choose = (t: Topic) => {
        setRun(undefined);
        pick(t);
    };
    // Escape closes the last thing opened.
    const close = () => (big ? setBig(false) : run ? setRun(undefined) : picked ? pick(undefined) : setSyl(undefined));
    const latest = useRef(close);
    latest.current = close;
    useEffect(() => {
        const key = (e: KeyboardEvent) =>
            e.key === 'Escape' && !document.querySelector('dialog:modal') && latest.current();
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    }, []);
    // The list opens at the chapter found by searching, or the one that comes next, a little below the top.
    useLayoutEffect(() => {
        const at = list.current?.querySelector('[aria-expanded]') ?? list.current?.querySelector('[aria-current]');
        const box = panel.current!;
        if (at) box.scrollTop += at.getBoundingClientRect().top - box.getBoundingClientRect().top - 72;
    }, []);
    return (
        <div className="panels">
            <section className="sidePanel bookPanel" aria-label="Chapters">
                <header>
                    {look === undefined ? (
                        <>
                            {lines.length ? (
                                <h2 className="listTabs" role="group" aria-label="Show">
                                    {['Chapters', 'Syllabus'].map((x, i) => (
                                        <button key={x} aria-pressed={bySyllabus === !!i} onClick={() => setBySyllabus(!!i)}>
                                            {x}
                                        </button>
                                    ))}
                                </h2>
                            ) : (
                                <h2>Chapters</h2>
                            )}
                            {!bySyllabus && (
                                <button className="icon" aria-label="Search this book" onClick={() => setLook('')}>
                                    <Glyph name="search" />
                                </button>
                            )}
                        </>
                    ) : (
                        <BookSearch {...{ subject, look, setLook }} />
                    )}
                </header>
                {!bySyllabus && look === undefined && rows.length > 1 && <BookSlider {...{ rows, list, panel }} />}
                <div className="panelBody" ref={panel}>
                    {bySyllabus && (
                        <SyllabusList
                            topics={lines}
                            opened={syl}
                            open={(id) => {
                                setRun(undefined);
                                pick(undefined);
                                setSyl(id);
                            }}
                        />
                    )}
                    <ul className="chapterDays" ref={list} hidden={bySyllabus}>
                        <ChapterRows
                            {...{ s, day, subject, days }}
                            rows={found ? rows.filter((h) => found.has(h.topic.id)) : rows}
                            current={next}
                            opened={picked?.id}
                            pick={choose}
                        />
                    </ul>
                    {found && <NotesFound {...{ found, inNotes }} pick={choose} />}
                </div>
            </section>
            <div className="stack">
                {run ? (
                    <section className="sidePanel" aria-label="Mistakes">
                        <Mistakes
                            inside
                            cards={run}
                            title={picked ? label(picked) : names[subject]}
                            close={() => setRun(undefined)}
                        />
                    </section>
                ) : picked ? (
                    <section className={big ? 'sidePanel bigPanel' : 'sidePanel'} aria-label={brief(picked)}>
                        <ChapterPage
                            key={picked.id}
                            {...{ s, day, topic: picked, ...actions }}
                            back={() => {
                                setBig(false);
                                pick(undefined);
                            }}
                            fix={(cards) => {
                                setBig(false);
                                setRun(cards);
                            }}
                            inside={<Grow big={big} set={setBig} />}
                            big={big}
                        />
                    </section>
                ) : line ? (
                    <section className="sidePanel" aria-label={line.name}>
                        <header>
                            <h2>
                                {line.name}
                                <small>{names[subject]} · syllabus topic</small>
                            </h2>
                            <button className="icon" aria-label="Close" onClick={() => setSyl(undefined)}>
                                <Glyph name="close" />
                            </button>
                        </header>
                        <div className="panelBody">
                            <TopicBody
                                {...{ s, day }}
                                t={line}
                                visit={choose}
                                revise={threeSteps(subject) ? actions.revise : undefined}
                            />
                        </div>
                    </section>
                ) : (
                    <>
                        {groups.length > 0 && (
                            <section className={big ? 'sidePanel bigPanel' : 'sidePanel'} aria-label="Notes">
                                <header>
                                    <h2>Notes</h2>
                                    <Grow big={big} set={setBig} />
                                    <RecallToggle on={recall} set={setRecall} />
                                </header>
                                <div className="panelBody">
                                    <Notes {...{ s, day, subject, recall }} />
                                </div>
                            </section>
                        )}
                        {missed.length > 0 && (
                            <section className="sidePanel missedPanel" aria-label="Mistakes">
                                <header>
                                    <h2>Mistakes</h2>
                                    {missed.length > 1 && (
                                        <button
                                            className="recallToggle recallIcon"
                                            aria-label={'Go through all ' + missed.length}
                                            title={'Go through all ' + missed.length}
                                            onClick={() => setRun(missed)}
                                        >
                                            <Glyph name="start" />
                                        </button>
                                    )}
                                </header>
                                <div className="panelBody">
                                    <MissedList missed={missed} open={(c) => setRun([c])} />
                                </div>
                            </section>
                        )}
                    </>
                )}
            </div>
        </div>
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
    resume,
    fix,
    open,
    inside,
    big = false,
}: Required<Actions> & {
    s: State;
    day: string;
    topic: Topic;
    back: () => void;
    inside?: ReactNode; // in a panel of its subject's page: the button that enlarges it
    big?: boolean; // enlarged: only the notes, set out as the whole book's are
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
    const left = s.reviewDrafts.find((d) => d.topic.id === t.id); // a revision not finished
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
                        {!big && <small>{chapterLine(t)}</small>}
                        <h2>{big ? 'Notes' : brief(t)}</h2>
                    </div>
                    {(notes.length > 0 || big) && inside}
                    {notes.length > 0 && <RecallToggle on={recall} set={setRecall} />}
                    {!big && (
                        <button className="icon" aria-label="More" onClick={() => setMenu('more')}>
                            <Glyph name="more" />
                        </button>
                    )}
                    {inside && !big && (
                        <button className="icon" aria-label="Close" onClick={back}>
                            <Glyph name="close" />
                        </button>
                    )}
                </header>
                {notes.length ? (
                    <ChapterNotesText key={String(recall)} heading={big} {...{ s, day, topic: t, notes, recall }} />
                ) : (
                    <p className="none">No notes yet. The lines you save while studying will show here.</p>
                )}
                {!big && (
                    <div className="chapterDock">
                        {missed.length > 0 && (
                            <button className="mistakesButton" onClick={() => fix(missed, label(t))}>
                                {missed.length} {missed.length === 1 ? 'mistake' : 'mistakes'}
                            </button>
                        )}
                        <button className="primary" onClick={() => (left ? resume(left) : (lead ? revise : start)(t))}>
                            {left ? 'Continue' : lead ? 'Revise' : read} <Glyph name="next" />
                        </button>
                    </div>
                )}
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
