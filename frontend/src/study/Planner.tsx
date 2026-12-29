import { sync, usePlan, Connection } from './Connection';
import { WeeklyTest } from './WeeklyTest';
import { Mistakes, RunEnd } from './Mistakes';
import { PassageContext } from './PassageContext';
import { unfinished, weeklyItems } from './learning';
import { PlanConnection, localPlanner } from './PlanConnection';
import { exercise, started } from './exam';
import { PlayCard } from './Lab';
import { McqPage } from './McqPage';
import { Week } from './Week';
import { DayRow, DayTime, Pages, pageRange, pagesOf, reviseKind } from './DayTime';
import { Change, keepPlanned } from './replan';
import { CSSProperties, useEffect, useRef, useState } from 'react';
import { addDays, format, parseISO, startOfWeek } from 'date-fns';
import { localToday } from '../day';
import {
    State,
    Topic,
    Draft,
    PracticeCard,
    chapterAsk,
    revisable,
    cardId,
    validRange,
    resumePoint,
    Subject,
    budget,
    names,
    suggest,
    createDraft,
    finish,
    reviews,
    hours,
    clock,
    shortTime,
    agenda,
    inOrder,
    begunToday,
    askedToday,
    refit,
    span as spanOf,
    projectWeek,
    pageCount,
    label,
    ordinal,
    pages,
    streak,
    stamp,
} from './model';
import { guide } from './questions';
import { Settings, IndexEditor } from './Library';
import { Subjects } from './Subjects';
import { useSwipe } from './swipe';
import { useWide } from './wide';
import { Session, Modal } from './Session';
import { Review, Reread, McqRound } from './Revise';
import { Glyph } from './Glyph';
import { NavIcon } from './NavIcon';
import { Cover, rememberPlace } from './Cover';
import './study.css';
import './today.css';
import './desktop.css';
import './phone.css';

