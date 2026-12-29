import { sync, usePlan, Connection, Status } from './Connection';
import { WeeklyTest } from './WeeklyTest';
import { Mistakes } from './Mistakes';
import { PassageContext } from './PassageContext';
import { unfinished, weeklyItems } from './learning';
import { PlanConnection, localPlanner } from './PlanConnection';
import { exercise, started } from './exam';
import { PlayCard } from './Lab';
import { McqPage } from './McqPage';
import { Week } from './Week';
import { DayTime } from './DayTime';
import { Change, keepPlanned } from './replan';
import { useEffect, useState } from 'react';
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
    planDay,
    askedToday,
    refit,
    span as spanOf,
    projectWeek,
    label,
    ordinal,
    pages,
    revision,
    streak,
    stamp,
} from './model';
import { guide } from './questions';
import { Settings, IndexEditor } from './Library';
import { Subjects } from './Subjects';
import { Session, Modal } from './Session';
import { Review, McqRound } from './Revise';
import { Glyph } from './Glyph';
import { NavIcon } from './NavIcon';
import { Cover, rememberPlace } from './Cover';
import './study.css';
import './today.css';
import './desktop.css';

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
    const { s } = usePlan();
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
    const [prefer, setPrefer] = useState<Subject>();
    // After a save, a sheet offers the next task so the day runs without going back to Today.
    const [handoff, setHandoff] = useState('');
    useEffect(() => {
        sync.setEditing(Boolean(modal || question));
        return () => sync.setEditing(false);
    }, [modal, question]);
    const day = localToday();
    const date = parseISO(day);
    const close = () => {
        void sync.flush();
        setPending(undefined);
        selectPassage('');
        setPractice(false);
        open(null);
        setQuestion(null);
        setCard('');
        setSlot(null);
        setWhole(false);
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
    const rev = revision(s, day, prefer);
    const asked = askedToday(s, day, rev?.topic.id);
    const fit = (n: number) =>
        planDay(n, {
            due: dueCount + asked,
            revise: !!rev,
            begun: rev?.done.some(Boolean),
            test: testOpen || (date.getDay() === 0 && testCount > 0),
        });
    const plan = fit(minutes);
    // Beyond what fits today, questions wait in their subject.
    const asks = Math.min(dueCount, Math.max(0, plan.questions - asked));
    const [sessionMinutes, setSessionMinutes] = useState(plan.study);
    const done = s.journal.filter((e) => e.date === day && !e.quick).at(-1);
    const finished = !!done && !s.selected;
    const topic = s.selected ?? done?.topic ?? suggest(s);
    const draft = s.drafts.find((d) => d.topic.id === topic.id);
    const current = draft ?? createDraft(s, topic, plan.study);
    const resume = resumePoint(current, plan.study);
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
    function revisit(t: Topic, id?: string, timed = false) {
        setPractice(timed);
        setQuestion(t);
        setCard(id ?? '');
    }

    // A General Studies chapter gets all three steps; the optional is recalled only.
    function reviseChapter(t: Topic, id?: string, mains = false) {
        revisit(t, id, mains);
        setWhole(!mains);
        if ((revisable as readonly Subject[]).includes(t.subject)) setSlot(t);
    }

    const [playing, play] = useState('');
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
        update({ selected: d.topic, drafts: [...s.drafts.filter((x) => x.topic.id !== d.topic.id), d] });
    }
    function start(t: Topic = topic) {
        if (!minutes) {
            open('budget');
            return;
        }
        const reading = s.drafts.find((d) => d.topic.id === t.id) ?? createDraft(s, t, plan.study);
        setPending({
            ...reading,
            step: resumePoint(reading, plan.study).step,
            answer: reading.answer || reading.recall, // text from the old recall page
        });
        setSessionMinutes(plan.study);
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
        const n = budget({ ...s, ...patch }, date);
        const reading = s.drafts.find((x) => x.topic.id === topic.id);
        return n && n !== minutes && reading && !finished
            ? { ...patch, drafts: s.drafts.map((x) => (x === reading ? refit(x, fit(n).study) : x)) }
            : patch;
    }
    function setTime(n: number) {
        update(adjusted({ days: { [day]: n } }));
        close();
    }
    function revise(step: number) {
        // Inside the slot its chapter stays, even once the plan has moved on.
        const chapter = slot ?? rev?.topic;
        if (!chapter) return;
        setSlot(chapter);
        setCard('');
        if (step === 1) {
            setQuestion(null);
            open('mcq');
            return;
        }
        open(null);
        setPractice(step === 2);
        setWhole(step === 0);
        setQuestion(chapter);
    }
    const studyDone = finished || !minutes;
    const reviseDone = !rev || rev.next < 0 || !plan.revise;
    // Exactly one filled button on Today: the first thing still to do.
    // What is coming back goes first, then new study, then the finished books.
    const testDay = plan.test > 0;
    const lead = asks ? 'due' : !studyDone ? 'study' : !reviseDone ? 'revise' : testDay ? 'test' : '';
    const stepNames = ['Recall', 'Prelims MCQs', 'Mains answer'];
    const run = streak(s, day);
    const worked = new Set(s.journal.map((e) => e.date));
    const monday = startOfWeek(date, { weekStartsOn: 1 });
    const firstDue = queue[0]?.topic ?? due[0]?.entry.topic;
    const reviewNow = () =>
        queue[0] ? practise(queue[0].id) : due[0] && revisit(due[0].entry.topic, cardId(due[0].entry));
    const stepsDone = rev ? rev.done.filter(Boolean).length : 0;
    const resuming = !!draft && started(draft);
    const chapter = ordinal(topic);
    const span = finished ? [done!.from, done!.through] : validRange(current) ? [current.from, current.through] : null;
    const pagesToday = spanOf(current);
    const reading = coords(
        !topic.starter && chapter && 'Chapter ' + chapter,
        !topic.starter && span && (span[0] === span[1] ? 'page\u00a0' + span[0] : 'pages\u00a0' + span[0] + '\u2060–\u2060' + span[1]),
    );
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
        {
            key: 'study',
            subject: topic.subject,
            done: finished,
            open: !studyDone,
            kind: 'Study',
            title: label(topic),
            about: coords(names[topic.subject], reading),
            length: coords(clock(plan.study), lead !== 'study' && pagesToday && 'Pages\u00a0' + pagesToday.text.replace('–', '\u2060–\u2060')),
            action: resuming ? (resume.step ? 'Continue writing' : 'Continue reading') : 'Start reading',
            run: () => start(),
        },
        ...(rev
            ? [
                  {
                      key: 'revise',
                      subject: rev.topic.subject,
                      done: rev.next < 0, // one moved to another day is neither done nor open
                      open: !reviseDone,
                      kind: 'Revise',
                      title: label(rev.topic),
                      about: coords(names[rev.topic.subject], pages(rev.topic)),
                      length: stepsDone && !reviseDone ? stepsDone + ' of 3 done' : '30 min',
                      action: stepsDone ? 'Continue: ' + stepNames[rev.next] : 'Start revision',
                      run: () => revise(Math.max(0, rev.next)),
                  },
              ]
            : []),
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
    const tomorrow = lead ? undefined : projectWeek(s, day, 0, { plan })[1]?.reading?.topic;
    // Before it starts, today's revision can be the other finished book instead.
    const other = rev && rev.subjects[(rev.subjects.indexOf(rev.topic.subject) + 1) % rev.subjects.length];
    const swap = rev && other && other !== rev.topic.subject && !rev.done.some(Boolean) && (
        <button className="link swap" onClick={() => setPrefer(other)}>
            Switch to {names[other]}
        </button>
    );
    const now = tasks.find((t) => t.key === lead);
    const upNext = tasks.find((t) => t.open);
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
                    <div className="row profile">
                        <Status />
                    </div>
                </div>
            </header>
            <main className={page === 'Today' ? 'container daily' : 'container'}>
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
                            <div className="nowText">
                                {now ? (
                                    <>
                                        <span className="kind">
                                            {now.kind} · {now.length}
                                        </span>
                                        <h2>{now.title}</h2>
                                        <p>{now.about}</p>
                                        {lead === 'revise' && rev && (
                                            <ol className="three">
                                                {stepNames.map((name, i) => (
                                                    <li key={name}>
                                                        <button
                                                            className={rev.done[i] ? 'done' : undefined}
                                                            aria-current={i === rev.next ? 'step' : undefined}
                                                            onClick={() => revise(i)}
                                                        >
                                                            <b>{rev.done[i] ? <Glyph name="done" label="Done" /> : i + 1}</b>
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
                                            {lead === 'revise' && swap}
                                            {lead === 'study' && (
                                                <button className="link change" onClick={() => go('Subjects')}>
                                                    Change chapter
                                                </button>
                                            )}
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        {run > 0 && <span className="kind">{run}-day streak</span>}
                                        <h2>{minutes || finished ? 'You’re done for today' : 'Day off'}</h2>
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
                        <ol className="dayRow wide" aria-label="The whole day">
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
                                                {t.done ? t.kind : t.key === lead ? 'Now · ' + t.length : t.length}
                                            </small>
                                        </span>
                                    </button>
                                    {t.key === 'revise' && t.key !== lead && swap && (
                                        <button
                                            className="icon daySwap"
                                            aria-label={'Switch to ' + names[other!]}
                                            title={'Switch to ' + names[other!]}
                                            onClick={() => setPrefer(other)}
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
                                                    <small>{t.done ? t.kind : t.kind + ' · ' + t.length}</small>
                                                    {t.key === 'revise' && swap}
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
                        today={{ plan, revising: rev?.topic.subject, revised: !!rev && rev.next < 0 }}
                        openToday={() => go('Today')}
                        settings={() => open('settings')}
                        fit={fit}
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
                {modal === 'practice' && activeCard && (activeCard.kind === 'mcq' ? (
                    <McqPage
                        key={activeCard.id}
                        card={activeCard}
                        close={close}
                        next={
                            queue[0] && queue[0].id !== activeCard.id ? () => practise(queue[0].id) : undefined
                        }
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
                            next={
                                queue[0] && queue[0].id !== activeCard.id
                                    ? () => practise(queue[0].id)
                                    : undefined
                            }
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
                        plan={fit}
                        reading={(n) =>
                            finished
                                ? undefined
                                : draft
                                  ? refit(draft, fit(n).study)
                                  : createDraft(s, topic, fit(n).study)
                        }
                        revises={rev?.topic.subject}
                        asked={asked}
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
                        {question && (
                            <Review
                                key={draftKey}
                                draft={
                                    scratch ?? {
                                        topic: question,
                                        from: reviewFrom,
                                        key: draftKey,
                                        practice,
                                        question: practice
                                            ? exercise(question, reviewFrom, chosenReview?.entry.question).apply
                                            : whole
                                              ? chapterAsk
                                              : (chosenReview?.entry.question ?? guide(question)[0]),
                                        custom: '',
                                        recall: '',
                                        correction: '',
                                        reveal: false,
                                        started: 0,
                                    }
                                }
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
