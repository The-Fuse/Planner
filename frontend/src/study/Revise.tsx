// Revision on the same page as a study session: the question on the painting, the work beside it.
import { AnswerPlan, RecallCues } from './Beside';
import { useWide } from './wide';
import { useEffect, useRef, useState } from 'react';
import { Ratings, mmss } from './Session';
import { Bar, Bars, Stage } from './Stage';
import { words } from './Coach';
import { CheckedCopy, liveCopy } from './CheckedCopy';
import { soFar } from './live';
import { Glyph } from './Glyph';
import { PlayCard, SaveNote } from './Lab';
import { McqText, Statements } from './McqText';
import { PromptBox } from './Tutor';
import { Pyqs } from './Pyqs';
import { FeedbackText, Responses } from './PlanConnection';
import { sync, usePlan } from './Connection';
import { useHelper } from './Helper';
import { Evaluation, chapterAsk, chapterPrompt, evaluationPrompt, recallPrompt } from './evaluation';
import { exercise } from './exam';
import { mcqParts, mcqTitle, mcqSetPrompt, parseMcqSet, prelimsMarks } from './practice';
import { Pyq, loadPyqs, wordGoal, askedLine, revisionPyq } from './pyq';
import { Draft, PracticeCard, Rating, ReviewDraft, Topic, label } from './model';
import { ReviewState } from '../revision';
import { localToday } from '../day';

const names = ['Recall', 'MCQs', 'Mains'];
// In the revision slot the bars are its three parts, and any of them can be opened.
const slotBars = (at: number, fill: number, jump: (i: number) => void, here?: () => void): Bar[] =>
    names.map((name, i) => ({
        name,
        fill: i < at ? 1 : i === at ? fill : 0,
        go: i === at ? here : () => jump(i),
    }));

