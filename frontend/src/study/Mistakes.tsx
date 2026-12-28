// The questions once missed, one after another. The earlier choice is never shown; only the question is.
import { useEffect, useRef, useState } from 'react';
import { localToday } from '../day';
import { sync } from './Connection';
import { Glyph } from './Glyph';
import { FullWhy, SaveNote, cardNote, storeCard } from './Lab';
import { McqText } from './McqText';
import { FeedbackText } from './PlanConnection';
import { Modal } from './Session';
import { learned, returns } from './memory';
import { grade, mcqTitle, retryCard } from './practice';
import { PracticeCard, label } from './model';

const steps = (c: PracticeCard) => (c.due ? Math.min(c.streak, learned - 1) : learned);
function Dots({ card }: { card: PracticeCard }) {
    const n = steps(card);
    return (
        <span className="dots" role="img" aria-label={n + ' of ' + learned + ' right'}>
            {Array.from({ length: learned }, (_, i) => (
                <i key={i} data-on={i < n || undefined} />
            ))}
        </span>
    );
}
const back = (c: PracticeCard, day: string) => (c.due ? 'Back ' + returns(c.due, day) : 'Learned. It’s off your list');

export function Mistakes({
    cards,
    title,
    close,
    inside,
}: {
    cards: PracticeCard[];
    title: string;
    close: () => void;
    inside?: boolean; // answered in a panel of the page, not over it
}) {
    const day = localToday();
    const [i, setI] = useState(0);
    const [done, setDone] = useState<PracticeCard[]>([]);
    const card: PracticeCard | undefined = done[i] ?? (cards[i] && retryCard(cards[i]));
    const answered = !!done[i];
    const right = card && card.chosen === card.correct;
    const top = useRef<HTMLDivElement>(null);
    useEffect(() => {
        top.current?.closest('dialog')?.scrollTo(0, 0);
        if (inside) top.current?.querySelector('.runBody')?.scrollTo(0, 0);
    }, [i]);
    function answer(choice: number) {
        if (answered) return;
        // Graded from the saved copy, in case another device has moved it on.
        const now = sync.snapshot().s.cards.find((c) => c.id === cards[i].id) ?? cards[i];
        const next = grade(retryCard(now), choice, day);
        storeCard(next);
        setDone([...done, next]);
    }
    const score = done.filter((c) => c.chosen === c.correct).length;
    const run = (
        <div className="run" ref={top}>
            {card ? (
                <>
                    <div className="runTop">
                        <button className="icon" aria-label="Exit" onClick={close}>
                            <Glyph name="close" />
                        </button>
                        <span className="meter" aria-hidden="true">
                            <i style={{ width: ((i + Number(answered)) / cards.length) * 100 + '%' }} />
                        </span>
                        <small>
                            {i + 1} of {cards.length}
                        </small>
                    </div>
                    <div className="runBody" key={card.id}>
                        <p className="runWhere">{label(card.topic)}</p>
                        <McqText question={card.question} />
                        <div className="options">
                            {card.options.map((value, n) => {
                                const mark = !answered
                                    ? ''
                                    : n === card.correct
                                      ? 'correct'
                                      : n === card.chosen
                                        ? 'wrong'
                                        : '';
                                return (
                                    <button key={n} className={mark} disabled={answered} onClick={() => answer(n)}>
                                        <b>
                                            {mark ? (
                                                <Glyph
                                                    name={mark === 'correct' ? 'done' : 'close'}
                                                    label={mark === 'correct' ? 'Correct answer' : 'Not right'}
                                                />
                                            ) : (
                                                'ABCD'[n]
                                            )}
                                        </b>
                                        <span>{value}</span>
                                    </button>
                                );
                            })}
                        </div>
                        {answered && (
                            <div className="outcome" data-right={right || undefined} aria-live="polite">
                                <p>
                                    <b>{right ? 'Right' : 'Not quite'}</b>
                                </p>
                                <FeedbackText text={card.why} />
                                <FullWhy
                                    card={card}
                                    save={(why) => {
                                        const next = { ...card, why };
                                        storeCard(next);
                                        setDone(done.map((c) => (c.id === next.id ? next : c)));
                                    }}
                                />
                                <p className="runBack">
                                    <Dots card={card} /> {back(card, day)}
                                </p>
                            </div>
                        )}
                    </div>
                    {answered && (
                        <div className="runDock">
                            <SaveNote
                                small
                                topic={card.topic}
                                title={'Prelims · ' + (card.focus || label(card.topic))}
                                text={cardNote(card)}
                            />
                            <button className="primary" onClick={() => setI(i + 1)}>
                                {i + 1 < cards.length ? 'Next question' : 'See result'} <Glyph name="next" />
                            </button>
                        </div>
                    )}
                </>
            ) : (
                <>
                    <div className="runBody runEnd">
                        <h2>
                            <strong>
                                {score} of {done.length}
                            </strong>
                            right this time
                        </h2>
                        <ul className="card">
                            {done.map((c) => (
                                <li key={c.id}>
                                    <span className="grow">
                                        <span className="runAsk">{mcqTitle(c.question)}</span>
                                        <small>{back(c, day)}</small>
                                    </span>
                                    <Dots card={c} />
                                </li>
                            ))}
                        </ul>
                    </div>
                    <div className="runDock">
                        <button className="primary" onClick={close}>
                            Done
                        </button>
                    </div>
                </>
            )}
        </div>
    );
    if (inside)
        return (
            <dialog open className="runPanel" aria-label={'Mistakes · ' + title}>
                {run}
            </dialog>
        );
    return (
        <Modal full bare title={'Mistakes · ' + title} close={close}>
            {run}
        </Modal>
    );
}
