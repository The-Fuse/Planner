// One MCQ outside a revision, on the same page: the painting beside it, the question right above its options.
import { useState } from 'react';
import { Modal } from './Session';
import { Stage } from './Stage';
import { PlayCard } from './Lab';
import { McqText } from './McqText';
import { useWide } from './wide';
import { PracticeCard, label } from './model';

export function McqPage({
    card,
    close,
    next,
    result,
}: {
    card: PracticeCard;
    close: () => void;
    next?: () => void;
    result?: () => void; // after the last of a run
}) {
    const [dock, setDock] = useState<HTMLElement | null>(null);
    const year = card.source.match(/\b(?:19|20)\d\d\b/)?.[0];
    const roomy = useWide(1200);
    const question = (
        <>
            {year && <p className="mcqAt">{year}</p>}
            <McqText question={card.question} />
        </>
    );
    return (
        <Modal full bare title={label(card.topic)} close={close}>
            <div className="focus mcqRound">
                <Stage topic={card.topic} close={close}>
                    <h2 className="bigAsk">{label(card.topic)}</h2>
                    {roomy && <div className="beside">{question}</div>}
                </Stage>
                <section className="sheet">
                    <div className="sheetBody">
                        {!roomy && question}
                        <PlayCard bare card={card} fromBank next={next} finish={result ?? close} last={result && 'See result'} dock={dock} />
                    </div>
                    <div className="dock answerDock" ref={setDock} />
                </section>
            </div>
        </Modal>
    );
}
