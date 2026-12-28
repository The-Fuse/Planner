import { useState, useEffect } from 'react';
import {
    Sparkles,
    Target,
    Files,
    ListChecks,
    MessageCircle,
    Bookmark,
    Check,
    RotateCcw,
    ArrowRight,
    BookOpen,
    RefreshCw,
    X,
} from 'lucide-react';
import { Topic, Draft, Entry, label, PracticeCard } from './model';
import { availablePapers, examTopics } from './exam';
import { Coach, PaperLink } from './Coach';
import { Responses } from './PlanConnection';
import { PromptBox, Tutor } from './Tutor';
import { sync, usePlan } from './Connection';
import { format, parseISO } from 'date-fns';
import { localToday } from '../day';
import {
    retryCard,
    grade,
    parsePriorities,
    parsePractice,
    practicePrompt,
    studyFocus,
    Tool,
} from './practice';

export function SaveNote({ topic, title, text }: { topic: Topic; title: string; text: string }) {
    const { s } = usePlan();
    const saved = s.notes.some(
        (n) => n.topic.id === topic.id && n.text === text && n.title === title.slice(0, 300),
    );
    return (
        <button
            className="link"
            disabled={saved || text.length > 25000}
            onClick={() =>
                sync.update({
                    notes: [{ topic, title: title.slice(0, 300), date: localToday(), text }, ...s.notes],
                })
            }
        >
            {saved ? <Check /> : <Bookmark />}
            {saved ? 'Saved in Journal' : 'Save note'}
        </button>
    );
}
function storeCard(next: PracticeCard) {
    const cards = sync.snapshot().s.cards;
    sync.update({ cards: [next, ...cards.filter((c) => c.id !== next.id)] });
}
export function PlayCard({
    card: stored,
    fromBank = false,
    next,
}: {
    card: PracticeCard;
    fromBank?: boolean;
    next?: () => void;
}) {
    // Browsing a review must neither reveal its key nor erase the previous attempt.
    const [blind, setBlind] = useState(fromBank && stored.chosen >= 0);
    const card = blind ? retryCard(stored) : stored;
    function commit(value: PracticeCard) {
        setBlind(false);
        storeCard(value);
    }
    const day = localToday();
    const checked = card.chosen >= 0;
    const paper = card.kind === 'paper';
    const item = availablePapers(card.topic).find((i) => i.source === card.source);
    const right = card.chosen === card.correct;
    const question = card.original?.trim() || card.question;
    const note = [
        question,
        ...card.options.map((opt, i) => 'ABCD'[i] + '. ' + opt),
        paper ? card.response : 'Answer · ' + card.options[card.correct],
        card.why,
        card.source,
    ]
        .filter(Boolean)
        .join('\n\n');
    return (
        <section className="playCard">
            <small>
                {paper
                    ? card.original?.trim()
                        ? 'PYQ · Your wording'
                        : 'PYQ practice · Original variation'
                    : 'Prelims · AI practice'}
                {card.focus && ' · ' + card.focus}
            </small>
            {item && (
                <div className="evidence">
                    {item.related ? 'Related · ' : ''}
                    {item.angle} <PaperLink item={item} />
                </div>
            )}
            <h2>{question}</h2>
            {paper ? (
                <>
                    <p>{card.why}</p>
                    {!checked && !card.response && !card.previous && (
                        <details className="extra">
                            <summary>Use exact wording from the linked paper</summary>
                            <textarea
                                aria-label="Original PYQ"
                                value={card.original ?? ''}
                                maxLength={1500}
                                placeholder="Paste the question here…"
                                onChange={(e) => commit({ ...card, original: e.target.value })}
                            />
                        </details>
                    )}
                    {card.previous && (
                        <details className="extra">
                            <summary>Previous attempt</summary>
                            <p className="writing">{card.previous}</p>
                        </details>
                    )}
                    <textarea
                        aria-label="Practice answer"
                        placeholder="Write an outline…"
                        rows={5}
                        maxLength={20000}
                        disabled={checked}
                        value={card.response}
                        onChange={(e) => commit({ ...card, response: e.target.value })}
                    />
                    {card.response.trim() && (
                        <Tutor
                            footer={(text) => (
                                <SaveNote
                                    topic={card.topic}
                                    text={question + '\n\n' + text}
                                    title="Answer feedback"
                                />
                            )}
                            topic={card.topic}
                            response={card.response}
                            question={question}
                            mains
                        />
                    )}
                    {!checked && (
                        <div className="row wrap">
                            <button className="secondary" onClick={() => commit(grade(card, 1, day))}>
                                <RotateCcw /> Revise again
                            </button>
                            <button
                                className="primary"
                                disabled={!card.response.trim()}
                                onClick={() => commit(grade(card, 0, day))}
                            >
                                <Check /> Got it
                            </button>
                        </div>
                    )}
                </>
            ) : (
                <div className="options">
                    {card.options.map((value, i) => (
                        <button
                            disabled={checked}
                            className={
                                checked && i === card.correct ? 'correct' : i === card.chosen ? 'wrong' : ''
                            }
                            key={i}
                            onClick={() => commit(grade(card, i, day))}
                        >
                            <b>{'ABCD'[i]}</b>
                            {value}
                            {checked && i === card.correct ? <Check /> : i === card.chosen ? <X /> : null}
                        </button>
                    ))}
                </div>
            )}
            {blind && (
                <button className="link" onClick={() => setBlind(false)}>
                    {paper ? 'Show last result' : 'Show answer and explanation'}
                </button>
            )}
            {checked && (
                <>
                    <div className="outcome" aria-live="polite">
                        <strong>
                            {paper
                                ? right
                                    ? 'Reviewed'
                                    : 'Try again'
                                : (right ? 'Correct' : 'Correct answer') + ' · ' + 'ABCD'[card.correct]}
                            {card.due ? ' · Review ' + format(parseISO(card.due), 'd MMM') : ''}
                        </strong>
                        {!paper && <p>{card.why}</p>}
                        <small>Check the AI explanation against your source.</small>
                    </div>
                    <SaveNote
                        topic={card.topic}
                        title={
                            paper ? 'PYQ · ' + card.source : 'Prelims · ' + (card.focus || label(card.topic))
                        }
                        text={note}
                    />
                    {next && (
                        <button className="primary" onClick={next}>
                            Next question <ArrowRight />
                        </button>
                    )}
                    {(card.due || fromBank) && (
                        <button className="link" onClick={() => setBlind(true)}>
                            <RotateCcw /> Try again
                        </button>
                    )}
                </>
            )}
        </section>
    );
}