const nav = ['Today', 'Plan', 'Subjects'] as const;
type Page = (typeof nav)[number];
const coords = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');
export default function Planner() {
    return (
        <Connection>
            <Dashboard />
        </Connection>
    );
}
function Dashboard() {
    const { s, ready, status } = usePlan(); // until it is ready, s is the copy from last time: to read, not to change
    const update = sync.update;
    const [practice, setPractice] = useState(false);
    const [page, setPage] = useState<Page>('Today');
    const [visit, setVisit] = useState(0); // tapping Subjects always opens it at the start
    const [, setNow] = useState(() => new Date());

    const [searching, setSearching] = useState(false);
    const [outcome] = useState(() =>
        localPlanner() ? new URLSearchParams(location.search).get('tutor') : null,
    );
    const [modal, open] = useState<
        'settings' | 'study' | 'geo' | 'budget' | 'tutor' | 'practice' | 'test' | 'mcq' | 'mistakes' | null
    >(outcome ? 'tutor' : null);
    useEffect(() => {
        if (outcome) window.history.replaceState(null, '', location.pathname);
    }, [outcome]);
    const [passageId, selectPassage] = useState('');
    const [question, setQuestion] = useState<Topic | null>(null);
    const [card, setCard] = useState('');
    const [message, say] = useState('');
    // The revision slot chains three screens. Leaving any of them ends the chain.
    const [slot, setSlot] = useState<Topic | null>(null);
    const [whole, setWhole] = useState(false); // recall the chapter, not one question from it
    const [fixing, setFixing] = useState<{ cards: PracticeCard[]; title: string }>();
    const [rereading, reread] = useState(false); // the first revision step: the pages again, book open
    // After a save, a sheet offers the next task so the day runs without going back to Today.
    const [handoff, setHandoff] = useState('');
    useEffect(() => {
        sync.setEditing(Boolean(modal || question));
        return () => sync.setEditing(false);
    }, [modal, question]);
    const day = localToday();
    const date = parseISO(day);
    const [playing, play] = useState('');
    // The questions answered since Today asked for them, and whether that run is over and shows how it went.
    const [answered, setAnswered] = useState<string[] | null>(null);
    const [ended, end] = useState(false);
    const close = () => {
        void sync.flush();
        setAnswered(null);
        end(false);
        setPending(undefined);
        selectPassage('');
        setPractice(false);
        open(null);
        setQuestion(null);
        setCard('');
        setSlot(null);
        setWhole(false);
        reread(false);
        setFixing(undefined);
    };
    useEffect(() => {
        const id = window.setInterval(() => setNow(new Date()), 30000);
        return () => window.clearInterval(id);
    }, []);
    useEffect(() => {
        if (!message) return;
        const id = setTimeout(() => say(''), 3600);
        return () => clearTimeout(id);
    }, [message]);
    useEffect(() => {
        function shortcut(e: KeyboardEvent) {
            if (
                modal ||
                question ||
                document.querySelector('dialog[open]') ||
                e.defaultPrevented ||
                e.isComposing ||
                (e.target instanceof HTMLElement &&
                    e.target.closest('input,textarea,select,[contenteditable]'))
            )
                return;
            if (
                (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) ||
                ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')
            ) {
                e.preventDefault();
                document.querySelector<HTMLInputElement>('.subjects .search input')?.focus();
                setSearching(true);
                setPage('Subjects');
                window.scrollTo(0, 0);
            }
        }
        window.addEventListener('keydown', shortcut);
        return () => window.removeEventListener('keydown', shortcut);
    }, [modal, question]);
    function go(p: Page) {
        setSearching(false);
        setPage(p);
        setVisit((n) => n + 1);
        close();
        window.scrollTo(0, 0);
    }
    // Inside a subject the page has its own tabs, or none.
    const main = useRef<HTMLElement>(null);
    const swipe = useSwipe(main, nav, page, go, { still: useWide(), not: ', .within' });
    const minutes = budget(s, date); // the whole day
    // Preserve the chosen session length when the planner day rolls over mid-session.
    const [pending, setPending] = useState<Draft>();
    const reviewList = reviews(s);
    const due = reviewList.filter((x) => x.state.due <= day);
    const queue = s.cards
        .filter((c) => c.chosen === -1 || (c.due && c.due <= day))
        .sort((a, b) => (a.due ?? day).localeCompare(b.due ?? day));
    const testOpen = unfinished(s.assessments[0]);
    const testCount = testOpen ? 0 : weeklyItems(s, day).length;
    const dueCount = queue.length + due.length;
    const asked = askedToday(s, day, ...begunToday(s, day));
    const load = { asked, due: dueCount + asked, test: !!testOpen || (date.getDay() === 0 && testCount > 0) };
    const { plan, reads, revs } = agenda(s, day, minutes, load);
    // Beyond what fits today, questions wait in their subject.
    const asks = Math.min(dueCount, Math.max(0, plan.questions - asked));
    const reading = reads.find((r) => !r.entry); // the next one to read today
    const topic = reading?.draft.topic ?? reads[reads.length - 1]?.draft.topic ?? s.selected ?? suggest(s, s.turn, day);
    const current = reading?.draft ?? createDraft(s, topic, 60);
    const length = reading?.minutes ?? 60;
    const [sessionMinutes, setSessionMinutes] = useState(length);
    const session = pending ?? current;
    const chosenReview = reviewList.find((x) =>
        question
            ? card
                ? cardId(x.entry) === card
                : x.entry.topic.id === question.id
            : cardId(x.entry) === cardId(current),
    );
    const reviewFrom = chosenReview?.entry.from ?? question?.start ?? 0;
    const draftKey = (practice ? 'practice/' : 'recall/') + question?.id + '#' + reviewFrom;
    const scratch = s.reviewDrafts.find((item) => item.key === draftKey);
    const recallDraft = (t: Topic) =>
        scratch ?? {
            topic: t,
            from: reviewFrom,
            key: draftKey,
            practice,
            question: practice
                ? exercise(t, reviewFrom, chosenReview?.entry.question).apply
                : whole
                  ? chapterAsk
                  : (chosenReview?.entry.question ?? guide(t)[0]),
            custom: '',
            recall: '',
            correction: '',
            reveal: false,
            started: 0,
        };
    function revisit(t: Topic, id?: string, timed = false) {
        setPractice(timed);
        setQuestion(t);
        setCard(id ?? '');
    }

    // A General Studies chapter gets all three steps; the optional is recalled only.
    function reviseChapter(t: Topic, id?: string, mains = false) {
        const all = (revisable as readonly Subject[]).includes(t.subject);
        const started = !!id || s.reread[t.id] === day;
        revisit(t, id, mains);
        setWhole(!mains);
        reread(all && !mains && !started);
        if (all) setSlot(t);
    }

    const activeCard = s.cards.find((c) => c.id === playing);
    const sourceTopic =
        modal === 'test'
            ? s.assessments[0]?.items.find((q) => !q.rating)?.topic
            : modal === 'practice'
              ? activeCard?.topic
              : modal === 'mcq'
                ? (slot ?? undefined)
              : (question ?? (modal === 'study' ? session.topic : undefined));
    const passages = s.passages.filter((p) => p.topic.id === sourceTopic?.id);
    function practise(id: string) {
        if (!s.cards.some((c) => c.id === id)) return;
        play(id);
        open('practice');
    }
    function change(d: Draft) {
        setPending(undefined);
        // In a set week, the day's own chapter is not held over: Friday's unfinished reading waits for Sunday, not Saturday.
        const room = plan.slots.filter((x) => x.kind === 'study').length > reads.filter((r) => r.entry).length;
        const own = room && Object.keys(s.week).length > 0 && suggest(s, s.turn, day).id === d.topic.id;
        update({ selected: own ? null : d.topic, drafts: [...s.drafts.filter((x) => x.topic.id !== d.topic.id), d] });
    }
    function start(t: Topic = topic) {
        if (!minutes) {
            open('budget');
            return;
        }
        const next = s.drafts.find((d) => d.topic.id === t.id) ?? createDraft(s, t, length);
        setPending({
            ...next,
            step: resumePoint(next, length).step,
            answer: next.answer || next.recall, // text from the old recall page
        });
        setSessionMinutes(length);
        setPage('Today');
        window.scrollTo(0, 0);
        open('study');
    }
    function choose(t: Topic) {
        update({ selected: t });
        go('Today');
    }
    // New day lengths. If today is one of them, today's stopping page moves with it.
    function adjusted(c: Change): Partial<State> {
        const patch: Partial<State> = { ...c, days: { ...s.days, ...c.days } };
        if (Object.keys(s.planned).length) patch.planned = keepPlanned({ ...s, ...patch }, day);
        const next = { ...s, ...patch };
        const n = budget(next, date);
        const open = agenda(next, day, n, load).reads.find((r) => !r.entry);
        const begun = open && s.drafts.find((x) => x.topic.id === open.draft.topic.id);
        return n && n !== minutes && begun
            ? { ...patch, drafts: s.drafts.map((x) => (x === begun ? refit(x, open.minutes) : x)) }
            : patch;
    }
    // What a day of another length would hold, in order.
    function fill(n: number): DayRow[] {
        const a = agenda({ ...s, ...adjusted({ days: { [day]: n } }) }, day, n, load);
        const left = a.plan.questions - asked;
        const rows: DayRow[] =
            left > 0
                ? [{ kind: 'Revise first', title: left + (left === 1 ? ' question' : ' questions'), length: clock(left * 3) }]
                : [];
        for (const { read, rev } of inOrder(a)) {
            if (read && !read.entry) {
                const { topic: t, from, through } = read.draft;
                const range = pageCount(read.draft) ? pageRange(from, through) : '';
                rows.push({ kind: 'Study', title: label(t), pages: range, length: clock(read.minutes), subject: t.subject });
            } else if (rev && rev.next >= 0) {
                const { topic: t } = rev;
                rows.push({ kind: reviseKind(rev.part), title: label(t), pages: t.starter ? '' : pageRange(t.start, t.end), length: clock(rev.minutes), subject: t.subject });
            }
        }
        if (a.plan.test) rows.push({ kind: 'Practice', title: 'Weekly test', length: clock(a.plan.test) });
        if (a.plan.later) rows.push({ kind: 'Revise', title: 'Revision', about: 'needs a longer day', length: 'Later' });
        return rows;
    }
    function setTime(n: number) {
        update(adjusted({ days: { [day]: n } }));
        close();
    }
    function revise(step: number, chapter = slot) {
        // Inside the slot its chapter stays, even once the plan has moved on.
        if (!chapter) return;
        setSlot(chapter);
        setCard('');
        // Moving past the first step means the pages were read. It also keeps this chapter in today's plan.
        if (step > 0 && s.reread[chapter.id] !== day) update({ reread: { ...s.reread, [chapter.id]: day } });
        reread(step === 0);
        if (step === 2) {
            setQuestion(null);
            open('mcq');
            return;
        }
        open(null);
        setPractice(step === 3);
        setWhole(step < 2);
        setQuestion(chapter);
    }
    const testDay = plan.test > 0;
    const stepNames = ['Read again', 'Recall', 'Prelims MCQs', 'Mains answer'];
    const run = streak(s, day);
    const worked = new Set(s.journal.map((e) => e.date));
    const monday = startOfWeek(date, { weekStartsOn: 1 });
    const firstDue = queue[0]?.topic ?? due[0]?.entry.topic;
    const reviewNow = () => {
        if (queue[0]) {
            setAnswered([]);
            practise(queue[0].id);
        } else if (due[0]) revisit(due[0].entry.topic, cardId(due[0].entry));
    };
    // The answered question leaves the queue, so the first one left is next.
    const nextCard = queue.find((c) => c.id !== playing);
    function onward() {
        setAnswered((ids) => ids && [...ids, playing]);
        if (nextCard) practise(nextCard.id);
        else end(true);
    }
    const nextQuestion = nextCard && onward;
    const result = answered ? onward : undefined;
    const span = (d: Draft) => {
        const chapter = !d.topic.starter && ordinal(d.topic);
        return coords(chapter && 'Chapter ' + chapter, !d.topic.starter && validRange(d) && pagesOf(d));
    };
    // The other finished book can come first instead. It then stays until that book is through.
    const waiting = revs.find((r) => r.next >= 0);
    const book = waiting ? s.revise.indexOf(waiting.topic.subject) : -1;
    const other =
        waiting && !waiting.done.some(Boolean) && book >= 0 && s.revise.length > 1
            ? s.revise[(book + 1) % s.revise.length]
            : undefined;
    const switchBook = () => {
        const at = s.revise.indexOf(other!);
        update({ revise: [...s.revise.slice(at), ...s.revise.slice(0, at)] });
    };
    // The day in order. The first one still open is shown in full; any of them can be started here.
    const tasks = [
        ...(asks && firstDue
            ? [
                  {
                      key: 'due',
                      subject: firstDue.subject,
                      done: false,
                      open: true,
                      kind: 'Revise first',
                      title: asks === 1 ? label(firstDue) : asks + ' questions to revise',
                      about: 'From memory, before anything new',
                      length: clock(asks * 3),
                      action: 'Start',
                      run: () => void reviewNow(),
                  },
              ]
            : []),
        ...inOrder({ plan, reads, revs }).map(({ read, rev }, i) => {
            if (read) {
                const { draft: d, entry, minutes } = read;
                const begun = !entry && s.drafts.find((x) => x.topic.id === d.topic.id);
                const pagesToday = spanOf(d);
                return {
                    key: 'study' + i,
                    subject: d.topic.subject,
                    done: !!entry,
                    open: !entry,
                    kind: 'Study',
                    title: label(d.topic),
                    about: coords(names[d.topic.subject], span(d)),
                    length: clock(minutes),
                    pages: pagesToday && pagesToday.text.replace('–', '\u2060–\u2060'),
                    action:
                        begun && started(begun)
                            ? resumePoint(begun, minutes).step
                                ? 'Continue writing'
                                : 'Continue reading'
                            : 'Start reading',
                    run: () => start(d.topic),
                };
            }
            const { topic: t, done, next, minutes, part } = rev!;
            const steps = done.filter(Boolean).length;
            return {
                key: 'revise' + i,
                subject: t.subject,
                done: next < 0,
                open: next >= 0,
                kind: 'Revise',
                title: label(t),
                about: coords(names[t.subject], pages(t), part === 'pages' && 'read again today, recall tomorrow'),
                length: steps && next >= 0 ? steps + ' of 4 done' : clock(minutes),
                pages: !t.starter && pageRange(t.start, t.end),
                action: steps ? 'Continue: ' + stepNames[next] : 'Start revision',
                run: () => revise(Math.max(0, next), t),
                rev,
            };
        }),
        ...(testDay
            ? [
                  {
                      key: 'test',
                      subject: topic.subject,
                      done: false,
                      open: true,
                      kind: 'Weekly test',
                      title: testOpen ? 'Finish your weekly test' : 'This week’s test',
                      about: 'Up to 3 questions from this week, without notes',
                      length: '20 min',
                      action: testOpen ? 'Continue' : 'Start test',
                      run: () => open('test'),
                  },
              ]
            : []),
    ].filter((t) => t.open || t.done);
    // Exactly one filled button on Today: the first thing still to do.
    const lead = tasks.find((t) => t.open)?.key ?? '';
    const tomorrow = lead ? undefined : projectWeek(s, day, 0, load)[1]?.reading?.topic;
    const swapKey = other && tasks.find((t) => t.open && t.kind === 'Revise')?.key;
    const swap = other && (
        <button className="link swap" onClick={switchBook}>
            Revise {names[other]} first
        </button>
    );
    const now = tasks.find((t) => t.key === lead);
    const upNext = now;
    const nowRev = now && 'rev' in now ? now.rev : undefined;
    const place = (now ?? tomorrow ?? topic).subject; // the painting Today shows
    useEffect(() => rememberPlace(place), [place]);
    return (
        <div className="planner">
            <header>
                <i className="topEdge" aria-hidden="true" />
                <div className="container bar">
                    <nav aria-label="Planner">
                        {nav.map((key) => (
                            <button
                                key={key}
                                aria-current={key === page ? 'page' : undefined}
                                onClick={() => go(key)}
                            >
                                <NavIcon name={key} />
                                {key}
                            </button>
                        ))}
                        <i
                            className="navLine"
                            aria-hidden="true"
                            style={{ transform: `translateX(${nav.indexOf(page) * 100}%)` }}
                        />
                    </nav>
                </div>
            </header>
            <main
                ref={main}
                {...swipe}
                className={page === 'Today' ? 'container daily' : 'container'}
                aria-busy={!ready}
                {...(ready ? {} : { inert: '' })}
            >
                {page === 'Today' && (
                    <>
                        <div className="heading">
                            <h1 className="unseen">Today</h1>
                            <ol className="weekMarks" aria-label={run ? run + '-day streak' : 'This week'}>
                                {[0, 1, 2, 3, 4, 5, 6].map((i) => {
                                    const d = addDays(monday, i);
                                    const iso = stamp(d);
                                    const letter = 'MTWTFSS'[i];
                                    const on = worked.has(iso);
                                    return (
                                        <li
                                            key={iso}
                                            className={on ? 'on' : undefined}
                                            aria-current={iso === day ? 'date' : undefined}
                                            aria-label={format(d, 'EEEE') + (on ? ', studied' : '')}
                                        >
                                            {letter}
                                        </li>
                                    );
                                })}
                            </ol>
                            {(lead || !minutes) && (
                                <button
                                    className="dayLength"
                                    aria-label={
                                        'Time for today: ' + (minutes ? hours(minutes) : 'day off') + '. Change'
                                    }
                                    onClick={() => open('budget')}
                                >
                                    {shortTime(minutes)} <Glyph name="down" />
                                </button>
                            )}
                        </div>
                        <section className="now card">
                            <Cover key={place} subject={place} />
                            {!ready && status === 'loading' && <i className="updating" aria-hidden="true" />}
                            <div className="nowText">
                                {now ? (
                                    <>
                                        <span className="kind">
                                            {now.kind} · {now.length}
                                        </span>
                                        <h2>{now.title}</h2>
                                        <p>{now.about}</p>
                                        {now.kind === 'Revise' && nowRev && (
                                            <ol className="three">
                                                {stepNames.map((name, i) => (
                                                    <li key={name}>
                                                        <button
                                                            className={nowRev.done[i] ? 'done' : undefined}
                                                            aria-current={i === nowRev.next ? 'step' : undefined}
                                                            onClick={() => revise(i, nowRev.topic)}
                                                        >
                                                            <b>{nowRev.done[i] ? <Glyph name="done" label="Done" /> : i + 1}</b>
                                                            {name}
                                                        </button>
                                                    </li>
                                                ))}
                                            </ol>
                                        )}
                                        <div className="nowActions">
                                            <button className="primary" onClick={now.run}>
                                                {now.action} <Glyph name="next" />
                                            </button>
                                            {lead === swapKey && swap}
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        {run > 0 && <span className="kind">{run}-day streak</span>}
                                        <h2>{minutes || reads.length ? 'You’re done for today' : 'Day off'}</h2>
                                        <p>{tomorrow ? 'Tomorrow: ' + label(tomorrow) : 'Your place is saved.'}</p>
                                        <div className="nowActions">
                                            <button className="primary" onClick={() => go('Subjects')}>
                                                Read ahead <Glyph name="next" />
                                            </button>
                                        </div>
                                    </>
                                )}
                            </div>
                        </section>
                        {/* On a wide screen the whole day stands in a row; on a phone the rest of it is a list. */}
                        <ol
                            className="dayRow wide"
                            aria-label="The whole day"
                            style={{ '--n': tasks.length } as CSSProperties}
                        >
                            {tasks.map((t) => (
                                <li key={t.key} aria-current={t.key === lead ? 'step' : undefined}>
                                    <button className="poster" disabled={t.done} onClick={t.run}>
                                        <Cover subject={t.subject} />
                                        {t.done && (
                                            <span className="posterTick">
                                                <Glyph name="done" label="Done" />
                                            </span>
                                        )}
                                        <span className="posterText">
                                            <strong>{t.title}</strong>
                                            <small>
                                                {t.done ? t.kind : coords(t.key === lead && 'Now', t.length)}
                                                {!t.done && t.key !== lead && 'pages' in t && <Pages range={t.pages} />}
                                            </small>
                                        </span>
                                    </button>
                                    {t.key === swapKey && t.key !== lead && (
                                        <button
                                            className="icon daySwap"
                                            aria-label={'Revise ' + names[other!] + ' first'}
                                            title={'Revise ' + names[other!] + ' first'}
                                            onClick={switchBook}
                                        >
                                            <Glyph name="refresh" />
                                        </button>
                                    )}
                                </li>
                            ))}
                        </ol>
                        {tasks.some((t) => t.key !== lead) && (
                            <div className="alsoToday">
                                {lead && <h2 className="sectionTitle">Also today</h2>}
                                <section className="card padded" aria-label={lead ? 'Also today' : 'Done today'}>
                                    {tasks
                                        .filter((t) => t.key !== lead)
                                        .map((t) => (
                                            <div key={t.key} className={'taskRow' + (t.done ? ' done' : '')}>
                                                <span className="thumb">
                                                    <Cover subject={t.subject} />
                                                </span>
                                                <span className="grow">
                                                    <h3>
                                                        {t.done ? (
                                                            t.title
                                                        ) : (
                                                            <button className="rowStart" onClick={t.run}>
                                                                {t.title}
                                                            </button>
                                                        )}
                                                    </h3>
                                                    <small>
                                                        {t.done ? t.kind : coords(t.kind, t.length)}
                                                        {!t.done && 'pages' in t && <Pages range={t.pages} />}
                                                    </small>
                                                    {t.key === swapKey && swap}
                                                </span>
                                                {t.done ? (
                                                    <span className="tick">
                                                        <Glyph name="done" label="Done" />
                                                    </span>
                                                ) : (
                                                    <span className="rowGo">
                                                        <Glyph name="open" />
                                                    </span>
                                                )}
                                            </div>
                                        ))}
                                </section>
                            </div>
                        )}
                    </>
                )}
                {page === 'Plan' && (
                    <Week
                        s={s}
                        day={day}
                        today={load}
                        openToday={() => go('Today')}
                        settings={() => open('settings')}
                        adjusted={adjusted}
                        update={update}
                        say={say}
                    />
                )}
                {page === 'Subjects' && (
                    <Subjects
                        key={visit}
                        s={s}
                        day={day}
                        searching={searching}
                        setSearching={setSearching}
                        start={minutes ? start : undefined}
                        choose={choose}
                        revise={(t) => reviseChapter(t)}
                        again={revisit}
                        resume={(d) =>
                            d.practice || d.question === chapterAsk
                                ? reviseChapter(d.topic, cardId(d), d.practice)
                                : revisit(d.topic, cardId(d))
                        }
                        fix={(cards, title) => {
                            setFixing({ cards, title });
                            open('mistakes');
                        }}
                        open={practise}
                        editGeo={() => open('geo')}
                        today={load}
                    />
                )}
            </main>
            <PassageContext.Provider
                value={{
                    passages,
                    selected: passages.find((p) => p.id === passageId),
                    select: selectPassage,
                }}
            >
                {modal === 'test' && (
                    <WeeklyTest s={s} day={day} close={close} />
                )}
                {modal === 'mistakes' && fixing && <Mistakes {...fixing} close={close} />}
                {modal === 'practice' && ended && (
                    <Modal full bare title="Result" close={close}>
                        <div className="run">
                            <RunEnd
                                cards={(answered ?? []).flatMap((id) => s.cards.find((c) => c.id === id) ?? [])}
                                close={close}
                            />
                        </div>
                    </Modal>
                )}
                {modal === 'practice' && !ended && activeCard && (activeCard.kind === 'mcq' ? (
                    <McqPage
                        key={activeCard.id}
                        card={activeCard}
                        close={close}
                        next={nextQuestion}
                        result={result}
                    />
                ) : (
                    <Modal full title="PYQ practice" close={close}>
                        <p className="meta">
                            {activeCard.topic.subject} · {label(activeCard.topic)}
                        </p>
                        <PlayCard
                            key={activeCard.id}
                            card={activeCard}
                            fromBank
                            next={nextQuestion}
                            finish={result}
                            last="See result"
                        />
                    </Modal>
                ))}
                {modal === 'tutor' && (
                    <Modal title="ChatGPT" close={close}>
                        <PlanConnection outcome={outcome ?? undefined} />
                    </Modal>
                )}
                {modal === 'geo' && <IndexEditor s={s} update={update} close={close} />}
                {modal === 'settings' && <Settings s={s} update={update} close={close} />}
                {modal === 'budget' && (
                    <DayTime
                        title="Time for today"
                        minutes={minutes}
                        fill={fill}
                        save={setTime}
                        close={close}
                    />
                )}
                {modal === 'study' && (
                    <Session
                        draft={session}
                        previous={s.journal.findLast((e) => e.topic.id === session.topic.id)}
                        used={s.journal.filter((e) => e.topic.id === session.topic.id).map((e) => e.question)}
                        minutes={sessionMinutes}
                        change={change}
                        close={close}
                        review={chosenReview?.state}
                        save={(rating, asked) => {
                            // The Mains answer was for practice. Only the short note, the result and the date are kept.
                            update(finish(s, { ...session, answer: '', recall: '' }, day, rating, asked));
                            close();
                            setHandoff('Session saved');
                        }}
                    />
                )}
                {/* One page for the whole revision: only the work inside it changes. */}
                {(question || (modal === 'mcq' && slot)) && (
                    <Modal full bare title={label((question ?? slot)!)} close={close}>
                        {modal === 'mcq' && slot && <McqRound topic={slot} close={close} jump={revise} />}
                        {question && rereading && (
                            <Reread
                                draft={recallDraft(question)}
                                change={(item) =>
                                    update({
                                        reviewDrafts: [item, ...s.reviewDrafts.filter((d) => d.key !== draftKey)],
                                    })
                                }
                                previous={chosenReview?.entry.correction}
                                missed={s.cards.filter(
                                    (c) => c.kind === 'mcq' && c.topic.id === question.id && c.chosen >= 0 && c.chosen !== c.correct,
                                )}
                                close={close}
                                jump={revise}
                            />
                        )}
                        {question && !rereading && (
                            <Review
                                key={draftKey}
                                draft={recallDraft(question)}
                                change={(item) =>
                                    update({
                                        reviewDrafts: [item, ...s.reviewDrafts.filter((d) => d.key !== draftKey)],
                                    })
                                }
                                previous={chosenReview?.entry.correction}
                                review={chosenReview?.state}
                                close={close}
                                used={s.journal.filter((e) => e.topic.id === question.id).map((e) => e.question)}
                                jump={slot ? revise : undefined}
                                save={(r, recall, correction, prompt) => {
                                    const prev = chosenReview?.entry;
                                    update({
                                        reviewDrafts: s.reviewDrafts.filter((d) => d.key !== draftKey),
                                        ...finish(
                                            s,
                                            {
                                                ...createDraft(s, question, 5),
                                                from: prev?.from ?? question.start,
                                                through: prev?.through ?? question.end,
                                                recall: practice ? '' : recall,
                                                correction: correction || prev?.correction || '',
                                            },
                                            day,
                                            r,
                                            prompt,
                                            true,
                                            practice,
                                        ),
                                    });
                                    if (slot && !practice) {
                                        // Recall is saved: straight on to the MCQs for the same chapter.
                                        setQuestion(null);
                                        open('mcq');
                                        return;
                                    }
                                    const finishedSlot = !!slot;
                                    close();
                                    setHandoff(finishedSlot ? 'Revision done' : 'Saved');
                                }}
                            />
                        )}
                    </Modal>
                )}
            </PassageContext.Provider>
            {handoff && !modal && !question && (
                <Modal title={handoff} close={() => setHandoff('')}>
                    {upNext ? (
                        <>
                            <p>Next today</p>
                            <div className="taskRow">
                                <span className="thumb">
                                    <Cover subject={upNext.subject} />
                                </span>
                                <span className="grow">
                                    <h3>{upNext.title}</h3>
                                    <small>
                                        {upNext.kind} · {upNext.length}
                                    </small>
                                </span>
                            </div>
                            <div className="actions">
                                <button className="link" onClick={() => setHandoff('')}>
                                    Not now
                                </button>
                                <button
                                    className="primary"
                                    onClick={() => {
                                        setHandoff('');
                                        upNext.run();
                                    }}
                                >
                                    Continue <Glyph name="next" />
                                </button>
                            </div>
                        </>
                    ) : (
                        <>
                            <p>
                                That’s everything for today.{run ? ' ' + run + '-day streak.' : ''}
                            </p>
                            <div className="actions">
                                <button className="primary" onClick={() => setHandoff('')}>
                                    Done
                                </button>
                            </div>
                        </>
                    )}
                </Modal>
            )}
            {message && (
                <div role="status">
                    <Glyph name="done" />
                    {message}
                </div>
            )}
        </div>
    );
}
