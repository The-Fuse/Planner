import './session.css';
import './focus.css';
import { words } from './Coach';
import { exercise } from './exam';
import { Pyqs } from './Pyqs';
import { Pyq, askedLine, loadPyqs, nextPyq, wordGoal } from './pyq';
import { useHelper } from './Helper';
import { Explain } from './Explain';
import { PassageContext } from './PassageContext';
import { Responses, directTutor } from './PlanConnection';
import { PromptBox } from './Tutor';
import { CheckedCopy, liveCopy } from './CheckedCopy';
import { Evaluation, evaluationPrompt } from './evaluation';
import { Glyph } from './Glyph';
import { Handwritten, usePhotos, writeHere } from './Handwritten';
import { Cover } from './Cover';
import { AnswerPlan } from './Beside';
import { useSwipe } from './swipe';
import { useWide } from './wide';
import { useState, useEffect, useRef, useContext, ReactNode } from 'react';
import { validRange, Entry, Draft, Rating, halves, label } from './model';
import { localToday } from '../day';
import { seedState, previewInterval, ReviewState } from '../revision';
export function Modal({
    children,
    full = false,
    close,
    title,
    mark,
    bare = false,
    under,
    beside = false,
}: {
    children: ReactNode;
    full?: boolean;
    bare?: boolean; // the page draws its own header
    close?: () => void;
    title: string;
    mark?: ReactNode; // a data mark for the work header, such as the timer
    under?: string; // the button that opens it: on a wide screen it drops down from there
    beside?: boolean; // open next to it instead, so what is around it stays in view
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const el = ref.current!;
        const place = () => {
            const at = under && document.querySelector(under)?.getBoundingClientRect();
            const drop = !!at && at.width > 0 && matchMedia('(min-width: 900px)').matches;
            el.classList.toggle('drop', drop);
            if (!drop) return;
            const wide = document.documentElement.clientWidth;
            if (beside) {
                el.style.setProperty('--top', '16px'); // its full height first, then as low as fits
                const top = Math.min(at.top, window.innerHeight - el.offsetHeight - 16);
                const right = at.right + 10 + el.offsetWidth < wide ? wide - at.right - 10 - el.offsetWidth : wide - at.left + 10;
                el.style.setProperty('--top', Math.max(16, top) + 'px');
                el.style.setProperty('--right', right + 'px');
                return;
            }
            el.style.setProperty('--top', at.bottom + 10 + 'px');
            el.style.setProperty('--right', document.documentElement.clientWidth - at.right + 'px');
        };
        place();
        window.addEventListener('resize', place);
        el.showModal();
        if (beside) place(); // now it has a size
        el.focus(); // the panel itself, or the browser picks its first button and rings it
        // Once open, the painting stays still when the work beside it changes.
        const id = setTimeout(() => (el.dataset.settled = ''), 1500);
        return () => {
            clearTimeout(id);
            window.removeEventListener('resize', place);
            el.close();
        };
    }, []);
    return (
        <dialog
            ref={ref}
            tabIndex={-1}
            className={full ? (bare ? 'workspace bare' : 'workspace') : undefined}
            aria-label={title}
            onPointerDown={(e) => {
                // A drop-down has no cover, so a click anywhere else puts it away.
                const box = ref.current!.getBoundingClientRect();
                const inside =
                    e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
                if (e.target === ref.current && !inside && ref.current.classList.contains('drop')) close?.();
            }}
            onCancel={(e) => {
                e.preventDefault();
                if (!full) close?.();
            }}
        >
            {bare ? null : full ? (
                <div className="workHeader">
                    <button className="icon" aria-label="Exit" title="Exit" onClick={close}>
                        <Glyph name="back" />
                    </button>
                    <h2>{title}</h2>
                    <div className="workMarks">{mark}</div>
                </div>
            ) : (
                <div className="row between">
                    <h2>{title}</h2>
                    {close && (
                        <button className="icon" aria-label="Close" onClick={close}>
                            <Glyph name="close" />
                        </button>
                    )}
                </div>
            )}
            {full && !bare ? <div className="workBody">{children}</div> : children}
        </dialog>
    );
}
export const mmss = (seconds: number) =>
    String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