export function Review({
    draft,
    change,
    review,
    close,
    save,
    previous,
    used,
    jump,
}: {
    draft: ReviewDraft;
    change: (d: ReviewDraft) => void;
    review?: ReviewState;
    close: () => void;
    save: (rating: Rating, recall: string, correction: string, prompt: string) => void;
    previous?: string;
    used: string[];
    jump?: (step: number) => void; // set inside the revision slot
}) {
    const { topic, from, practice, recall, correction, reveal, custom, started } = draft;
    // Revision starts from the whole chapter. Its questions wait for Mains, so nothing is asked twice.
    const whole = !practice && (!!jump || draft.question === chapterAsk);
    const q = whole ? chapterAsk : custom.trim() || draft.question;
    const replies = useRef<Responses>(new Map()).current;
    const [pyqs, setPyqs] = useState(() => loadPyqs(topic) ?? []);
    const [listing, list] = useState(false);
    const [finding, find] = useState(false);
    const [asking, own] = useState(false);
    const [pass, passed] = useState<boolean>();
    const asked = whole ? undefined : pyqs.find((p) => p.question === custom);
    const outOf = (practice && asked?.marks) || 10;
    const goal = wordGoal(asked?.marks) || 150;
    // A real question gets the time it would get in the exam: 180 minutes for 250 marks.
    const total = (practice && asked?.marks ? Math.max(5, Math.round(asked.marks * 0.72)) : 10) * 60;
    const [now, setNow] = useState(Date.now());
    const left = started ? Math.max(0, total - Math.floor((now - started) / 1000)) : total;
    useEffect(() => {
        if (!started || reveal) return;
        setNow(Date.now());
        const id = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(id);
    }, [started, reveal]);

    const waiting = practice && !started; // a Mains question is chosen before its clock starts
    const choosing = !reveal && !recall.trim();
    const settling = waiting && finding && !custom.trim(); // no filler question while the real one is on its way
    const latest = useRef({ draft, change });
    latest.current = { draft, change };
    // Mains takes the next real question on its own. My own choice, or a started answer, wins.
    function assign(rows: Pyq[]) {
        const { draft, change } = latest.current;
        const open = !draft.started && !draft.reveal && !draft.custom.trim() && !draft.recall.trim();
        const next = practice && open && revisionPyq(rows, used);
        if (next) change({ ...draft, custom: next.question });
    }
    useEffect(() => assign(pyqs), []);
    const choose = (p?: Pyq) => change({ ...draft, custom: p?.question ?? '' });
    const place = asked ? pyqs.indexOf(asked) : -1;
    const turn = (n: number) => choose(pyqs[(place + n + pyqs.length) % pyqs.length]);

    const at = reveal ? 1 : 0;
    const count = words(recall);
    // The helper bar works on study drafts, so it gets this attempt as one.
    const study: Draft = {
        topic,
        from,
        through: topic.end,
        step: 2,
        cue: q.slice(0, 500),
        note: '',
        recall: '',
        answer: recall,
        correction,
        seconds: [0, 0, 0],
    };
    const helper = useHelper(study, at, 10, previous ?? '', replies);
    const ready = !practice || count > 0;
    function check() {
        list(false);
        own(false);
        change({ ...draft, reveal: true });
    }
    const rewrite = () => {
        passed(undefined);
        change({ ...draft, reveal: false });
    };
    const start = () => change({ ...draft, started: Date.now() });
    const work = useRef<HTMLDivElement>(null);
    const shown = (waiting ? 'choose' : 'write') + at;
    const landed = useRef(shown);
    useEffect(() => {
        if (landed.current === shown) return;
        landed.current = shown;
        document.querySelector('dialog')?.scrollTo({ top: 0 });
        work.current?.scrollTo({ top: 0 });
        if (matchMedia('(hover: hover)').matches)
            work.current?.querySelector<HTMLTextAreaElement>('textarea.page')?.focus({ preventScroll: true });
    }, [shown]);

    const progress = practice ? (started ? (total - left) / total : 0) : Math.min(0.9, count / 60);
    const bars = jump
        ? slotBars(practice ? 2 : 0, reveal ? 1 : progress, jump, reveal ? rewrite : undefined)
        : [
              {
                  name: practice ? 'Write' : 'Recall',
                  fill: reveal ? 1 : progress,
                  go: reveal ? rewrite : undefined,
              },
              { name: 'Check', fill: reveal ? 1 : 0, go: !reveal && !waiting && ready ? check : undefined },
          ];
    const prompt = practice
        ? evaluationPrompt({ topic, question: q, response: recall }, outOf)
        : whole
          ? chapterPrompt({ topic, response: recall })
          : recallPrompt({ topic, question: q, response: recall });
    const copy = {
        answer: recall,
        total: outOf,
        recall: !practice,
        chapter: whole,
        note: correction,
        save: (text: string) => (
            <SaveNote small topic={topic} title={'In short · ' + label(topic)} text={text} />
        ),
        add: (line: string) =>
            change({
                ...draft,
                correction: [correction.trim(), line].filter(Boolean).join('\n').slice(0, 25000),
            }),
        again: rewrite,
        onResult: (e: Evaluation) => {
            if (recall.trim()) passed(e.marks / outOf >= 0.4);
        },
    };
    const picker = (
        <>
            <Pyqs
                auto
                topic={topic}
                replies={replies}
                picked={custom}
                onAsking={find}
                onRows={(rows) => {
                    setPyqs(rows);
                    assign(rows);
                }}
                pick={(p) => {
                    if (p || !practice) choose(p); // Mains always has a question
                    list(false);
                }}
            />
        </>
    );
    // With room for two columns, what goes with the question stands under it.
    const roomy = useWide(1200);
    const shortNote = (
        <label className="shortNote">
            <b>{previous && !practice ? 'Add to my short note' : 'My short note'}</b>
            <textarea
                aria-label="My short note"
                maxLength={25000}
                value={correction}
                placeholder={
                    prompt
                        ? 'Tap + on a missing point, or write it in your own words.'
                        : 'What you missed, in your own words…'
                }
                onChange={(e) => change({ ...draft, correction: e.target.value })}
            />
        </label>
    );
    return (
        <div
            className="focus"
            onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !reveal && (waiting || ready)) {
                    e.preventDefault();
                    if (settling) return;
                    if (waiting) start();
                    else check();
                }
            }}
        >
            <Stage
                topic={topic}
                close={close}
                clock={
                    practice &&
                    !reveal && (
                        <span className="clock" role="timer" aria-label={'Time left ' + mmss(left)}>
                            {left ? mmss(left) : 'Time is up'}
                        </span>
                    )
                }
            >
                <p className="where">{label(topic)}</p>
                {choosing && asking ? (
                    <textarea
                        autoFocus
                        className="bigAsk"
                        aria-label="My own question"
                        rows={3}
                        value={custom}
                        maxLength={1000}
                        placeholder={q}
                        onBlur={() => own(false)}
                        onKeyDown={(e) => {
                            if (e.key !== 'Enter') return;
                            e.preventDefault();
                            own(false);
                        }}
                        onChange={(e) => change({ ...draft, custom: e.target.value })}
                    />
                ) : (
                    <h2 className="bigAsk" key={q} data-long={q.length > 140 || undefined}>
                        {settling ? 'Finding your question…' : q}
                    </h2>
                )}
                <div className="askMeta">
                    {asked && <span className="marks">{askedLine(asked)}</span>}
                    {choosing && !whole && (
                        <span className="askTools">
                            {pyqs.length > 1 && (
                                <button
                                    className="icon"
                                    aria-label="Previous question"
                                    title="Previous question"
                                    onClick={() => turn(place < 0 ? 0 : -1)}
                                >
                                    <Glyph name="back" />
                                </button>
                            )}
                            {!waiting && (
                                <button
                                    className="pyqChip"
                                    data-busy={finding || undefined}
                                    aria-expanded={listing}
                                    title="All questions on this chapter"
                                    onClick={() => list(!listing)}
                                >
                                    {asked && !asked.year ? 'Question' : 'PYQ'}
                                    {place >= 0 ? ' ' + (place + 1) + '/' + pyqs.length : 's'}
                                </button>
                            )}
                            {pyqs.length > 1 && (
                                <button
                                    className="icon"
                                    aria-label="Next question"
                                    title="Next question"
                                    onClick={() => turn(1)}
                                >
                                    <Glyph name="next" />
                                </button>
                            )}
                            <button
                                className="icon"
                                aria-label="Write my own question"
                                title="Write my own question"
                                onClick={() => own(true)}
                            >
                                <Glyph name="edit" />
                            </button>
                        </span>
                    )}
                </div>
                {roomy && (
                    <div className="beside" key={shown}>
                        {reveal ? (
                            shortNote
                        ) : (
                            <>
                                {practice ? <AnswerPlan goal={goal} count={waiting ? 0 : count} /> : <RecallCues />}
                                {!waiting && helper.answers(true)}
                            </>
                        )}
                    </div>
                )}
                <Bars items={bars} at={jump ? (practice ? 2 : 0) : at} />
            </Stage>
            <section className="sheet">
                <div className="sheetBody" key={shown} ref={work}>
                    {waiting ? (
                        picker
                    ) : !reveal ? (
                        <>
                            {listing && choosing && picker}
                            {!roomy && helper.answers(true)}
                            <textarea
                                className="page"
                                aria-label={practice ? 'My answer' : 'What I remember'}
                                value={recall}
                                maxLength={25000}
                                placeholder={
                                    practice
                                        ? 'Book closed. Start writing…'
                                        : whole
                                          ? 'Book closed. Write every point that comes back, in any order. Or say it out loud…'
                                          : 'Book closed. Write what you remember, or say it out loud…'
                                }
                                onChange={(e) => change({ ...draft, recall: e.target.value })}
                            />
                        </>
                    ) : (
                        <>
                            {prompt ? (
                                <div className="tutor">
                                    <PromptBox
                                        auto
                                        wait={{
                                            text: practice
                                                ? 'Checking your answer…'
                                                : recall.trim()
                                                  ? 'Checking what came back…'
                                                  : 'Putting the chapter in short…',
                                            shape: 'check',
                                        }}
                                        prompt={prompt}
                                        replies={replies}
                                        renderReply={(text) => <CheckedCopy {...copy} text={text} />}
                                        renderLive={(text) => liveCopy({ ...copy, text })}
                                    />
                                </div>
                            ) : (
                                <p className="checkLine">
                                    <Glyph name="books" label="Check in your book" />{' '}
                                    {exercise(topic, from, q).check}
                                </p>
                            )}
                            {previous && (
                                <p className="lastTime" title="Your short note from last time">
                                    <Glyph name="note" label="My note from last time" /> {previous}
                                </p>
                            )}
                            {!roomy && shortNote}
                        </>
                    )}
                </div>
                <div className="dock">
                    {reveal ? (
                        <Ratings
                            review={review}
                            lead={pass === undefined ? undefined : pass ? 'good' : 'again'}
                            save={(r) => save(r, recall, correction, q)}
                        />
                    ) : (
                        <>
                            {!waiting && (
                                <button
                                    className="hintButton"
                                    title="A small hint, not the answer"
                                    onClick={helper.hint}
                                >
                                    <Glyph name="hint" /> Hint
                                </button>
                            )}
                            {practice && !waiting ? (
                                <span className="tally">
                                    <span className="meter" aria-hidden="true">
                                        <i style={{ width: Math.min(100, (count / goal) * 100) + '%' }} />
                                    </span>
                                    <small>
                                        {count} / {goal}
                                    </small>
                                </span>
                            ) : (
                                <span className="tally" />
                            )}
                            <button
                                className="primary"
                                title="⌘ / Ctrl + Enter"
                                disabled={settling || (!waiting && !ready)}
                                onClick={waiting ? start : check}
                            >
                                {waiting ? 'Start writing' : 'Check'}
                                <Glyph name="next" />
                            </button>
                        </>
                    )}
                </div>
            </section>
        </div>
    );
}

