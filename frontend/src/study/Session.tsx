import { AiButton, Brief, Drill, PaperLink } from './Coach';
import { BookSource } from './BookSource';
import { exercise, started as hasStarted, examTopics } from './exam';
import { Lab, SaveNote } from './Lab';
import { Status } from './Connection';
import { FeedbackText, Responses } from './PlanConnection';
import { Tutor } from './Tutor';
import { useState, useEffect, useRef, ReactNode } from 'react';
import {
    ArrowLeft,
    ArrowRight,
    X,
    Pause,
    Play,
    ExternalLink,
    Check,
    BookOpen,
    Brain,
    PenLine,
} from 'lucide-react';
import { validRange, Entry, ReviewDraft, Draft, Rating, Topic, label, pages, split } from './model';
import { guide, papers } from './questions';
import { localToday } from '../day';
import { seedState, previewInterval, ReviewState } from '../revision';
export const stages = [
    {
        name: 'Deep reading',
        icon: BookOpen,
        style: 'blue',
        detail: 'Find the main argument and a supporting example.',
    },
    {
        name: 'Active recall',
        icon: Brain,
        style: 'purple',
        detail: 'Close the book and explain the idea in your own words.',
    },
    {
        name: 'Answer writing',
        icon: PenLine,
        style: 'gold',
        detail: 'Apply the idea to a Mains-style question.',
    },
];
export function Modal({
    children,
    full = false,
    close,
    title,
}: {
    children: ReactNode;
    full?: boolean;
    close?: () => void;
    title: string;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const el = ref.current!;
        el.showModal();
        return () => el.close();
    }, []);
    return (
        <dialog
            ref={ref}
            className={full ? 'workspace' : undefined}
            aria-label={title}
            onCancel={(e) => {
                e.preventDefault();
                if (!full) close?.();
            }}
        >
            {full ? (
                <div className="workHeader">
                    <button className="secondary" onClick={close}>
                        <ArrowLeft /> Exit
                    </button>
                    <h2>{title}</h2>
                    <Status />
                </div>
            ) : (
                <div className="row between">
                    <h2>{title}</h2>
                    {close && (
                        <button className="icon" aria-label="Close" onClick={close}>
                            <X />
                        </button>
                    )}
                </div>
            )}
            {full ? <div className="workBody">{children}</div> : children}
        </dialog>
    );
}
function Ratings({ save, review }: { save: (r: Rating) => void; review?: ReviewState }) {
    return (
        <>
            <h3>How well could you explain it?</h3>
            <div className="ratings">
                {(['again', 'hard', 'good', 'easy'] as const).map((r, i) => {
                    const gap = previewInterval(review ?? seedState(localToday()), r);
                    return (
                        <button key={r} onClick={() => save(r)}>
                            {['Blank', 'With help', 'On my own', 'Could teach'][i]}
                            <small>{gap === 1 ? 'Tomorrow' : 'In ' + gap + ' days'}</small>
                        </button>
                    );
                })}
            </div>
        </>
    );
}
export function Review({
    draft,
    change,
    review,
    close,
    save,
    previous,
}: {
    draft: ReviewDraft;
    change: (d: ReviewDraft) => void;
    review?: ReviewState;
    close: () => void;
    save: (rating: Rating, recall: string, correction: string, prompt: string) => void;
    previous?: string;
}) {
    const { topic, from, practice, question, recall, correction, reveal, custom, started } = draft;
    const [left, setLeft] = useState(() =>
        started ? Math.max(0, 600 - Math.floor((Date.now() - started) / 1000)) : 600,
    );
    useEffect(() => {
        if (!started || reveal) return;
        const id = setInterval(
            () => setLeft(Math.max(0, 600 - Math.floor((Date.now() - started) / 1000))),
            1000,
        );
        return () => clearInterval(id);
    }, [started, reveal]);
    const prompt = custom.trim() || question;
    if (practice && !started)
        return (
            <Modal full title="Timed answer" close={close}>
                <p>{label(topic)} · 10 minutes</p>
                <h2>{question}</h2>
                <Drill draft={draft} previous={previous} change={change} />
                <p>Use this practice prompt or choose a related question from a past paper.</p>
                {examTopics(topic).map((item) => (
                    <div className="examLine" key={item.source}>
                        <div>
                            {item.angle} {item.related && ' · Related'}
                            <br />
                            <PaperLink item={item} />
                        </div>
                        <button
                            className="pick"
                            onClick={() =>
                                change({ ...draft, custom: exercise(topic, from, item.cue).apply })
                            }
                        >
                            Practise theme
                        </button>
                    </div>
                ))}
                <a className="link" href={papers} target="_blank" rel="noreferrer">
                    UPSC past papers <ExternalLink />
                </a>
                <textarea
                    maxLength={1000}
                    aria-label="Past question"
                    value={custom}
                    onChange={(e) => change({ ...draft, custom: e.target.value })}
                    placeholder="Optional · Paste a past question or select a practice theme"
                />
                <button className="primary" onClick={() => change({ ...draft, started: Date.now() })}>
                    Start writing <ArrowRight />
                </button>
            </Modal>
        );
    return (
        <Modal full title={practice ? 'Timed answer' : 'Quick revision'} close={close}>
            <p className="meta">
                {topic.subject} · {pages(topic)}
                {from > 0 && !topic.starter ? ' · Review from p. ' + from : ''}
            </p>
            <h2>{label(topic)}</h2>
            <p>{prompt}</p>
            {!practice && !reveal && <Drill draft={draft} previous={previous} change={change} />}
            {practice && !reveal && (
                <strong>
                    {left
                        ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0')
                        : 'Time’s up · Finish your thought'}
                </strong>
            )}
            <textarea
                aria-label="Quick recall"
                rows={practice ? 7 : 3}
                placeholder={
                    practice
                        ? 'Write your answer or note the outline from your paper…'
                        : 'Answer from memory, or say it out loud…'
                }
                maxLength={25000}
                value={recall}
                onChange={(e) => change({ ...draft, recall: e.target.value })}
            />
            {!reveal ? (
                <button
                    className="primary"
                    disabled={practice && !recall.trim()}
                    onClick={() => change({ ...draft, reveal: true })}
                >
                    {practice ? 'Review my answer' : 'Check my recall'} <ArrowRight />
                </button>
            ) : (
                <>
                    <div className="callout">
                        {practice
                            ? 'Check the question’s command word. Did you answer every part and give a specific example?'
                            : 'Compare with your source.'}{' '}
                        {!custom.trim() &&
                            (practice ? guide(topic, from)[2] : exercise(topic, from, prompt).check)}
                        {previous && <p>Last note · {previous}</p>}
                    </div>
                    <Tutor
                        footer={(text) => (
                            <SaveNote topic={topic} text={prompt + '\n\n' + text} title="Revision feedback" />
                        )}
                        topic={topic}
                        question={prompt}
                        response={recall}
                        mains={practice}
                    />
                    <textarea
                        aria-label="Correction"
                        placeholder="One correction or example to remember…"
                        maxLength={25000}
                        value={correction}
                        onChange={(e) => change({ ...draft, correction: e.target.value })}
                    />
                    {practice && !correction.trim() ? (
                        <p>Write down one change you’ll make next time.</p>
                    ) : (
                        <Ratings review={review} save={(r) => save(r, recall, correction, prompt)} />
                    )}
                </>
            )}
        </Modal>
    );
}
function pageNumber(value: string) {
    return /^\d{1,5}$/.test(value) ? Number(value) : 0;
}
export function Session({
    draft,
    previous,
    openCoach,
    minutes,
    change,
    close,
    save,
    review,
}: {
    draft: Draft;
    previous?: Entry;
    openCoach: boolean;
    minutes: number;
    change: (d: Draft) => void;
    close: () => void;
    save: (rating: Rating) => void;
    review?: ReviewState;
}) {
    const { step, topic, from, through, answer, recall } = draft;
    const [show, setShow] = useState(false);
    const [view, setView] = useState<'brief' | 'ai' | 'work'>(() =>
        openCoach ? 'ai' : hasStarted(draft) ? 'work' : 'brief',
    );
    const [book, setBook] = useState(false);
    const [begun, begin] = useState(() => hasStarted(draft));
    const replies = useRef<Responses>(new Map()).current;
    const [running, run] = useState(true);
    useEffect(() => {
        document.querySelector('dialog')?.scrollTo(0, 0);
    }, [step, show, view, book]);
    const times = split(minutes);
    const last = step === times.length - 1;
    const [clock, setClock] = useState(draft.seconds[step]);
    const remaining = Math.max(0, times[step] * 60 - clock);
    function withTime() {
        const seconds = [...draft.seconds] as Draft['seconds'];
        seconds[step] = clock;
        return { ...draft, seconds };
    }
    function exit() {
        if (view === 'work') change(withTime());
        close();
    }
    const tick = useRef({ draft, change });
    tick.current = { draft, change };
    useEffect(() => {
        if (!running || show || book || view !== 'work' || !remaining) return;
        const end = Date.now() + remaining * 1000;
        const id = setInterval(() => {
            if (document.hidden) return;
            const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
            const { draft, change } = tick.current;
            const seconds = [...draft.seconds] as Draft['seconds'];
            seconds[step] = times[step] * 60 - left;
            if (left === 0) {
                run(false);
                clearInterval(id);
            }
            setClock(seconds[step]);
            if (left === 0 || seconds[step] - draft.seconds[step] >= 30) change({ ...draft, seconds });
        }, 1000);
        return () => clearInterval(id);
    }, [running, step, show, minutes, view, book]);
    if (book)
        return (
            <Modal full title="Chapter context" close={() => setBook(false)}>
                <BookSource topic={topic} back={() => setBook(false)} />
            </Modal>
        );
    const sourceButton = (
        <button className="link" onClick={() => setBook(true)}>
            <BookOpen /> Chapter context
        </button>
    );
    const { question: q, apply, check, selected } = exercise(topic, from, draft.cue);
    if (view !== 'work')
        return (
            <Modal
                full
                title={view === 'brief' ? (begun ? 'Topics & papers' : 'Before you read') : 'AI study guide'}
                close={exit}
            >
                <div className="row between wrap">
                    <p className="meta">
                        {topic.subject} · {label(topic)}
                        {!topic.starter && validRange(draft) && ' · pp. ' + from + '–' + through}
                    </p>
                    {view === 'ai' && sourceButton}
                </div>
                {view === 'brief' ? (
                    <Brief draft={draft} previous={previous} change={change} />
                ) : (
                    <Lab
                        draft={draft}
                        previous={previous}
                        change={change}
                        minutes={minutes}
                        replies={replies}
                        resume={() => setView('work')}
                    />
                )}
                <div className="briefActions">
                    {view === 'brief' ? (
                        <AiButton open={() => setView('ai')}>AI study guide</AiButton>
                    ) : (
                        <button className="link" onClick={() => setView('brief')}>
                            Topics & papers
                        </button>
                    )}
                    {minutes > 0 && (
                        <button
                            className="primary"
                            onClick={() => {
                                change(withTime());
                                begin(true);
                                setView('work');
                            }}
                        >
                            {begun
                                ? 'Back to ' + ['reading', 'recall', 'writing'][step]
                                : 'Start reading · ' + times[0] + ' min'}{' '}
                            <ArrowRight />
                        </button>
                    )}
                </div>
            </Modal>
        );
    function help(next: 'ai' | 'brief') {
        change(withTime());
        setView(next);
    }
    function move(step: number) {
        change({ ...withTime(), step });
        setClock(draft.seconds[step]);
        run(true);
        setShow(false);
    }
    const field = (['note', 'recall', 'answer'] as const)[step];
    const probeKey = step === 1 ? 'recallProbe' : 'writingProbe';
    const probe = step > 0 ? draft[probeKey] : undefined;
    const prompt =
        step === 0
            ? 'Read to answer this question. Stop at a natural break.'
            : step === 1
              ? 'Close your book. Explain the idea and give your own example.'
              : minutes < 45
                ? 'Sketch a short answer in three points.'
                : 'Draft a 150-word answer. You can write on paper and record the outline here.';
    return (
        <Modal full title={show ? 'Check your understanding' : stages[step].name} close={exit}>
            <div className="progressRail">
                {times.map((time, i) => {
                    const Icon = stages[i].icon;
                    return (
                        <span key={i} aria-current={i === step ? 'step' : undefined} title={stages[i].name}>
                            <Icon />
                            {['Read', 'Recall', 'Write'][i]} · {time}m
                        </span>
                    );
                })}
            </div>
            <p className="meta">
                {topic.subject} · {label(topic)}
            </p>
            {!show ? (
                <>
                    <div className="row between">
                        <small>
                            {topic.starter
                                ? 'Practice'
                                : validRange(draft)
                                  ? 'pp. ' + from + '–' + through
                                  : 'Set pages'}
                        </small>
                        <button
                            className="timer"
                            title={running ? 'Pause timer' : 'Resume timer'}
                            disabled={!remaining}
                            onClick={() => {
                                change(withTime());
                                run(!running);
                            }}
                        >
                            {running && remaining > 0 ? <Pause /> : <Play />}
                            {remaining
                                ? String(Math.floor(remaining / 60)).padStart(2, '0') +
                                  ':' +
                                  String(remaining % 60).padStart(2, '0')
                                : 'Time’s up'}
                        </button>
                    </div>
                    <p>{prompt}</p>
                    <h2>{step === 2 ? apply : q}</h2>
                    <div className="studyHelp">
                        <AiButton open={() => help('ai')}>
                            {['AI study guide', 'AI recall coach', 'AI writing coach'][step]}
                        </AiButton>
                        {!step && (
                            <button className="link" onClick={() => help('brief')}>
                                Past exam topics
                            </button>
                        )}
                    </div>
                    {!step && !topic.starter && (
                        <div className="pageFields">
                            <label>
                                Start page
                                <input
                                    type="number"
                                    min={topic.start}
                                    max={topic.end}
                                    value={from || ''}
                                    onChange={(e) =>
                                        change({
                                            ...draft,
                                            from: pageNumber(e.target.value),
                                            through: Math.min(
                                                topic.end,
                                                Math.max(through, pageNumber(e.target.value)),
                                            ),
                                        })
                                    }
                                />
                            </label>
                            <label>
                                Last page read
                                <input
                                    type="number"
                                    min={from}
                                    max={topic.end}
                                    value={through || ''}
                                    onChange={(e) =>
                                        change({ ...draft, through: pageNumber(e.target.value) })
                                    }
                                />
                            </label>
                            <small>Chapter {pages(topic)}. Adjust the estimate before moving on.</small>
                        </div>
                    )}
                    {!step && (
                        <details className="extra">
                            <summary>Reading notes & my own question</summary>

                            {!step && (
                                <label>
                                    My recall question (optional)
                                    <input
                                        value={draft.cue ?? ''}
                                        maxLength={500}
                                        placeholder="Ask about the idea you actually read…"
                                        onChange={(e) =>
                                            change({ ...draft, cue: e.target.value, aiFocus: undefined })
                                        }
                                    />
                                </label>
                            )}
                            <textarea
                                aria-label="Reading notes"
                                rows={3}
                                maxLength={25000}
                                placeholder="A connection or detail to revisit…"
                                value={draft.note}
                                onChange={(e) => change({ ...draft, note: e.target.value })}
                            />
                        </details>
                    )}
                    {probe && (
                        <aside className="prior pinnedProbe">
                            <button
                                className="icon"
                                aria-label="Remove coach prompt"
                                onClick={() => change({ ...draft, [probeKey]: undefined })}
                            >
                                <X />
                            </button>
                            <FeedbackText text={probe} />
                        </aside>
                    )}
                    {step !== 0 && (
                        <textarea
                            key={field}
                            aria-label={stages[step].name}
                            rows={step === 2 ? 7 : 4}
                            value={draft[field]}
                            maxLength={25000}
                            placeholder={
                                [
                                    'Optional reading notes or a question to revisit…',
                                    'What do you remember? Write even if you’re unsure…',
                                    'Your answer or a brief outline…',
                                ][step]
                            }
                            onChange={(e) => change({ ...draft, [field]: e.target.value })}
                        />
                    )}
                    {step === 2 && (
                        <small className="wordCount">{answer.trim().match(/\S+/g)?.length ?? 0} words</small>
                    )}
                    {step === 2 &&
                        (selected ? (
                            <PaperLink item={selected} />
                        ) : (
                            <button className="link" onClick={() => help('brief')}>
                                Past exam topics
                            </button>
                        ))}
                    {!validRange(draft) && (
                        <p role="alert">Set both pages inside this chapter, in reading order.</p>
                    )}
                    {step === 2 && !recall.trim() && (
                        <p role="alert">Go back and record your recall first.</p>
                    )}
                    <div className="actions">
                        {step > 0 && (
                            <button className="secondary" onClick={() => move(step - 1)}>
                                Back
                            </button>
                        )}

                        <button
                            className="primary"
                            disabled={
                                !validRange(draft) ||
                                (step === 1 && !recall.trim()) ||
                                (step === 2 && (!answer.trim() || !recall.trim()))
                            }
                            onClick={() => (last ? (change(withTime()), setShow(true)) : move(step + 1))}
                        >
                            {last ? 'Self-check' : step === 0 ? 'Start recall' : 'Write answer'}{' '}
                            <ArrowRight />
                        </button>
                    </div>
                </>
            ) : (
                <>
                    <h2>{step === 1 ? q : apply}</h2>
                    <div className="callout">{check}</div>
                    <p className="writing">{step === 1 ? recall : answer}</p>
                    <Tutor
                        footer={(text) => (
                            <SaveNote
                                topic={topic}
                                text={(step === 1 ? q : apply) + '\n\n' + text}
                                title="Session feedback"
                            />
                        )}
                        replies={replies}
                        topic={topic}
                        question={step === 1 ? q : apply}
                        response={step === 1 ? recall : answer}
                        mains={step === 2}
                    />
                    <label>
                        After checking your book, what would you add or correct?
                        <textarea
                            maxLength={25000}
                            value={draft.correction}
                            placeholder="A missing link, better example or remaining doubt…"
                            onChange={(e) => change({ ...draft, correction: e.target.value })}
                        />
                    </label>
                    <Ratings review={review} save={save} />
                    <div className="row between">
                        <button className="link" onClick={() => setShow(false)}>
                            Edit answer
                        </button>
                        <small>
                            <Check /> A rating saves this session
                        </small>
                    </div>
                </>
            )}
        </Modal>
    );
}
