// A Prelims question set out like the paper: the stem, its numbered statements, then what is asked.
import { mcqParts } from './practice';

export function Statements({ question }: { question: string }) {
    const { items, ask } = mcqParts(question);
    if (!items.length) return null;
    return (
        <div className="statements">
            <ol>
                {items.map((text, i) => (
                    <li key={i}>
                        <span aria-hidden="true">{i + 1}.</span>
                        {text}
                    </li>
                ))}
            </ol>
            {ask && <p>{ask}</p>}
        </div>
    );
}
export function McqText({ question }: { question: string }) {
    return (
        <div className="mcqText">
            <h3>{mcqParts(question).stem}</h3>
            <Statements question={question} />
        </div>
    );
}
