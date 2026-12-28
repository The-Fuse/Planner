import { sync, usePlan, Connection, Status } from './Connection';
import { Progress, WeeklyTest } from './Progress';
import { PassageContext } from './PassageContext';
import { unfinished } from './learning';
import { PlanConnection, localPlanner } from './PlanConnection';
import { AiButton } from './Coach';
import { exercise, started } from './exam';
import { PlayCard } from './Lab';
import { Week } from './Week';
import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import {
    ChevronDown,
    ListChecks,
    Files,
    BookOpen,
    CalendarDays,
    House,
    Check,
    ChevronRight,
    Clock3,
    Earth,
    History,
    Landmark,
    LibraryBig,
    NotebookPen,
    ArrowRight,
    RotateCcw,
    TrendingUp,
} from 'lucide-react';
import { localToday } from '../day';
import {
    Topic,
    Draft,
    cardId,
    validRange,
    resumePoint,
    Subject,
    budget,
    quick,
    names,
    suggest,
    createDraft,
    finish,
    reviews,
    pickQuick,
    split,
    label,
    ordinal,
} from './model';
import { guide } from './questions';
import { Books, ReviewList, Journal, Settings, IndexEditor } from './Library';
import { Session, Review, Modal, stages } from './Session';
import '@fontsource-variable/inter';
import '@fontsource-variable/lora';
import './study.css';

const nav = [
    ['Today', House],
    ['Week', CalendarDays],
    ['Books', LibraryBig],
    ['Revision', RotateCcw],
    ['Journal', NotebookPen],
    ['Progress', TrendingUp],
] as const;
type Page = (typeof nav)[number][0];
const art = (s: Subject) =>
    s === 'Western Philosophy' ? 'philosophy' : s === 'Geography' ? 'geography' : 'parliament';
