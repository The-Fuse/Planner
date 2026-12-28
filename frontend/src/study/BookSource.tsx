import { useState, useContext } from 'react';
import { BookOpen, Check, Trash2 } from 'lucide-react';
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
    return (
        <section className="bookSource">
            <small>
                {topic.subject} · {label(topic)}
            </small>
            <h2>Add context for this chapter</h2>
            <p>
                Paste a short passage or your own notes. Saved text syncs across devices. Select it to include
                it in a tutor prompt.
            </p>
            {passages.map((p) => (
                <div key={p.id} className="sourceRow">
                    <details className="extra">
                        <summary>
                            <BookOpen /> {p.title}
                        </summary>
                        <p className="writing">{p.text}</p>
                    </details>
                    <button className="link" onClick={() => use(p.id)}>
                        {selected?.id === p.id ? <Check /> : 'Use'}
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
                            <Trash2 />
                        </button>
                    )}
                </div>
            ))}
            <label>
                Source label (optional)
                <input
                    placeholder="Book and page, or a topic"
                    value={title}
                    maxLength={160}
                    onChange={(e) => name(e.target.value)}
                />
            </label>
            <label>
                Passage
                <textarea
                    rows={7}
                    placeholder="Enter a few lines to study…"
                    value={text}
                    onChange={(e) => write(e.target.value)}
                />
            </label>
            <small>
                {text.trim().length} / 6,000 characters{' '}
                {text.trim().length > 6000 ? '· Shorten the passage to save it.' : ''}
            </small>
            <div className="actions">
                <button className="secondary" onClick={back}>
                    Cancel
                </button>
                <button
                    className="primary"
                    onClick={save}
                    disabled={!text.trim() || text.trim().length > 6000}
                >
                    Save & use
                </button>
            </div>
        </section>
    );
}
