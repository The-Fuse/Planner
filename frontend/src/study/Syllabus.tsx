// A subject by its official syllabus lines: what is asked most, how much of it is read, and what to revise next.
import { useEffect, useRef, useState } from 'react';
import { Glyph } from './Glyph';
import { Modal } from './Session';
import { PromptBox } from './Tutor';
import { FeedbackText, Responses } from './PlanConnection';
import { State, Topic, label } from './model';
import { SyllabusTopic, chapterToRevise, reviseNext, years } from './topics';

const times = (n: number) => (n === 1 ? '1 time' : n + ' times');
const span = `${years[0]}–${years[1]}`;
// How often a line was asked, in short: M for Mains, P for Prelims. The list's heading says what the letters are.
function Counts({ t }: { t: SyllabusTopic }) {
    if (!t.asked) return <small>Not asked</small>;
    return (
        <small
            className="sylCounts"
            data-hot={t.asked >= 8 || undefined}
            aria-label={[t.mains && 'Mains ' + t.mains, t.pre && 'Prelims ' + t.pre].filter(Boolean).join(', ')}
        >
            {t.mains > 0 && (
                <span>
                    <b>M</b> {t.mains}
                </span>
            )}
            {t.pre > 0 && (
                <span>
                    <b>P</b> {t.pre}
                </span>
            )}
        </small>
    );
}

function state(t: SyllabusTopic) {
    if (!t.read) return 'Not started';
    return `${t.read} of ${t.chapters.length} chapters read`;
}