// New questions go into the bank as they arrive. One already there keeps its own copy.
function bank(topic: Topic, rows: PracticeCard[]) {
    const cards = sync.snapshot().s.cards;
    const known = (p: PracticeCard) => cards.find((c) => c.topic.id === topic.id && c.question === p.question);
    const fresh = rows.filter((p) => !known(p));
    if (fresh.length) sync.update({ cards: [...fresh, ...cards] });
    return rows.map((p) => known(p) ?? p);
}
function Arrived({
    text,
    topic,
    done,
    retry,
}: {
    text: string;
    topic: Topic;
    done: (cards: PracticeCard[]) => void;
    retry: () => void;
}) {
    const [parsed] = useState(() => parseMcqSet(topic, text, () => crypto.randomUUID()));
    useEffect(() => {
        if (parsed) done(bank(topic, parsed));
    }, [parsed]);
    return parsed ? null : (
        <button className="secondary" onClick={retry}>
            <Glyph name="refresh" /> Couldn’t read those. Try again
        </button>
    );
}
export function McqRound({
    topic,
    close,
    jump,
}: {
    topic: Topic;
    close: () => void;
    jump: (step: number) => void;
}) {
    const { s } = usePlan();
    const day = localToday();
    const [replies] = useState<Responses>(() => new Map());
    const mine = () => s.cards.filter((c) => c.kind === 'mcq' && c.topic.id === topic.id);
    // Unanswered and returning questions first; a full set of those needs no new ones.
    const [cards, setCards] = useState(() =>
        mine().filter((c) => c.chosen === -1 || (c.due && c.due <= day)),
    );
    const [asking, ask] = useState(cards.length < 5);
    const [round, setRound] = useState(1);
    const [avoid, exclude] = useState(() => mine().map((c) => c.question));
    const [i, setI] = useState(0);
    const [dock, setDock] = useState<HTMLElement | null>(null);
    const [came, arrived] = useState(0); // how many of the five being written are here
    const live = cards.map((c) => s.cards.find((x) => x.id === c.id) ?? c);
    const card = live[i];
    function move(n: number) {
        setI(n);
        document.querySelector('dialog')?.scrollTo({ top: 0 });
    }
    function take(rows: PracticeCard[]) {
        const set = bank(topic, rows);
        arrived(set.length);
        setCards((old) => [...old, ...set.filter((c) => !old.some((o) => o.id === c.id))]);
    }
    function more() {
        arrived(0);
        exclude(mine().map((c) => c.question));
        setRound(round + 1);
        ask(true);
    }
    const right = live.filter((c) => c.chosen === c.correct).length;
    const missed = live.filter((c) => c.chosen >= 0 && c.chosen !== c.correct);
    const over = !card && !asking;
    const strong = right / (live.length || 1) >= 0.6;
    const again = missed.length > 0 && !strong; // a weak round is retried before writing
    function retry() {
        setCards(missed);
        move(0);
    }
    const year = card?.source.match(/\b(?:19|20)\d\d\b/)?.[0];
    const size = asking ? cards.length + Math.max(1, 5 - came) : cards.length;
    const prompt = mcqSetPrompt(topic, round, avoid);
    const roomy = useWide(1200); // the question on the left, its options and the reason on the right
    const question = card && (
        <>
            <p className="mcqAt">
                Question {i + 1} of {size}
                {year && ' · ' + year}
            </p>
            <McqText question={card.question} />
        </>
    );
    const score = (
        <header className="score">
            <span
                className="scoreMark"
                data-good={strong || undefined}
                aria-label={right + ' of ' + live.length + ' right'}
            >
                <b>{right}</b>
                <small>/ {live.length}</small>
            </span>
            <div>
                <p className="idea">
                    {!missed.length
                        ? 'All right. You’re ready to write.'
                        : strong
                          ? 'Good. Clear the ' + missed.length + ' you missed.'
                          : 'This chapter needs another look.'}
                </p>
                <small>
                    {String(prelimsMarks(right, missed.length)).replace('-', '−') +
                        ' of ' +
                        live.length * 2 +
                        ' marks in Prelims, with negative marking'}
                </small>
            </div>
        </header>
    );
    return (
        <div className="focus mcqRound">
            <Stage topic={topic} close={close}>
                <h2 className="bigAsk">{label(topic)}</h2>
                {roomy && (
                    <div className="beside" key={card?.id ?? 'end' + round + asking}>
                        {question || (over ? score : <p className="mcqAt">Five questions on this chapter</p>)}
                        {live.length > 0 && (
                            <ol className="roundDots" aria-label="This round">
                                {Array.from({ length: over ? live.length : size }, (_, n) => {
                                    const c = live[n];
                                    const done = c && n <= i && c.chosen >= 0;
                                    const ok = done && c.chosen === c.correct;
                                    return (
                                        <li key={n} aria-current={n === i || undefined} data-right={done ? ok : undefined}>
                                            {done ? <Glyph name={ok ? 'done' : 'close'} label={ok ? 'Right' : 'Missed'} /> : n + 1}
                                        </li>
                                    );
                                })}
                            </ol>
                        )}
                    </div>
                )}
                <Bars items={slotBars(1, over ? 1 : i / size, jump)} at={1} />
            </Stage>
            <section className="sheet">
                <div className="sheetBody" key={card?.id ?? 'end' + round + asking}>
                    {/* Once asked, it keeps listening behind the question on screen. */}
                    {asking && (!card || replies.has(prompt)) && (
                        <div className="tutor" hidden={!!card}>
                            <PromptBox
                                key={round}
                                auto
                                wait={{
                                    text: came ? 'Writing the next question…' : 'Getting five questions…',
                                    shape: 'options',
                                }}
                                prompt={prompt}
                                replies={replies}
                                failed={() => came > 0 && ask(false)}
                                onText={(text) => {
                                    const rows = parseMcqSet(topic, soFar(text), () => crypto.randomUUID());
                                    if (rows && rows.length > came) take(rows);
                                }}
                                renderLive={() => null}
                                renderReply={(text) => (
                                    <Arrived
                                        text={text}
                                        topic={topic}
                                        retry={more}
                                        done={(set) => {
                                            take(set);
                                            ask(false);
                                        }}
                                    />
                                )}
                            />
                        </div>
                    )}
                    {card ? (
                        <>
                            {!roomy && question}
                            <PlayCard
                                bare
                                card={card}
                                fromBank
                                next={i + 1 < cards.length || asking ? () => move(i + 1) : undefined}
                                finish={() => move(i + 1)}
                                dock={dock}
                            />
                        </>
                    ) : asking ? null : (
                        <>
                            {!roomy && score}
                            <div className="results">
                                {[...missed, ...live.filter((c) => c.chosen === c.correct)].map((c) => {
                                    const ok = c.chosen === c.correct;
                                    return (
                                        <details key={c.id}>
                                            <summary>
                                                <span className="tick" data-right={ok || undefined}>
                                                    <Glyph
                                                        name={ok ? 'done' : 'close'}
                                                        label={ok ? 'Right' : 'Missed'}
                                                    />
                                                </span>
                                                <span className="resultAsk">
                                                    <span>{mcqTitle(c.question)}</span>
                                                    <span>{mcqParts(c.question).stem}</span>
                                                </span>
                                                <Glyph name="down" />
                                            </summary>
                                            <div className="resultBody">
                                                <Statements question={c.question} />
                                                <dl>
                                                    {!ok && (
                                                        <div>
                                                            <dt>You chose</dt>
                                                            <dd>{c.options[c.chosen]}</dd>
                                                        </div>
                                                    )}
                                                    <div data-right>
                                                        <dt>Answer</dt>
                                                        <dd>{c.options[c.correct]}</dd>
                                                    </div>
                                                </dl>
                                                <FeedbackText text={c.why} />
                                            </div>
                                        </details>
                                    );
                                })}
                                <button className="moreRow" onClick={more}>
                                    <Glyph name="add" /> Five new questions
                                </button>
                            </div>
                        </>
                    )}
                </div>
                {card && <div className="dock answerDock" ref={setDock} />}
                {!card && asking && (
                    <div className="dock">
                        <span className="tally" />
                        <button className="hintButton" onClick={() => jump(2)}>
                            Skip to Mains <Glyph name="next" />
                        </button>
                    </div>
                )}
                {over && (
                    <div className="dock">
                        {missed.length > 0 && (
                            <button className="hintButton" onClick={again ? () => jump(2) : retry}>
                                {again ? 'Skip to Mains' : 'Retry missed'}
                            </button>
                        )}
                        <span className="tally" />
                        <button className="primary" onClick={again ? retry : () => jump(2)}>
                            {again ? 'Retry missed' : 'Write Mains'}
                            <Glyph name={again ? 'refresh' : 'next'} />
                        </button>
                    </div>
                )}
            </section>
        </div>
    );
}
