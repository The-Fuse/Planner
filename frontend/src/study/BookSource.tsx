import { useState, useContext } from 'react';
import { Glyph } from './Glyph';
import { PassageContext } from './PassageContext';
import { Topic, Passage, label } from './model';
import { sync } from './Connection';

export function BookSource({ topic, back }: { topic: Topic; back: () => void }) {
    const { passages, selected, select } = useContext(PassageContext);
    const [text, write] = useState('');
    const [title, name] = useState('');
    const [remove, confirm] = useState('');
    function use(id: string) {
        select(id);
        back();
    }
    function save() {
        const passage: Passage = {
            id: crypto.randomUUID(),
            topic,
            title: title.trim() || label(topic).slice(0, 160),
            text: text.trim(),
        };
        sync.update({ passages: [passage, ...sync.snapshot().s.passages] });
        use(passage.id);
    }
    const size = text.trim().length;
    return (
        <section className="bookSource">
            {passages.map((p) => (
                <div key={p.id} className="sourceRow">
                    <details className="quiet">
                        <summary>{p.title}</summary>
                        <p className="writing">{p.text}</p>
                    </details>
                    <button className="pick" aria-pressed={selected?.id === p.id} onClick={() => use(p.id)}>
                        {selected?.id === p.id && <Glyph name="done" />}
                        Use
                    </button>
                    {remove === p.id ? (
                        <button
                            className="link"
                            onClick={() => {
                                sync.update({
                                    passages: sync.snapshot().s.passages.filter((x) => x.id !== p.id),
                                });
                                if (selected?.id === p.id) select('');
                                confirm('');
                            }}
                        >
                            Confirm removal
                        </button>
                    ) : (
                        <button
                            className="icon"
                            aria-label={'Remove ' + p.title}
                            onClick={() => confirm(p.id)}
                        >
                            <Glyph name="close" />
                        </button>
                    )}
                </div>
            ))}
            <textarea
                aria-label="Text from your book"
                rows={5}
                placeholder="Paste a few lines from your book. ChatGPT will use them."
                value={text}
                onChange={(e) => write(e.target.value)}
            />
            {size > 0 && (
                <input
                    aria-label="Name for this text"
                    placeholder="Name it (optional)"
                    value={title}
                    maxLength={160}
                    onChange={(e) => name(e.target.value)}
                />
            )}
            {size > 6000 && <p role="alert">{size} of 6,000 characters. Shorten it to save.</p>}
            <div className="go">
                <button className="primary" onClick={save} disabled={!size || size > 6000}>
                    Use this
                </button>
                <button className="link" onClick={back}>
                    Cancel
                </button>
            </div>
        </section>
    );
}