function Generated({
    value,
    topic,
    kind,
    focus,
}: {
    value: string;
    topic: Topic;
    kind: PracticeCard['kind'];
    focus: string;
}) {
    const { s } = usePlan();
    const [parsed] = useState(() => parsePractice(topic, kind, focus, value, crypto.randomUUID()));
    const stored = s.cards.find(
        (c) => c.id === parsed?.id || (c.topic.id === topic.id && c.question === parsed?.question),
    );
    useEffect(() => {
        if (parsed && !stored) storeCard(parsed);
    }, [stored, parsed]);
    if (!parsed)
        return <p role="alert">This question could not be verified. Try another. No attempt was recorded.</p>;
    return <PlayCard card={stored ?? parsed} />;
}
function Priorities({
    draft,
    change,
    text,
    focus,
}: {
    draft: Draft;
    change: (d: Draft) => void;
    text: string;
    focus: string;
}) {
    const rows = parsePriorities(text);
    const locked = !!(
        draft.step ||
        draft.recall.trim() ||
        draft.answer.trim() ||
        (draft.cue && !draft.aiFocus)
    );
    const note = rows?.map((r) => [r.topic, r.reason, r.cue].join('\n')).join('\n\n') ?? text;
    return (
        <div className="priorities">
            <small>
                <Sparkles />
                AI suggestions · Check against your book
            </small>
            {rows ? (
                rows.map((r, i) => (
                    <div className="examLine" key={i}>
                        <div>
                            <strong>{r.topic}</strong>
                            <p>{r.reason}</p>
                            <small>{r.cue}</small>
                        </div>
                        {!locked && (
                            <button
                                className="pick"
                                aria-pressed={draft.cue === r.cue}
                                aria-label={(draft.cue === r.cue ? 'Remove focus · ' : 'Focus · ') + r.topic}
                                onClick={() =>
                                    change({
                                        ...draft,
                                        cue: draft.cue === r.cue ? '' : r.cue,
                                        aiFocus: draft.cue === r.cue ? undefined : r.topic,
                                    })
                                }
                            >
                                {draft.cue === r.cue ? (
                                    <>
                                        <Check /> Selected
                                    </>
                                ) : (
                                    <>
                                        <Target /> Focus
                                    </>
                                )}
                            </button>
                        )}
                    </div>
                ))
            ) : (
                <p className="writing">{note.replace(/\*\*/g, '')}</p>
            )}
            <SaveNote
                topic={draft.topic}
                title={'Important topics' + (focus ? ' · ' + focus : '')}
                text={note}
            />
        </div>
    );
}
const tools = [
    ['topics', 'Important topics', Target],
    ['paper', 'PYQs', Files],
    ['mcq', 'Prelims MCQ', ListChecks],
    ['ask', 'Ask AI', MessageCircle],
    ['coach', 'Study coach', BookOpen],
] as const;
export function Lab(props: {
    draft: Draft;
    minutes: number;
    change: (d: Draft) => void;
    previous?: Entry;
    replies: Responses;
    resume: () => void;
}) {
    const { s } = usePlan();
    const { draft, replies } = props;
    const t = draft.topic;
    const [mode, set] = useState<Tool | 'coach'>(draft.step ? 'coach' : 'topics');
    // Preserve the priority list while its selected topic becomes the default in other tools.
    const [search, setSearch] = useState(() => studyFocus(draft));
    const [override, setOverride] = useState<string>();
    const focus = mode === 'topics' ? search : (override ?? (studyFocus(draft) || search));
    const type = mode === 'topics' ? setSearch : setOverride;
    const [ask, write] = useState('');
    const [variation, more] = useState(0);
    const recent = () => s.cards.filter((c) => c.topic.id === t.id).slice(0, 5);
    const [avoid, exclude] = useState(recent);
    const prompt =
        mode === 'coach'
            ? ''
            : practicePrompt(
                  t,
                  mode,
                  focus,
                  ask,
                  variation,
                  avoid.filter((c) => c.kind === mode).map((c) => c.source || c.question),
              );
    function next() {
        replies.delete(prompt);
        more((x) => x + 1);
        exclude(recent());
    }
    const items = examTopics(t);
    return (
        <section className="lab">
            <div className="toolBar">
                {tools.map(([id, name, Icon]) => (
                    <button key={id} title={name} aria-pressed={mode === id} onClick={() => set(id)}>
                        <Icon />
                        {name}
                    </button>
                ))}
            </div>
            {mode === 'coach' ? (
                <Coach {...props} />
            ) : (
                <>
                    <input
                        className="topicField"
                        maxLength={250}
                        value={focus}
                        onChange={(e) => type(e.target.value)}
                        aria-label="Focus topic"
                        placeholder="Whole chapter · or type a specific topic"
                    />
                    {mode === 'ask' && (
                        <textarea
                            rows={3}
                            value={ask}
                            onChange={(e) => write(e.target.value)}
                            maxLength={2500}
                            placeholder="Ask about this chapter…"
                            aria-label="Question for AI"
                        />
                    )}
                    {mode === 'topics' && (
                        <p>Three priorities, why they matter and a quick way to test each.</p>
                    )}
                    {mode === 'mcq' && (
                        <p>
                            {t.subject.includes('Philosophy')
                                ? 'Optional subject · Prelims format only. '
                                : ''}
                            Missed answers return in Revision.
                        </p>
                    )}
                    {mode === 'paper' && (
                        <p>
                            {items.some((i) => !i.related)
                                ? 'AI picks a verified theme for you to practise. Open the paper for the exact wording.'
                                : 'No direct match. AI can choose a related topic from this subject’s papers.'}
                        </p>
                    )}
                    <PromptBox
                        key={mode + variation}
                        prompt={prompt}
                        coach
                        replies={replies}
                        buttonLabel={
                            {
                                topics: 'Find important topics',
                                paper: 'Pick a PYQ with AI',
                                mcq: 'Generate MCQ',
                                ask: 'Ask AI',
                            }[mode]
                        }
                        renderReply={(text) =>
                            mode === 'paper' || mode === 'mcq' ? (
                                <>
                                    <Generated value={text} topic={t} focus={focus} kind={mode} />
                                    <button className="secondary" onClick={next}>
                                        <RefreshCw /> {mode === 'mcq' ? 'Another MCQ' : 'Choose again'}
                                    </button>
                                </>
                            ) : mode === 'topics' ? (
                                <Priorities
                                    draft={draft}
                                    change={(d) => {
                                        setOverride(undefined);
                                        props.change(d);
                                    }}
                                    text={text}
                                    focus={focus}
                                />
                            ) : (
                                <div className="aiResult">
                                    <small>
                                        <Sparkles /> AI suggestion
                                    </small>
                                    <p className="writing">{text.replace(/\*\*/g, '')}</p>
                                    <SaveNote topic={t} title={ask} text={text} />
                                </div>
                            )
                        }
                    />
                    {mode === 'paper' && items.length > 0 && (
                        <details className="extra">
                            <summary>Browse chapter papers</summary>
                            {items.map((i) => (
                                <div className="examLine" key={i.source}>
                                    <div>
                                        {i.related ? 'Related · ' : ''}
                                        {i.angle}
                                        <br />
                                        <PaperLink item={i} />
                                    </div>
                                    <button className="pick" onClick={() => type(i.angle)}>
                                        Focus <ArrowRight />
                                    </button>
                                </div>
                            ))}
                        </details>
                    )}
                </>
            )}
        </section>
    );
}