function Cover({ subject }: { subject: Subject }) {
    return (
        <div className={'cover ' + art(subject)} aria-hidden="true">
            <div className="binding">
                <span>{names[subject]}</span>
                <img alt="" src={'/' + art(subject) + '.jpg'} />
            </div>
        </div>
    );
}
function TimeSplit({ minutes, step }: { minutes: number; step?: number }) {
    const parts = split(minutes);
    return (
        <div className="flow" aria-label="Planned time by activity">
            <div className="scale" aria-hidden="true">
                {parts.map((n, i) => (
                    <span key={i} style={{ flex: n }} />
                ))}
            </div>
            <div className="legend">
                {parts.map((n, i) => {
                    const { name, icon: Icon } = stages[i];
                    return (
                        <div key={name} aria-current={step === i ? 'step' : undefined}>
                            <Icon />
                            <span>{name}</span>
                            <small>{n} min</small>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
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
    const [, setNow] = useState(() => new Date());

    const [searching, setSearching] = useState(false);
    const [outcome] = useState(() =>
        localPlanner() ? new URLSearchParams(location.search).get('tutor') : null,
    );
    const [modal, open] = useState<
        'settings' | 'study' | 'geo' | 'budget' | 'day' | 'tutor' | 'practice' | 'test' | null
    >(outcome ? 'tutor' : null);
    useEffect(() => {
        if (outcome) window.history.replaceState(null, '', location.pathname);
    }, [outcome]);
    const [passageId, selectPassage] = useState('');
    const [chosenDay, setDay] = useState('');
    const [question, setQuestion] = useState<Topic | null>(null);
    const [card, setCard] = useState('');
    const [message, say] = useState('');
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
                if (page === 'Books') document.querySelector<HTMLInputElement>('.catalog input')?.focus();
                else {
                    setSearching(true);
                    setPage('Books');
                    window.scrollTo(0, 0);
                }
            }
        }
        window.addEventListener('keydown', shortcut);
        return () => window.removeEventListener('keydown', shortcut);
    }, [page, modal, question]);
    function go(p: Page, focus = false) {
        setSearching(focus);
        setPage(p);
        close();
        window.scrollTo(0, 0);
    }
    const minutes = budget(s, date);
    // Preserve the chosen session length when the planner day rolls over mid-session.
    const [pending, setPending] = useState<Draft>();
    const [openCoach, setOpenCoach] = useState(false);
    const [sessionMinutes, setSessionMinutes] = useState(minutes);
    const done = s.journal.filter((e) => e.date === day && !e.quick).at(-1);
    const finished = !!done && !s.selected;
    const topic = s.selected ?? done?.topic ?? suggest(s);
    const draft = s.drafts.find((d) => d.topic.id === topic.id);
    const current = draft ?? createDraft(s, topic, minutes);
    const resume = resumePoint(current, minutes);
    const session = pending ?? current;
    const todayExercise = exercise(topic, current.from, current.cue);
    const parts = split(minutes);
    const hasReviews = Boolean(s.journal.length || s.reviewDrafts.length);
    const reviewList = reviews(s);
    const due = reviewList.filter((x) => x.state.due <= day);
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

    const [playing, play] = useState('');
    const activeCard = s.cards.find((c) => c.id === playing);
    const sourceTopic =
        modal === 'test'
            ? s.assessments[0]?.items.find((q) => !q.rating)?.topic
            : modal === 'practice'
              ? activeCard?.topic
              : (question ?? (modal === 'study' ? session.topic : undefined));
    const passages = s.passages.filter((p) => p.topic.id === sourceTopic?.id);
    const queue = s.cards
        .filter((c) => c.chosen === -1 || (c.due && c.due <= day))
        .sort((a, b) => (a.due ?? day).localeCompare(b.due ?? day));
    function practise(id: string) {
        if (!s.cards.some((c) => c.id === id)) return;
        play(id);
        open('practice');
    }
    const activeDate = chosenDay ? parseISO(chosenDay) : date;
    const otherDue = due.filter((x) => x.entry.topic.id !== topic.id);
    const spare = otherDue.find((x) => ['hard', 'again'].includes(x.entry.rating)) ?? otherDue[0];
    const otherSubjects = quick.filter((subject) => subject !== topic.subject);
    const spareTopic =
        spare?.entry.topic ??
        pickQuick(s, otherSubjects[s.journal.filter((e) => e.quick).length % otherSubjects.length], day);
    function change(d: Draft) {
        setPending(undefined);
        update({ selected: d.topic, drafts: [...s.drafts.filter((x) => x.topic.id !== d.topic.id), d] });
    }
    function start(t: Topic = topic, coach = false) {
        if (!minutes && !coach) {
            open('budget');
            return;
        }
        const reading = s.drafts.find((d) => d.topic.id === t.id) ?? createDraft(s, t, minutes);
        setOpenCoach(coach);
        setPending({ ...reading, step: resumePoint(reading, minutes).step });
        setSessionMinutes(minutes);
        if (!coach) {
            setPage('Today');
            window.scrollTo(0, 0);
        }
        open('study');
    }
    function choose(t: Topic) {
        update({ selected: t });
        go('Today');
    }
    function setTime(n: number, d = day) {
        update({ days: { ...s.days, [d]: n } });
        close();
    }
    const quickPanel = (
        <section className="panel revision">
            <h2>Five-minute recall</h2>
            {quick
                .map((x) => pickQuick(s, x, day))
                .map((t) => {
                    const Icon =
                        t.subject === 'Polity'
                            ? Landmark
                            : t.subject === 'Economy'
                              ? TrendingUp
                              : t.subject === 'History'
                                ? History
                                : RotateCcw;
                    return (
                        <button key={t.id} className="item" onClick={() => setQuestion(t)}>
                            <span
                                className={
                                    'tile ' +
                                    (t.subject === 'Polity'
                                        ? 'blue'
                                        : t.subject === 'Economy'
                                          ? 'mint'
                                          : t.subject === 'History'
                                            ? 'gold'
                                            : 'purple')
                                }
                            >
                                <Icon />
                            </span>
                            <div className="grow">
                                <h3>{names[t.subject]}</h3>
                                <small>{label(t).replace(/^\((.*)\)$/, '$1')}</small>
                            </div>
                            <ChevronRight />
                        </button>
                    );
                })}
        </section>
    );
    return (
        <div className="planner">
            <header>
                <div className="container bar">
                    <button className="brand" onClick={() => go('Today')}>
                        <BookOpen />
                        UPSC Planner
                    </button>
                    <nav aria-label="Planner">
                        {nav.map(([key, Icon]) => (
                            <button
                                key={key}
                                aria-current={key === page ? 'page' : undefined}
                                onClick={() => go(key)}
                            >
                                <Icon />
                                {key}
                            </button>
                        ))}
                    </nav>
                    <div className="row profile">
                        <Status />
                        <button
                            className="avatar"
                            aria-label="Settings"
                            title="Study settings"
                            onClick={() => open('settings')}
                        >
                            {s.name.charAt(0).toUpperCase()}
                        </button>
                    </div>
                </div>
            </header>
            <main className={page === 'Today' ? 'container daily' : 'container'}>
                {page !== 'Today' && (
                    <div className="heading">
                        <h1>
                            {page === 'Week'
                                ? 'Weekly plan'
                                : page === 'Books'
                                  ? 'My books'
                                  : page === 'Progress'
                                    ? 'Understanding'
                                    : page === 'Journal'
                                      ? 'Study journal'
                                      : 'Revision'}
                        </h1>
                        {(page === 'Week' || page === 'Progress') && (
                            <button className="secondary" onClick={() => open('test')}>
                                <ListChecks />
                                {unfinished(s.assessments[0]) ? 'Resume test' : 'Weekly test'}
                            </button>
                        )}
                        {page === 'Books' && (
                            <button className="secondary" onClick={() => open('geo')}>
                                <Earth /> Geography index
                            </button>
                        )}
                    </div>
                )}
                {page === 'Today' && (
                    <div className="agenda">
                        <div className="dayline">
                            <time dateTime={day}>{format(date, 'EEEE, d MMMM')}</time>
                            <div className="timeSummary">
                                {minutes > 0 && !finished && (
                                    <span className="dayParts">
                                        {parts.map((m, i) => {
                                            const Icon = stages[i].icon;
                                            return (
                                                <span
                                                    title={stages[i].name}
                                                    aria-label={stages[i].name + ' ' + m + ' minutes'}
                                                    key={i}
                                                >
                                                    <Icon />
                                                    {m}m
                                                </span>
                                            );
                                        })}
                                    </span>
                                )}
                                <button
                                    className="secondary budget"
                                    title="Change today’s study time"
                                    onClick={() => open('budget')}
                                >
                                    <Clock3 />
                                    {minutes ? minutes + ' min' : 'Rest day'}
                                    <ChevronDown />
                                </button>
                            </div>
                        </div>
                        <section className={label(topic).length > 45 ? 'feature long' : 'feature'}>
                            <div className="focusText">
                                <button
                                    className="subjectChoice"
                                    title="Find a chapter (⌘K or /)"
                                    onClick={() => go('Books', true)}
                                >
                                    <span>
                                        {names[topic.subject]}
                                        {topic.starter ? (
                                            ' · Practice'
                                        ) : (
                                            <span className="focusPages">
                                                {ordinal(topic) && 'Ch. ' + ordinal(topic) + ' · '}
                                                {finished
                                                    ? 'pp. ' + done!.from + '–' + done!.through
                                                    : !validRange(current)
                                                      ? 'Set pages'
                                                      : current.from === current.through
                                                        ? 'p. ' + current.from
                                                        : 'pp. ' + current.from + '–' + current.through}
                                            </span>
                                        )}
                                    </span>
                                    <ChevronDown />
                                </button>
                                <h1>{!minutes && !finished ? 'Time to recharge' : label(topic)}</h1>
                                <p>
                                    {finished
                                        ? 'Saved to your journal. You can stop here for today.'
                                        : !minutes
                                          ? 'Your place is saved. No extra reading tomorrow.'
                                          : resume.step === 2
                                            ? todayExercise.apply
                                            : todayExercise.question}
                                </p>
                                <div className="todayActions">
                                    <button
                                        className="primary begin"
                                        onClick={() =>
                                            finished ? go('Journal') : !minutes ? open('budget') : start()
                                        }
                                    >
                                        {finished
                                            ? 'View journal'
                                            : !minutes
                                              ? 'Set time'
                                              : draft && started(draft)
                                                ? 'Resume ' +
                                                  ['reading', 'recall', 'writing'][resume.step] +
                                                  (resume.left ? ' · ' + resume.left + ' min' : '')
                                                : 'Start session'}{' '}
                                        <ArrowRight />
                                    </button>
                                    <AiButton open={() => start(topic, true)}>AI study guide</AiButton>
                                </div>
                            </div>
                            <Cover subject={topic.subject} />
                        </section>
                        {queue[0] ? (
                            <button className="spare" onClick={() => practise(queue[0].id)}>
                                <RotateCcw />
                                <span>{queue.length} to review</span>
                                <span className="spareQuestion">
                                    {queue[0].focus || label(queue[0].topic)}
                                </span>
                                <ChevronRight />
                            </button>
                        ) : (
                            <button
                                className="spare"
                                onClick={() => revisit(spareTopic, spare ? cardId(spare.entry) : undefined)}
                            >
                                <RotateCcw />
                                <span>5 min · {names[spareTopic.subject]}</span>
                                <span className="spareQuestion">
                                    {spare?.entry.question ?? guide(spareTopic)[0]}
                                </span>
                                <ChevronRight />
                            </button>
                        )}
                    </div>
                )}
                {page === 'Week' && (
                    <Week
                        s={s}
                        day={day}
                        start={start}
                        revision={() => go('Revision')}
                        edit={(iso) => {
                            setDay(iso);
                            open('day');
                        }}
                        practice={(t, id) => {
                            revisit(t, id, true);
                        }}
                    />
                )}
                {page === 'Books' && (
                    <Books
                        s={s}
                        focusSearch={searching}
                        start={minutes ? start : undefined}
                        ask={(t) => start(t, true)}
                        choose={choose}
                        review={revisit}
                    />
                )}
                {page === 'Revision' && s.cards.length > 0 && (
                    <section className="panel savedNotes">
                        <h2>Question bank · {queue.length} ready</h2>
                        {[...queue, ...s.cards.filter((c) => !queue.includes(c))].map((c) => (
                            <button key={c.id} className="item bankRow" onClick={() => practise(c.id)}>
                                {c.kind === 'mcq' ? <ListChecks /> : <Files />}
                                <div className="grow">
                                    <h3>{c.original?.trim() || c.question}</h3>
                                    <small>
                                        {label(c.topic)} · {c.kind === 'mcq' ? 'Prelims' : 'PYQ'} ·{' '}
                                        {c.chosen < 0
                                            ? 'Resume'
                                            : c.due
                                              ? c.due <= day
                                                  ? 'Due today'
                                                  : 'Review ' + format(parseISO(c.due), 'd MMM')
                                              : 'Complete'}
                                    </small>
                                </div>
                                <ChevronRight />
                            </button>
                        ))}
                    </section>
                )}
                {page === 'Revision' && (
                    <div className={hasReviews ? 'grid' : 'quickOnly'}>
                        {hasReviews && <ReviewList s={s} day={day} review={revisit} />}
                        {quickPanel}
                    </div>
                )}
                {page === 'Journal' && <Journal update={update} s={s} review={revisit} />}
                {page === 'Progress' && (
                    <Progress s={s} day={day} review={revisit} retry={practise} books={() => go('Books')} />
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
                    <WeeklyTest s={s} day={day} close={close} progress={() => go('Progress')} />
                )}
                {modal === 'practice' && activeCard && (
                    <Modal full title={activeCard.kind === 'mcq' ? 'Prelims' : 'PYQ practice'} close={close}>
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
                )}
                {modal === 'tutor' && (
                    <Modal title="ChatGPT tutor" close={close}>
                        <PlanConnection outcome={outcome ?? undefined} />
                    </Modal>
                )}
                {modal === 'geo' && <IndexEditor s={s} update={update} close={close} />}
                {modal === 'settings' && <Settings s={s} update={update} close={close} />}
                {(modal === 'budget' || modal === 'day') && (
                    <Modal
                        title={modal === 'day' ? format(activeDate, 'EEEE, d MMMM') : 'Today’s focus time'}
                        close={close}
                    >
                        {modal === 'day' &&
                            s.journal
                                .filter((x) => x.date === chosenDay)
                                .map((e, i) => (
                                    <p key={i}>
                                        {label(e.topic)} ·{' '}
                                        {e.weekly
                                            ? 'Weekly test'
                                            : e.practice
                                              ? 'Timed answer'
                                              : e.quick
                                                ? 'Quick revision'
                                                : 'Focused study'}
                                    </p>
                                ))}
                        {modal === 'day' && chosenDay < day ? (
                            <p>Past days stay as they are. There’s nothing to catch up on.</p>
                        ) : (
                            <>
                                {modal === 'budget' && minutes > 0 && (
                                    <TimeSplit minutes={minutes} step={draft?.step} />
                                )}
                                <p>
                                    Choose a time that fits around work. Taking a rest day keeps your place.
                                </p>
                                <div className="tabs">
                                    {[0, 15, 30, 45, 60, 90, 120, 150, 180].map((n) => (
                                        <button
                                            key={n}
                                            aria-pressed={
                                                (modal === 'day' ? budget(s, activeDate) : minutes) === n
                                            }
                                            onClick={() => setTime(n, modal === 'day' ? chosenDay : day)}
                                        >
                                            {n ? n + ' min' : 'Rest day'}
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}
                    </Modal>
                )}
                {modal === 'study' && (
                    <Session
                        draft={session}
                        openCoach={openCoach}
                        previous={s.journal.findLast((e) => e.topic.id === session.topic.id)}
                        minutes={sessionMinutes}
                        change={change}
                        close={close}
                        review={chosenReview?.state}
                        save={(rating) => {
                            update(
                                finish(
                                    s,
                                    session,
                                    day,
                                    rating,
                                    exercise(session.topic, session.from, session.cue).question,
                                ),
                            );
                            close();
                            say('Session added to your journal');
                        }}
                    />
                )}
                {question && (
                    <Review
                        draft={
                            scratch ?? {
                                topic: question,
                                from: reviewFrom,
                                key: draftKey,
                                practice,
                                question: practice
                                    ? exercise(question, reviewFrom, chosenReview?.entry.question).apply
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
                                        recall,
                                        correction: correction || prev?.correction || '',
                                    },
                                    day,
                                    r,
                                    prompt,
                                    true,
                                    practice,
                                ),
                            });
                            close();
                            say('Review added to your journal');
                        }}
                    />
                )}
            </PassageContext.Provider>
            {message && (
                <div role="status">
                    <Check />
                    {message}
                </div>
            )}
        </div>
    );
}
