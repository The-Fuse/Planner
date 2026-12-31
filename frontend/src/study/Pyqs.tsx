// What UPSC has asked on this chapter. Tap a question to work on it.
import { useEffect, useState } from 'react';
import { Glyph } from './Glyph';
import { PromptBox } from './Tutor';
import { Responses, directTutor } from './PlanConnection';
import { Topic } from './model';
import { Pyq, loadPyqs, markLine, mergePyqs, parsePyqs, pyqPrompt, savePyqs } from './pyq';

function Arrived({ text, done, retry }: { text: string; done: (rows: Pyq[]) => void; retry: () => void }) {
    const rows = parsePyqs(text);
    useEffect(() => {
        if (rows) done(rows);
    }, [text]);
    return rows ? null : (
        <button className="secondary small" onClick={retry}>
            <Glyph name="refresh" /> Could not read that. Try again
        </button>
    );
}
export function Pyqs({
    topic,
    replies,
    picked,
    pick,
    locked = false,
    auto = false,
    own,
    onRows,
    onAsking,
}: {
    topic: Topic;
    replies: Responses;
    picked?: string;
    pick: (p?: Pyq) => void;
    locked?: boolean;
    auto?: boolean; // a chapter with no list yet asks for one on its own, once
    own?: () => void; // write one yourself: the list then ends with this and the way to more
    onRows?: (rows: Pyq[]) => void;
    onAsking?: (on: boolean) => void;
}) {
    const [rows, setRows] = useState(() => loadPyqs(topic));
    const [asking, ask] = useState(auto && !rows && directTutor() ? 1 : 0);
    const [none, setNone] = useState(false);
    useEffect(() => onAsking?.(asking > 0), [asking > 0]);
    const original = !!rows?.length && rows.every((p) => !p.year);
    const prompt = pyqPrompt(topic, rows);
    function fetchMore() {
        replies.delete(prompt);
        setNone(false);
        ask(asking + 1);
    }
    return (
        <section className="pyqs" aria-label="Previous-year questions">
            <header>
                <Glyph name="test" />
                {original ? (
                    <p className="grow noPyq">
                        <b>No PYQ found for this chapter.</b> Here’s a question to practise instead.
                    </p>
                ) : (
                    <b className="grow">
                        {own ? 'Questions on this chapter' : <>PYQs <small>from ChatGPT</small></>}
                    </b>
                )}
                {!own && !!rows?.length && !asking && (
                    <button className="icon" aria-label="More questions" title="More questions" onClick={fetchMore}>
                        <Glyph name="add" />
                    </button>
                )}
            </header>
            {!!rows?.length && (
                <ul>
                    {rows.map((p) => {
                        const on = picked === p.question;
                        return (
                            <li key={p.question}>
                                <button
                                    aria-pressed={on}
                                    disabled={locked}
                                    title={locked ? undefined : on ? 'Stop working on this' : 'Work on this question'}
                                    onClick={() => pick(on ? undefined : p)}
                                >
                                    <span>{p.question}</span>
                                    <small>
                                        {on && <Glyph name="done" label="Chosen" />}
                                        {markLine(p)}
                                    </small>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
            {asking > 0 ? (
                <PromptBox
                    key={asking}
                    auto
                    sealed
                    wait={{ text: 'Finding questions on this chapter…' }}
                    failed={() => onAsking?.(false)}
                    prompt={prompt}
                    replies={replies}
                    buttonLabel="Get PYQs"
                    renderReply={(text) => (
                        <Arrived
                            text={text}
                            retry={fetchMore}
                            done={(more) => {
                                const all = mergePyqs(rows ?? [], more);
                                setNone(all.length === (rows?.length ?? 0));
                                setRows(all);
                                savePyqs(topic, all);
                                onRows?.(all);
                                ask(0);
                            }}
                        />
                    )}
                />
            ) : (
                !rows?.length && (
                    <button className="fetchPyqs" onClick={fetchMore}>
                        <Glyph name="ai" />
                        {none ? 'Nothing came back. Ask again' : 'Get PYQs on this chapter'}
                    </button>
                )
            )}
            {own && (
                <div className="moreAsks">
                    <button onClick={own}>
                        <Glyph name="edit" /> Write my own question
                    </button>
                    {!!rows?.length && !asking && (
                        <button onClick={fetchMore}>
                            <Glyph name="add" /> Find more questions
                        </button>
                    )}
                </div>
            )}
            {none && !!rows?.length && !asking && <small className="hint">No more it was sure of.</small>}
        </section>
    );
}