// Did it come back or not? The answer decides when the question returns.
export function Ratings({
    save,
    review,
    lead,
}: {
    save: (r: Rating) => void;
    review?: ReviewState;
    lead?: 'again' | 'good'; // the likelier answer is the filled button; none until the check is back
}) {
    return (
        <div className="verdict">
            {(['again', 'good'] as const).map((r) => {
                const gap = previewInterval(review ?? seedState(localToday()), r);
                return (
                    <button key={r} data-lead={r === lead || undefined} onClick={() => save(r)}>
                        <Glyph name={r === 'good' ? 'done' : 'undo'} />
                        <span>
                            {r === 'good' ? 'Got it' : 'Missed it'}
                            <small>{gap === 1 ? 'Back tomorrow' : 'Back in ' + gap + ' days'}</small>
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
function pageNumber(value: string) {
    return /^\d{1,5}$/.test(value) ? Number(value) : 0;
}
// Which question is open. Never more than five dots: a small one at an end means there are more that way.
function Dots({ count, at }: { count: number; at: number }) {
    const first = Math.max(0, Math.min(at - 2, count - 5));
    const last = Math.min(count, first + 5) - 1;
    return (
        <span className="dots" aria-hidden="true">
            {Array.from({ length: last - first + 1 }, (_, n) => first + n).map((i) => (
                <i
                    key={i}
                    data-on={i === at || undefined}
                    data-more={(i === first && first > 0) || (i === last && last < count - 1) || undefined}
                />
            ))}
        </span>
    );
}
// One question, three steps on one page: read for it, write it with the book closed, fix the gap.
const steps = [
    { name: 'Read' },
    { name: 'Write' },
    { name: 'Fix' },
] as const;
export function Session({
    draft,
    previous,
    used,
    minutes,
    change,
    close,
    save,
    review,
}: {
    draft: Draft;
    previous?: Entry;
    used: string[];
    minutes: number;
    change: (d: Draft) => void;
    close: () => void;
    save: (rating: Rating, question: string) => void;
    review?: ReviewState;
}) {
    const { topic, from, through, answer } = draft;
    const writing = draft.step > 0;
    const slot = writing ? 2 : 0; // where this step's time is kept
    const [fixing, fix] = useState(false);
    const at = fixing ? 2 : writing ? 1 : 0;
    const [listing, list] = useState(false); // every PYQ of the chapter
    const [finding, find] = useState(false);
    const [paging, page] = useState(false); // the page range, out of the way until it is wrong
    const [asking, own] = useState(false);
    const replies = useRef<Responses>(new Map()).current;
    const [pyqs, setPyqs] = useState(() => loadPyqs(topic) ?? []);
    const { question: q, check } = exercise(topic, from, draft.cue);
    const asked = pyqs.find((p) => p.question === draft.cue);
    // A real question gets the time it would get in the exam: 180 minutes for 250 marks.
    const limit = asked?.marks ? Math.max(5, Math.round(asked.marks * 0.72)) : halves(minutes)[1];
    const total = (writing ? limit : halves(minutes)[0]) * 60;
    const goal = wordGoal(asked?.marks) || 150;
    const outOf = asked?.marks || 10;
    const [pass, passed] = useState<boolean>(); // unknown until checked; under 40% is suggested as missed
    const [running, run] = useState(true);
    const [clock, setClock] = useState(draft.seconds[slot]);
    const remaining = Math.max(0, total - clock);
    const ticking = running && remaining > 0 && !fixing;
    function withTime() {
        const seconds = [...draft.seconds] as Draft['seconds'];
        seconds[slot] = clock;
        return { ...draft, seconds };
    }
    const tick = useRef({ draft, change });
    tick.current = { draft, change };
    useEffect(() => {
        if (!running || fixing || !remaining) return;
        const end = Date.now() + remaining * 1000;
        const id = setInterval(() => {
            if (document.hidden) return;
            const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
            const { draft, change } = tick.current;
            const seconds = [...draft.seconds] as Draft['seconds'];
            seconds[slot] = total - left;
            if (left === 0) {
                run(false);
                clearInterval(id);
            }
            setClock(seconds[slot]);
            if (left === 0 || seconds[slot] - draft.seconds[slot] >= 30) change({ ...draft, seconds });
        }, 1000);
        return () => clearInterval(id);
    }, [running, slot, fixing, total]);
    // The next unused question is chosen for the student. Their own choice, or a started answer, wins.
    function assign(rows: Pyq[]) {
        const { draft, change } = tick.current;
        const next = !draft.cue?.trim() && !draft.answer.trim() && nextPyq(rows, used);
        if (next) change({ ...draft, cue: next.question, aiFocus: undefined });
    }
    useEffect(() => assign(pyqs), []);
    const pagesOk = validRange(draft);
    const count = words(answer);
    const ready = pagesOk && count > 0;
    function open(i: number) {
        if (i === at) return;
        if (i === 2) {
            change(withTime());
            passed(undefined);
            fix(true);
            return;
        }
        change({ ...withTime(), step: i ? 2 : 0 });
        list(false);
        setClock(draft.seconds[i ? 2 : 0]);
        run(true);
        fix(false);
    }
    const allowed = at === 0 ? pagesOk : ready;
    // Moving on puts the cursor where the work is. Touch screens wait for a tap, so the keyboard never jumps up.
    const work = useRef<HTMLDivElement>(null);
    const landed = useRef(at);
    useEffect(() => {
        if (landed.current === at) return;
        landed.current = at;
        document.querySelector('dialog')?.scrollTo({ top: 0 });
        work.current?.scrollTo({ top: 0 });
        if (matchMedia('(hover: hover)').matches)
            work.current?.querySelector<HTMLTextAreaElement>('textarea.page')?.focus({ preventScroll: true });
    }, [at]);
    const pageField = (value: number, name: string, set: (n: number) => void) => (
        <input
            type="number"
            inputMode="numeric"
            aria-label={name}
            title={name}
            min={topic.start}
            max={topic.end}
            value={value || ''}
            onChange={(e) => set(pageNumber(e.target.value))}
        />
    );
    // A phone keeps the steps in its top bar, and a slim copy of the question under them once the page moves.
    const phone = !useWide(861);
    const marks = asked && (
        <span className="marks">{phone && !asked.year ? 'No PYQ · Practice question' : askedLine(asked)}</span>
    );
    const { selected } = useContext(PassageContext);
    const [photo, tellPhoto] = useState(''); // how reading a handwritten answer is going
    const [photos, addPhotos] = usePhotos(q, answer);
    const helper = useHelper(draft, at, minutes, previous?.correction ?? '', replies);
    const copy = {
        answer,
        total: outOf,
        note: draft.correction,
        add: (line: string) =>
            change({
                ...draft,
                correction: [draft.correction.trim(), line].filter(Boolean).join('\n').slice(0, 25000),
            }),
        again: () => open(1),
        onResult: (e: Evaluation) => passed(e.marks / outOf >= 0.4),
    };
    const locked = count > 0;
    const choose = (p?: Pyq) => change({ ...draft, cue: p?.question ?? '', aiFocus: undefined });
    const place = asked ? pyqs.indexOf(asked) : -1;
    // With room for two columns, what goes with the question stands under it, and the sheet keeps the work.
    const roomy = useWide(1200);
    const top = useRef<HTMLDivElement>(null);
    const [slim, setSlim] = useState(false);
    const [whole, showWhole] = useState(false); // a long question opened up while slim
    useEffect(() => {
        const page = top.current?.closest('dialog');
        if (!page) return;
        const follow = () => setSlim(page.scrollTop > 12);
        follow();
        page.addEventListener('scroll', follow, { passive: true });
        return () => page.removeEventListener('scroll', follow);
    }, [phone]);
    useEffect(() => showWhole(false), [q, slim]);
    const sheet = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (listing) sheet.current?.focus(); // so Escape closes the list
    }, [listing]);
    // Swiping the question brings the next one, until there is an answer to it.
    const row = phone && at === 0 && !locked && !asking ? pyqs : [];
    const asking1 = useRef<HTMLDivElement>(null);
    const asking2 = useRef<HTMLDivElement>(null);
    const swipe = useSwipe<Pyq | undefined>(asking1, row, asked, choose);
    const swipeSlim = useSwipe<Pyq | undefined>(asking2, row, asked, choose);
    const lastTime = previous?.correction && (
        <p className="lastTime" title="Your short note from last time">
            <Glyph name="note" label="My short note" /> {previous.correction}
        </p>
    );
    const jot = (
        <textarea
            className="margins"
            aria-label="Reading notes"
            maxLength={25000}
            placeholder="Jot points for this question…"
            value={draft.note}
            onChange={(e) => change({ ...draft, note: e.target.value })}
        />
    );
    const shortNote = (
        <label className="shortNote">
            <b>My short note</b>
            <textarea
                maxLength={25000}
                value={draft.correction}
                placeholder="Tap + on a missing point, or write it in your own words. This is what you’ll revise."
                onChange={(e) => change({ ...draft, correction: e.target.value })}
            />
        </label>
    );
    const leave = () => {
        change(withTime());
        close();
    };
    const exit = (
        <button className="icon" aria-label="Exit" title="Exit" onClick={leave}>
            <Glyph name="back" />
        </button>
    );
    const timer = !fixing && (
        <button
            className="clock"
            data-paused={!ticking || undefined}
            title={running ? 'Pause' : 'Resume'}
            aria-label={
                remaining
                    ? (running ? 'Pause timer' : 'Resume timer') + ', ' + mmss(remaining) + ' left'
                    : 'Time is up'
            }
            disabled={!remaining}
            onClick={() => {
                change(withTime());
                run(!running);
            }}
        >
            <Glyph name={!remaining ? 'time' : ticking ? 'pause' : 'start'} />
            {remaining ? mmss(remaining) : 'Time is up'}
        </button>
    );
    const stepBar = (
        <ol className={phone ? 'stepTabs' : 'bars'} aria-label="Steps">
            {steps.map(({ name }, i) => {
                const here = i === at;
                const full = i < at || (i === 1 && !here && count > 0) || (here && fixing);
                return (
                    <li key={name}>
                        <button
                            aria-current={here ? 'step' : undefined}
                            disabled={i === 2 && !ready}
                            onClick={() => open(i)}
                        >
                            {!phone && (
                                <i>
                                    <b
                                        style={{
                                            transform:
                                                'scaleX(' +
                                                (full ? 1 : here ? Math.max(0.04, Math.min(1, clock / total)) : 0) +
                                                ')',
                                        }}
                                    />
                                </i>
                            )}
                            {name}
                        </button>
                    </li>
                );
            })}
        </ol>
    );
    const questions = (
        <Pyqs
            auto
            topic={topic}
            replies={replies}
            picked={draft.cue}
            locked={locked}
            onAsking={find}
            onRows={(rows) => {
                setPyqs(rows);
                assign(rows);
            }}
            own={() => {
                list(false);
                own(true);
                top.current?.closest('dialog')?.scrollTo({ top: 0 });
            }}
            pick={(p) => {
                choose(p);
                list(false);
            }}
        />
    );
    const allQuestions = (
        <button
            className="askDots"
            data-busy={finding || undefined}
            aria-expanded={listing}
            aria-label={place >= 0 ? `Question ${place + 1} of ${pyqs.length}. See all` : 'All questions on this chapter'}
            onClick={() => list(true)}
        >
            {place >= 0 && pyqs.length > 1 ? (
                <Dots count={pyqs.length} at={place} />
            ) : (
                <>
                    {finding ? 'Finding PYQs' : 'Questions'} <Glyph name="down" />
                </>
            )}
        </button>
    );
    return (
        <Modal full bare title={label(topic)} close={leave}>
            <div
                className="focus"
                onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !fixing && allowed) {
                        e.preventDefault();
                        open(at + 1);
                    }
                }}
            >
                {phone && (
                    <div className="askTop" ref={top} data-slim={slim || undefined}>
                        <Cover subject={topic.subject} />
                        <div className="askBarTop">
                            {exit}
                            {stepBar}
                            {timer}
                        </div>
                        <div className="slimAsk" {...(slim ? {} : { inert: '' })}>
                            <div className="swipes" ref={asking2} {...swipeSlim}>
                                <button className={whole ? 'whole' : undefined} aria-expanded={whole} onClick={() => showWhole(!whole)}>
                                    <span>{q}</span>
                                </button>
                            </div>
                            {at === 0 && allQuestions}
                        </div>
                    </div>
                )}
                {/* The question. It never moves, whatever step is on the right. */}
                <aside className="stage">
                    <Cover subject={topic.subject} />
                    {!phone && (
                        <div className="stageTop">
                            {exit}
                            {timer}
                        </div>
                    )}
                    <div className="stageText">
                        {!phone && (
                            <p className="where">
                                {label(topic)}
                                {!topic.starter && at === 0 && (
                                    <button aria-expanded={paging} title="Change the pages" onClick={() => page(!paging)}>
                                        p. {from}–{through}
                                    </button>
                                )}
                            </p>
                        )}
                        {!topic.starter && at === 0 && (paging || !pagesOk) && (
                            <div className="pageEdit">
                                {pageField(from, 'Started at page', (n) =>
                                    change({
                                        ...draft,
                                        from: n,
                                        through: Math.min(topic.end, Math.max(through, n)),
                                    }),
                                )}
                                <Glyph name="next" label="to" />
                                {pageField(through, 'Stopped at page', (n) => change({ ...draft, through: n }))}
                                {pagesOk ? (
                                    <button className="icon" aria-label="Close pages" onClick={() => page(false)}>
                                        <Glyph name="done" />
                                    </button>
                                ) : (
                                    <span role="alert">
                                        {topic.start}–{topic.end} only
                                    </span>
                                )}
                            </div>
                        )}
                        {at === 0 && asking ? (
                            <textarea
                                autoFocus
                                className="bigAsk"
                                aria-label="My own question"
                                rows={3}
                                value={draft.cue ?? ''}
                                maxLength={500}
                                placeholder={q}
                                onBlur={() => own(false)}
                                onKeyDown={(e) => {
                                    if (e.key !== 'Enter') return;
                                    e.preventDefault();
                                    own(false);
                                }}
                                onChange={(e) => change({ ...draft, cue: e.target.value, aiFocus: undefined })}
                            />
                        ) : (
                            <div className="swipes" ref={asking1} {...swipe}>
                                <h2 className="bigAsk" key={q} data-long={q.length > 140 || undefined}>
                                    {q}
                                </h2>
                            </div>
                        )}
                        <div className="askMeta">
                            {phone && at === 0 && !topic.starter && (
                                <button className="askPages" aria-expanded={paging} title="Change the pages" onClick={() => page(!paging)}>
                                    p. {from}–{through}
                                </button>
                            )}
                            {marks}
                            {at === 0 && allQuestions}
                        </div>
                        {roomy && (
                            <div className="beside" key={at}>
                                {at === 0 && lastTime}
                                {at === 0 && jot}
                                {at === 1 && <AnswerPlan goal={goal} count={count} />}
                                {at === 1 && helper.answers(true)}
                                {at === 2 && shortNote}
                            </div>
                        )}
                        {!phone && stepBar}
                    </div>
                </aside>
                <section className="sheet">
                    <div className="sheetBody" key={at} ref={work} data-step={at}>
                        {at === 0 && (
                            <>
                                {helper.book}
                                {helper.answers(false)}
                                {!roomy && lastTime}
                                <Explain key={q} topic={topic} question={q} source={selected} replies={replies} />
                                {!roomy && jot}
                            </>
                        )}
                        {at === 1 && (
                            <>
                                {!roomy && helper.answers(true)}
                                <textarea
                                    className="page"
                                    aria-label="My answer"
                                    value={answer}
                                    maxLength={25000}
                                    placeholder={writeHere()}
                                    onChange={(e) => change({ ...draft, answer: e.target.value })}
                                />
                                {photo && <p className="photoNote" aria-live="polite">{photo}</p>}
                            </>
                        )}
                        {at === 2 && (
                            <>
                                <div className="tutor">
                                    <PromptBox
                                        auto
                                        wait={{ text: 'Checking your answer…', shape: 'check' }}
                                        prompt={evaluationPrompt({ topic, question: q, response: answer }, outOf, photos.length)}
                                        images={photos}
                                        replies={replies}
                                        renderReply={(text) => <CheckedCopy {...copy} text={text} />}
                                        renderLive={(text) => liveCopy({ ...copy, text })}
                                    />
                                    {!directTutor() && (
                                        <p className="checkLine">
                                            <Glyph name="books" label="Check in your book" /> {check}
                                        </p>
                                    )}
                                </div>
                                {!roomy && shortNote}
                            </>
                        )}
                    </div>
                    <div className="dock">
                        {at === 1 ? (
                            <>
                                <button className="hintButton" title="A small hint, not the answer" onClick={helper.hint}>
                                    <Glyph name="hint" /> Hint
                                </button>
                                <Handwritten
                                    held={photos.length}
                                    tell={tellPhoto}
                                    add={(text, pages) => {
                                        addPhotos(pages);
                                        const { draft, change } = tick.current;
                                        change({
                                            ...draft,
                                            answer: [draft.answer.trim(), text].filter(Boolean).join('\n\n').slice(0, 25000),
                                        });
                                    }}
                                />
                                <span className="tally">
                                    {count > 0 && (
                                        <>
                                            <span className="meter" aria-hidden="true">
                                                <i style={{ width: Math.min(100, (count / goal) * 100) + '%' }} />
                                            </span>
                                            <small>
                                                {count} / {goal}
                                            </small>
                                        </>
                                    )}
                                </span>
                            </>
                        ) : fixing ? (
                            <Ratings review={review} lead={pass === undefined ? undefined : pass ? 'good' : 'again'} save={(r) => save(r, q)} />
                        ) : (
                            helper.bar
                        )}
                        {!fixing && (
                            <button
                                className="primary"
                                title="⌘ / Ctrl + Enter"
                                disabled={!allowed}
                                onClick={() => open(at + 1)}
                            >
                                {at ? 'Check' : 'Write'}
                                <Glyph name="next" />
                            </button>
                        )}
                    </div>
                </section>
                {at === 0 && (
                    <div
                        className="askList"
                        hidden={!listing}
                        onClick={(e) => e.target === e.currentTarget && list(false)}
                        onKeyDown={(e) => {
                            if (e.key !== 'Escape') return;
                            e.preventDefault(); // only the list closes
                            e.stopPropagation();
                            list(false);
                        }}
                    >
                        <div className="askSheet" ref={sheet} tabIndex={-1}>
                            <button className="icon" aria-label="Close" onClick={() => list(false)}>
                                <Glyph name="close" />
                            </button>
                            {questions}
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
}
