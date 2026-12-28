import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Glyph } from './Glyph';
import { Topic, label, PracticeCard } from './model';
import { availablePapers } from './exam';
import { WordCount } from './Coach';
import { FeedbackText, Responses } from './PlanConnection';
import { PromptBox, Tutor } from './Tutor';
import { sync, usePlan } from './Connection';
import { format, parseISO } from 'date-fns';
import { localToday } from '../day';
import {
    retryCard,
    grade,
    whyPrompt,
} from './practice';

export function SaveNote({
    topic,
    title,
    text,
    small = false,
}: {
    topic: Topic;
    title: string;
    text: string;
    small?: boolean; // the icon alone
}) {
    const { s } = usePlan();
    const saved = s.notes.some(
        (n) => n.topic.id === topic.id && n.text === text && n.title === title.slice(0, 300),
    );
    return (
        <button
            className={small ? 'icon saveNote' : 'link'}
            data-saved={saved || undefined}
            aria-label={saved ? 'Saved in notes' : 'Save note'}
            title={saved ? 'Saved in notes' : 'Save note'}
            disabled={saved || text.length > 25000}
            onClick={() =>
                sync.update({
                    notes: [{ topic, title: title.slice(0, 300), date: localToday(), text }, ...s.notes],
                })
            }
        >
            <Glyph name={saved ? 'saved' : 'save'} />
            {!small && (saved ? 'Saved in notes' : 'Save note')}
        </button>
    );
}
// A short answer key becomes a full solution once, then stays with the card.
export function FullWhy({ card, save }: { card: PracticeCard; save: (why: string) => void }) {
    const [asked, ask] = useState(false);
    const [replies] = useState<Responses>(() => new Map());
    if (card.why.length > 200) return null;
    if (!asked)
        return (
            <button className="link" onClick={() => ask(true)}>
                <Glyph name="hint" /> Explain every option
            </button>
        );
    return (
        <PromptBox
            auto
            sealed
            wait={{ text: 'Going through each option…' }}
            prompt={whyPrompt(card)}
            replies={replies}
            renderLive={(text) => <FeedbackText text={text} />}
            renderReply={(text) => <Keep text={text} save={save} />}
        />
    );
}
function Keep({ text, save }: { text: string; save: (why: string) => void }) {
    useEffect(() => save(text.trim().slice(0, 2000)), [text]);
    return <FeedbackText text={text} />;
}
export function storeCard(next: PracticeCard) {
    const cards = sync.snapshot().s.cards;
    sync.update({ cards: [next, ...cards.filter((c) => c.id !== next.id)] });
}
// A saved question keeps its answer and explanation with it.
export function cardNote(card: PracticeCard) {
    const paper = card.kind === 'paper';
    return [
        card.original?.trim() || card.question,
        ...card.options.map((opt, i) => 'ABCD'[i] + '. ' + opt),
        paper ? card.response : 'Answer · ' + card.options[card.correct],
        card.why,
        card.source.match(/\b(?:19|20)\d\d\b/)?.[0],
    ]
        .filter(Boolean)
        .join('\n\n');
}
export function PlayCard({
    card: stored,
    fromBank = false,
    bare = false,
    next,
    finish,
    dock,
}: {
    card: PracticeCard;
    bare?: boolean; // the page already shows the question
    fromBank?: boolean;
    next?: () => void;
    finish?: () => void; // the way out when nothing comes next
    dock?: HTMLElement | null; // the bar at the bottom of the page, where the buttons then live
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
    const year = card.source?.match(/\b(?:19|20)\d\d\b/)?.[0] ?? '';
    const right = card.chosen === card.correct;
    const question = card.original?.trim() || card.question;
    const note = cardNote(card);
    // In the bar, save keeps to the left: the right is where Next is tapped again and again.
    const save = (
        <SaveNote
            small
            topic={card.topic}
            title={paper ? 'PYQ · ' + year : 'Prelims · ' + (card.focus || label(card.topic))}
            text={note}
        />
    );
    const actions = (
        <>
            {dock && save}
            {/* An answered MCQ has shown its key; it comes back on its own day. A paper answer can be redone. */}
            {paper && !right && (
                <button className="link" onClick={() => setBlind(true)}>
                    <Glyph name="refresh" /> Try again
                </button>
            )}
            {(next || finish) && (
                <button className="primary" onClick={next ?? finish}>
                    {next ? 'Next question' : 'Done'} <Glyph name={next ? 'next' : 'done'} />
                </button>
            )}
            {!dock && save}
        </>
    );
    return (
        <section className="playCard">
            {!bare && <p className="question">{question}</p>}
            {!bare && year && <span className="coord">{year}</span>}
            {item && (
                <p className="evidence">
                    {item.angle}
                </p>
            )}
            {paper ? (
                <>
                    <p className="hint">{card.why}</p>
                    {!checked && !card.response && !card.previous && (
                        <details className="quiet">
                            <summary>Use the exact wording from the paper</summary>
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
                        <details className="quiet">
                            <summary>Previous attempt</summary>
                            <p className="writing">{card.previous}</p>
                        </details>
                    )}
                    <textarea
                        className="page"
                        aria-label="Practice answer"
                        placeholder="Write an outline…"
                        rows={5}
                        maxLength={20000}
                        disabled={checked}
                        value={card.response}
                        onChange={(e) => commit({ ...card, response: e.target.value })}
                    />
                    <WordCount text={card.response} />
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
                        <div className="ratings pair">
                            <button onClick={() => commit(grade(card, 1, day))}>
                                <Glyph name="refresh" />
                                Revise again
                                <span className="coord">Comes back in review</span>
                            </button>
                            <button
                                disabled={!card.response.trim()}
                                onClick={() => commit(grade(card, 0, day))}
                            >
                                <Glyph name="done" />
                                Got it
                                <span className="coord">Mark as reviewed</span>
                            </button>
                        </div>
                    )}
                </>
            ) : (
                <div className="options">
                    {card.options.map((value, i) => {
                        const mark = checked && i === card.correct ? 'correct' : i === card.chosen ? 'wrong' : '';
                        return (
                            <button
                                disabled={checked}
                                className={mark}
                                key={i}
                                onClick={() => commit(grade(card, i, day))}
                            >
                                <b>
                                    {mark ? (
                                        <Glyph
                                            name={mark === 'correct' ? 'done' : 'close'}
                                            label={mark === 'correct' ? 'Correct answer' : 'Your answer, not right'}
                                        />
                                    ) : (
                                        'ABCD'[i]
                                    )}
                                </b>
                                <span>{value}</span>
                            </button>
                        );
                    })}
                </div>
            )}
            {blind && (
                <button className="link" onClick={() => setBlind(false)}>
                    {paper ? 'Show last result' : 'Show answer and explanation'}
                </button>
            )}
            {checked && (
                <>
                    <div className="outcome" data-right={right || undefined} aria-live="polite">
                        <p>
                            <b>{paper ? (right ? 'Reviewed' : 'Try again') : right ? 'Correct' : 'Not quite'}</b>
                            {card.due && <small>Back {format(parseISO(card.due), 'd MMM')}</small>}
                        </p>
                        {!paper && <FeedbackText text={card.why} />}
                        {!paper && <FullWhy card={card} save={(why) => storeCard({ ...card, why })} />}
                    </div>
                    {dock ? createPortal(actions, dock) : <div className="go">{actions}</div>}
                </>
            )}
        </section>
    );
}
