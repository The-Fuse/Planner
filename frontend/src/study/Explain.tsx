import { useEffect, useState } from 'react';
import { Glyph } from './Glyph';
import { soFar } from './live';
import { KeepText } from './KeepText';
import { SaveNote } from './Lab';
import { PromptBox } from './Tutor';
import { withBook } from './learning';
import { FeedbackText, Responses } from './PlanConnection';
import { Passage, Topic } from './model';
import {
    Explanation,
    explainPrompt,
    explanationText,
    loadExplanation,
    parseExplanation,
    saveExplanation,
} from './picture';

function Picture({ value }: { value: NonNullable<Explanation['picture']> }) {
    if (value.kind === 'compare')
        return (
            <div className="picCompare" data-columns={value.columns.length}>
                <div className="picHead" aria-hidden="true">
                    {value.columns.map((c) => (
                        <b key={c}>{c}</b>
                    ))}
                </div>
                {value.rows.map((r) => (
                    <div key={r.point} className="picRow">
                        <small>{r.point}</small>
                        {value.columns.map((c, i) => (
                            <p key={c}>
                                <span className="who">{c}</span>
                                {r.cells[i]}
                            </p>
                        ))}
                    </div>
                ))}
            </div>
        );
    return (
        <figure className={value.kind === 'chain' ? 'picChain' : 'picParts'}>
            {value.kind === 'parts' && <figcaption>{value.centre}</figcaption>}
            <ol>
                {value.nodes.map((n, i) => (
                    <li key={i} style={{ animationDelay: i * 90 + 'ms' }}>
                        <span className="pic" aria-hidden="true">
                            {n.icon || i + 1}
                        </span>
                        <span className="picText">
                            <b>{n.label}</b>
                            {n.note && <small>{n.note}</small>}
                        </span>
                        {value.kind === 'chain' && i < value.nodes.length - 1 && (
                            <span className="arrow">
                                {n.link && <small>{n.link}</small>}
                                <Glyph name="next" />
                            </span>
                        )}
                    </li>
                ))}
            </ol>
        </figure>
    );
}
export function Drawn({ value }: { value: Explanation }) {
    return (
        <>
            <p className="idea">{value.idea}</p>
            {value.picture && <Picture value={value.picture} />}
            {value.example && <p>{value.example}</p>}
            <div className="asides">
                {value.trap && (
                    <p>
                        <b>Don’t mix up</b>
                        {value.trap}
                    </p>
                )}
                {value.check && (
                    <p>
                        <b>Ask yourself</b>
                        {value.check}
                    </p>
                )}
            </div>
        </>
    );
}
function Arrived({ text, done }: { text: string; done: (e: Explanation) => void }) {
    const value = parseExplanation(text);
    useEffect(() => {
        if (value) done(value);
    }, [text]);
    return value ? null : <FeedbackText text={text} />;
}
export function Explain({
    topic,
    question,
    source,
    replies,
}: {
    topic: Topic;
    question: string;
    source?: Passage;
    replies: Responses;
}) {
    const [value, set] = useState(() => loadExplanation(topic, question));
    const [prompt, ask] = useState('');
    const request = () => ask(withBook(explainPrompt(topic, question, value?.example), source));
    if (prompt)
        return (
            <section className="explain waiting" aria-live="polite">
                <PromptBox
                    wait={{ text: 'Drawing the idea…' }}
                    auto
                    sealed
                    prompt={prompt}
                    replies={replies}
                    renderLive={(text) => {
                        const value = parseExplanation(soFar(text));
                        return value ? <Drawn value={value} /> : null;
                    }}
                    renderReply={(text) => (
                        <Arrived
                            text={text}
                            done={(e) => {
                                set(e);
                                saveExplanation(topic, question, e);
                                ask('');
                            }}
                        />
                    )}
                />
            </section>
        );
    if (!value)
        return (
            <button className="explainStart" onClick={request}>
                <span className="pic" aria-hidden="true">
                    <Glyph name="hint" />
                </span>
                <span>
                    <b>See the idea as a picture</b>
                    <small>One example, drawn step by step</small>
                </span>
                <Glyph name="next" />
            </button>
        );
    return (
        <KeepText topic={topic}>
            <section className="explain" aria-label="Explanation">
                <Drawn value={value} />
                <div className="explainFoot">
                    <button className="link" onClick={request}>
                        <Glyph name="refresh" /> Another example
                    </button>
                    <SaveNote
                        topic={topic}
                        title={question}
                        text={explanationText(value)}
                        idea={JSON.stringify(value)}
                    />
                </div>
            </section>
        </KeepText>
    );
}
