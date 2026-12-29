// One book in order: the strip and rows a wide screen shows beside the painting, and the phone's own page.
import { ReactNode, useEffect, useRef, useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { Glyph } from './Glyph';
import { Held, chapterNotes, findNotes, mistakes } from './memory';
import { State, Subject, Topic, brief, clock, findChapters, label, names, ordinal, position, readingLeft, reviseMinutes, stamp } from './model';

export function FreshnessStrip({ rows, at }: { rows: Held[]; at?: number }) {
    return (
        <span className="strip" data-many={rows.length > 60 || undefined} aria-hidden="true">
            {rows.map((h, i) => (
                <i key={h.topic.id} data-grip={h.grip} data-at={i === at || undefined} />
            ))}
        </span>
    );
}

export function BookRows({
    rows,
    current,
    pick,
}: {
    rows: Held[];
    current?: string; // the chapter open beside the list, or the one that comes next
    pick: (topic: Topic) => void;
}) {
    return (
        <>
            {rows.map(({ topic: t, grip }) => (
                <li key={t.id}>
                    <button aria-current={t.id === current || undefined} onClick={() => pick(t)}>
                        <small className="number">{ordinal(t)}</small>
                        <span className="grow">
                            {brief(t)}
                            <small>
                                {!t.starter && t.start + '–' + t.end}
                                {grip === 'fading' && (
                                    <span className="fadingWord">{t.starter ? 'fading' : ' · fading'}</span>
                                )}
                            </small>
                        </span>
                        {grip !== 'new' && (
                            <i
                                className="grip"
                                data-grip={grip}
                                role="img"
                                aria-label={grip === 'fresh' ? 'Fresh' : 'Fading'}
                            />
                        )}
                    </button>
                </li>
            ))}
        </>
    );
}

const on = (iso: string, day: string) =>
    iso === day
        ? 'Today'
        : iso === stamp(addDays(parseISO(day), 1))
          ? 'Tomorrow'
          : format(parseISO(iso), 'd MMM');
// The days a chapter falls on: “Today”, “Until 3 Jan”, “20–21 Mar” or “28 Mar – 3 Apr”.
export function daysOf([from, to]: [string, string], day: string) {
    if (from === to) return on(from, day);
    if (from === day) return 'Until ' + format(parseISO(to), 'd MMM');
    if (from.slice(0, 7) === to.slice(0, 7)) return format(parseISO(from), 'd') + '–' + format(parseISO(to), 'd MMM');
    return format(parseISO(from), 'd MMM') + ' – ' + format(parseISO(to), 'd MMM');
}
const some = (n: number, one: string) => n > 0 && n + ' ' + one + (n === 1 ? '' : 's');
const long = (m: number) => (m < 90 ? clock(m) : Math.round(m / 60) + 'h');

// The phone's page: the painting, the strip that slides through the book, then every chapter with its days and how long it takes, or what it left behind.
export function Chapters({
    s,
    day,
    subject,
    rows,
    days,
    current,
    place,
    look,
    setLook,
    pick,
    action,
}: {
    s: State;
    day: string;
    subject: Subject;
    rows: Held[];
    days: Record<string, [string, string]>;
    current?: Topic; // the chapter the button is for
    place: ReactNode;
    look?: string; // the search, which takes the painting's place while it is open
    setLook: (x?: string) => void;
    pick: (topic: Topic) => void;
    action?: { label: string; run: () => void };
}) {
    const list = useRef<HTMLUListElement>(null);
    const bar = useRef<HTMLDivElement>(null);
    const [at, setAt] = useState(0);
    const slid = useRef(0); // while the strip is held, it leads and the page follows
    useEffect(() => {
        function follow() {
            if (Date.now() - slid.current < 200 || !bar.current) return;
            const line = bar.current.getBoundingClientRect().bottom + 4;
            const items = Array.from(list.current!.children);
            const i = items.findIndex((x) => x.getBoundingClientRect().bottom > line);
            setAt(i < 0 ? items.length - 1 : i);
        }
        follow();
        window.addEventListener('scroll', follow, { passive: true });
        return () => window.removeEventListener('scroll', follow);
    }, []);
    function slide(i: number) {
        slid.current = Date.now();
        setAt(i);
        // Measured from where the strip rests, because it rides up with the painting before that.
        const rest = parseFloat(getComputedStyle(bar.current!).top) + bar.current!.offsetHeight;
        window.scrollBy(0, list.current!.children[i].getBoundingClientRect().top - rest);
    }
    const revising = s.revise.includes(subject);
    // Far into a long book, open at the chapter to do now. Coming back from a chapter keeps the place.
    useEffect(() => {
        if (look !== undefined) return;
        const row = list.current?.querySelector('[aria-current]')?.getBoundingClientRect();
        if (row && !window.scrollY && row.bottom > window.innerHeight - 120)
            window.scrollTo(0, row.top - window.innerHeight / 3);
    }, []);
    const searching = look !== undefined;
    const query = look?.trim();
    const found = query ? new Set(findChapters(s, query, subject).map((t) => t.id)) : undefined;
    const inNotes = query ? findNotes(s, query, [subject]) : [];
    return (
        <div className="subject chapterBook">
            {searching ? (
                <div className="pageBar">
                    <h1 className="unseen">{names[subject]}</h1>
                    <div className="search">
                        <Glyph name="search" />
                        <input
                            autoFocus
                            type="search"
                            enterKeyHint="search"
                            aria-label={'Search ' + names[subject]}
                            placeholder={'Search ' + names[subject]}
                            value={look}
                            onChange={(e) => setLook(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Escape') setLook();
                                if (e.key === 'Enter') e.currentTarget.blur(); // the results are already there
                            }}
                        />
                        <button className="icon" aria-label="Close search" onClick={() => setLook()}>
                            <Glyph name="close" />
                        </button>
                    </div>
                </div>
            ) : (
                place
            )}
            {!searching && rows.length > 1 && (
                <div className="slider" ref={bar}>
                    <FreshnessStrip rows={rows} at={at} />
                    <input
                        type="range"
                        aria-label="Go to chapter"
                        aria-valuetext={label(rows[at].topic)}
                        min={0}
                        max={rows.length - 1}
                        value={at}
                        onChange={(e) => slide(Number(e.target.value))}
                    />
                </div>
            )}
            <ul className="chapterDays" ref={list}>
                {(found ? rows.filter((h) => found.has(h.topic.id)) : rows).map(({ topic: t, grip }) => {
                    const now = t.id === current?.id;
                    const page = position(s, t);
                    const reading = !revising && !t.starter && page > t.start && page <= t.end;
                    const done = grip !== 'new' && !now;
                    const minutes = revising ? reviseMinutes(t) : readingLeft(s, t);
                    const kept = [
                        some(chapterNotes(s, t).length, 'note'),
                        some(mistakes(s, day, subject, t).length, 'mistake'),
                    ].filter(Boolean);
                    const about = reading
                        ? 'Page ' + page + ' of ' + t.end
                        : done && kept.length
                          ? kept.join(' · ')
                          : !done && days[t.id]
                            ? daysOf(days[t.id], day)
                            : !t.starter && 'p. ' + t.start + '–' + t.end;
                    return (
                        <li key={t.id}>
                            <button
                                className={done ? 'done' : undefined}
                                aria-current={now || undefined}
                                onClick={() => pick(t)}
                            >
                                <span className="grow">
                                    <strong>{brief(t)}</strong>
                                    {about && <small>{about}</small>}
                                </span>
                                {grip === 'fading' && !reading ? (
                                    <small className="fadingWord">Fading</small>
                                ) : done && !reading ? (
                                    <Glyph name="done" label="Done" />
                                ) : (
                                    minutes > 0 && <small>{long(minutes) + (reading ? ' left' : '')}</small>
                                )}
                                {reading && (
                                    <span className="readLine" aria-hidden="true">
                                        <i style={{ width: ((page - t.start) / (t.end - t.start + 1)) * 100 + '%' }} />
                                    </span>
                                )}
                            </button>
                        </li>
                    );
                })}
            </ul>
            {inNotes.length > 0 && (
                <>
                    <h2 className="sectionTitle">In your notes</h2>
                    <ul className="chapterDays">
                        {inNotes.map((n, i) => (
                            <li key={i}>
                                <button className="noteFound" onClick={() => pick(n.topic)}>
                                    <span>{n.text}</span>
                                    <small>{brief(n.topic)}</small>
                                </button>
                            </li>
                        ))}
                    </ul>
                </>
            )}
            {found && !found.size && !inNotes.length && (
                <p className="none">Nothing found in this book. Try another word.</p>
            )}
            {action && !searching && (
                <div className="chapterDock">
                    <button
                        className="primary"
                        aria-label={current && action.label + ', ' + brief(current)}
                        onClick={action.run}
                    >
                        {action.label} <Glyph name="next" />
                    </button>
                </div>
            )}
        </div>
    );
}