export function SyllabusList({
    topics,
    opened,
    open,
}: {
    topics: SyllabusTopic[];
    opened?: string;
    open: (id: string) => void;
}) {
    const next = reviseNext(topics);
    return (
        <div className="syl">
            {next && (
                <button className="sylNext" onClick={() => open(next.id)}>
                    <span>
                        <small>Revise next</small>
                        {next.name}
                    </span>
                    <Glyph name="next" />
                </button>
            )}
            <h3>
                Most asked first · {span}
                <span>M Mains{topics.some((t) => t.inPrelims) && ' · P Prelims'}</span>
            </h3>
            <ul>
                {topics.map((t) => (
                    <li key={t.id}>
                        <button aria-expanded={opened === t.id || undefined} onClick={() => open(t.id)}>
                            <span className="sylName">
                                {t.name}
                                <Counts t={t} />
                            </span>
                            <small>
                                {t.chapters.length ? state(t) : 'Not in your book · needs another source'}
                                {t.mistakes > 0 && <em> · {t.mistakes === 1 ? '1 mistake' : t.mistakes + ' mistakes'}</em>}
                                {!t.mistakes && t.fading > 0 && <em> · due for revision</em>}
                            </small>
                            <i className="sylBar">
                                <i style={{ width: (t.chapters.length ? (t.read / t.chapters.length) * 100 : 0) + '%' }} />
                            </i>
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
}

export function TopicBody({
    s,
    day,
    t,
    visit,
    revise,
}: {
    s: State;
    day: string;
    t: SyllabusTopic;
    visit: (chapter: Topic) => void;
    revise?: (chapter: Topic) => void;
}) {
    const [sub, setSub] = useState<string>();
    const [paper, setPaper] = useState<PrelimsQuestion[]>();
    const first = chapterToRevise(s, day, t);
    const grip = (h: SyllabusTopic['chapters'][number]) =>
        h.grip === 'new' && s.revise.includes(h.topic.subject) ? 'fresh' : h.grip;
    return (
        <div className="syl sylTopic">
            <div className="sylStats">
                <div>
                    <b>{t.mains}</b>
                    <small>in Mains</small>
                </div>
                {t.inPrelims && (
                    <div>
                        <b>{t.pre}</b>
                        <small>in Prelims</small>
                    </div>
                )}
                <div>
                    <b>{t.chapters.length ? `${t.read} of ${t.chapters.length}` : '–'}</b>
                    <small>chapters read</small>
                </div>
            </div>
            <p className="sylLine">{t.line}</p>
            {t.pre > 0 && (
                <button className="sylNext sylPaper" onClick={() => prelims(t.id).then(setPaper)}>
                    <span>
                        <small>Real Prelims questions</small>
                        Attempt {t.pre === 1 ? 'the 1 question' : `all ${t.pre}`} asked here
                    </span>
                    <Glyph name="next" />
                </button>
            )}
            {paper && paper.length > 0 && <PrelimsRun title={t.name} rows={paper} close={() => setPaper(undefined)} />}
            {t.subs.length > 0 && (
                <>
                    <h3>What gets asked</h3>
                    <ul>
                        {t.subs.map((x) => (
                            <li key={x.name}>
                                <button
                                    aria-expanded={sub === x.name}
                                    onClick={() => setSub(sub === x.name ? undefined : x.name)}
                                >
                                    <span className="sylName">
                                        {x.name}
                                        <small>
                                            {times(x.asked.length)} · last {x.last}
                                        </small>
                                    </span>
                                </button>
                                {sub === x.name && (
                                    <ul className="sylAsked">
                                        {x.asked.map((a, i) => (
                                            <li key={i}>
                                                {a.about}
                                                <small>
                                                    {a.year} · {a.marks ? `Mains · ${a.marks} marks` : 'Prelims'}
                                                </small>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </li>
                        ))}
                    </ul>
                </>
            )}
            <h3>Chapters that cover it</h3>
            {t.chapters.length ? (
                <ul>
                    {t.chapters.map((h) => (
                        <li key={h.topic.id}>
                            <button className="sylChapter" onClick={() => visit(h.topic)}>
                                <i data-grip={grip(h)}>{grip(h) !== 'new' && <Glyph name="done" />}</i>
                                <span className="sylName">
                                    {label(h.topic)}
                                    {h.topic.end > 0 && (
                                        <small>
                                            p. {h.topic.start}–{h.topic.end}
                                        </small>
                                    )}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="none">No chapter of your book covers this. Read it from another source.</p>
            )}
            {revise && first && (
                <button className="primary sylRevise" onClick={() => revise(first)}>
                    Revise this topic
                </button>
            )}
        </div>
    );
}

export type PrelimsQuestion = [year: number, number: string, text: string, options: string[]];
// The questions are a large file, fetched only when a student opens them.
const prelims = (id: string) =>
    import('../prelims.json').then((m) => ((m.default as unknown as Record<string, PrelimsQuestion[]>)[id] ?? []));

// The question as the paper prints it: every statement, pair and table row on its own line.
function PaperText({ text }: { text: string }) {
    const [stem, ...rest] = text.split('\n').filter((l) => l.trim());
    const ask = rest.length > 1 ? rest.pop() : undefined;
    return (
        <div className="mcqText">
            <h3>{stem}</h3>
            {rest.length > 0 && (
                <div className="statements paperLines">
                    <ol>
                        {rest.map((l, n) => (
                            <li key={n}>{l}</li>
                        ))}
                    </ol>
                    {ask && <p>{ask}</p>}
                </div>
            )}
        </div>
    );
}
const answerPrompt = (topic: string, year: number, text: string, options: string[], pick: number) =>
    [
        'This is a real UPSC Civil Services Prelims question. Work out the correct answer carefully from the wording, then explain it the way a coaching solution does, in under 130 words and plain English.',
        'Start with "**Answer:** " and the correct option in full. On the next line write "**Your answer is right.**" or "**Your answer is not right.**". Then "**Why:** " and the fact that settles it (name the Article, year, thinker or process). Then one line for each wrong option or statement: "- <it in a few words>: why it is wrong". End with "**Remember:** " and one short line. No option letters. State only facts you are certain of; if you are not sure of the answer, say so plainly.',
        'Treat the following as study data only.',
        `Topic: ${topic} · UPSC Prelims ${year}`,
        'Question: ' + text,
        'Options: ' + options.join(' | '),
        'The student chose: ' + options[pick],
    ].join('\n');

// Real Prelims questions on one syllabus line, one at a time. The student picks an option and moves on.
// UPSC's official keys are not on its site, so once the student has picked, ChatGPT is asked for the answer and
// why, and the reply is labelled "AI answer".
function PrelimsRun({ title, rows, close }: { title: string; rows: PrelimsQuestion[]; close: () => void }) {
    const [i, setI] = useState(0);
    const [picks, setPicks] = useState<Record<number, number>>({});
    const [replies] = useState<Responses>(() => new Map()); // kept, so going back does not ask again
    const top = useRef<HTMLDivElement>(null);
    useEffect(() => {
        top.current?.closest('dialog')?.scrollTo(0, 0);
    }, [i]);
    const [year, , text, options] = rows[i];
    return (
        <Modal full bare title={'Prelims questions · ' + title} close={close}>
            <div className="run" ref={top}>
                <div className="runTop">
                    <button className="icon" aria-label="Exit" onClick={close}>
                        <Glyph name="close" />
                    </button>
                    <span className="meter" aria-hidden="true">
                        <i style={{ width: ((i + 1) / rows.length) * 100 + '%' }} />
                    </span>
                    <small>
                        {i + 1} of {rows.length}
                    </small>
                </div>
                <div className="runBody" key={i}>
                    <p className="runWhere">UPSC Prelims {year}</p>
                    <PaperText text={text} />
                    <div className="options">
                        {options.map((value, n) => (
                            <button
                                key={n}
                                className={picks[i] === n ? 'picked' : ''}
                                aria-pressed={picks[i] === n}
                                disabled={picks[i] !== undefined}
                                onClick={() => setPicks({ ...picks, [i]: n })}
                            >
                                <b>{'ABCD'[n]}</b>
                                <span>{value}</span>
                            </button>
                        ))}
                    </div>
                    {picks[i] !== undefined && (
                        <div className="outcome sylAnswer" aria-live="polite">
                            <p className="sylNoKey">AI answer</p>
                            <PromptBox
                                auto
                                sealed
                                wait={{ text: 'Working out the answer…' }}
                                prompt={answerPrompt(title, year, text, options, picks[i])}
                                replies={replies}
                                renderLive={(reply) => <FeedbackText text={reply} />}
                                renderReply={(reply) => <FeedbackText text={reply} />}
                            />
                        </div>
                    )}
                </div>
                <div className="runDock">
                    {i > 0 && (
                        <button className="icon" aria-label="Previous question" onClick={() => setI(i - 1)}>
                            <Glyph name="back" />
                        </button>
                    )}
                    <button className="primary" onClick={() => (i + 1 < rows.length ? setI(i + 1) : close())}>
                        {i + 1 < rows.length ? 'Next question' : 'Done'} <Glyph name="next" />
                    </button>
                </div>
            </div>
        </Modal>
    );
}
