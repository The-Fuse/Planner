// ChatGPT inside the page: one bar to ask from, answers in the flow of the work.
import { useContext, useRef, useState } from 'react';
import { Glyph } from './Glyph';
import { BookSource } from './BookSource';
import { coachPrompt } from './Coach';
import { SaveNote } from './Lab';
import { PassageContext } from './PassageContext';
import { FeedbackText, Responses } from './PlanConnection';
import { PromptBox } from './Tutor';
import { Draft } from './model';
import { withBook } from './learning';
import { practicePrompt, studyFocus } from './practice';

type Item = { id: number; at: number; hint: boolean; title: string; prompt: string };

export function useHelper(draft: Draft, at: number, minutes: number, correction: string, replies: Responses) {
    const { selected, select } = useContext(PassageContext);
    const { topic } = draft;
    const [text, write] = useState('');
    const [items, setItems] = useState<Item[]>([]);
    const [addingAt, setAdding] = useState(-1); // the step the paste box was opened in
    const adding = addingAt === at;
    const add = (on: boolean) => setAdding(on ? at : -1);
    const count = useRef(0);
    async function send(hint: boolean) {
        const typed = text.trim();
        const id = ++count.current;
        const request = hint
            ? coachPrompt({ ...draft, step: 2 }, minutes, 'hint', '', correction)
            : practicePrompt(topic, 'ask', studyFocus(draft), typed, id);
        if (!request) return;
        const prompt = withBook(request, selected);
        // One request of a kind at a time, so a double tap never spends the allowance twice.
        const before = replies.get(prompt) ?? replies.get(items.find((r) => r.hint === hint)?.prompt ?? '');
        if (before) {
            const settled = await Promise.race([before, Promise.resolve(null)]).catch(() => null);
            if (!settled) return;
            replies.delete(prompt);
        }
        // A hint replaces the last one. Questions stack, newest first.
        setItems((rows) => [{ id, at, hint, prompt, title: typed }, ...rows.filter((r) => !hint || !r.hint)]);
        if (!hint) write('');
    }
    const bar = (
        <form
            className="askBar"
            onSubmit={(e) => {
                e.preventDefault();
                void send(false);
            }}
        >
            <button
                type="button"
                className="icon"
                aria-label="Add text from your book"
                title="Add text from your book"
                aria-pressed={adding || !!selected}
                onClick={() => add(!adding)}
            >
                <Glyph name="attach" />
            </button>
            <input
                aria-label="Ask ChatGPT about this chapter"
                placeholder="Ask anything…"
                maxLength={1500}
                value={text}
                onChange={(e) => write(e.target.value)}
            />
            <button className="icon send" aria-label="Send" title="Send" disabled={!text.trim()}>
                <Glyph name="send" />
            </button>
        </form>
    );
    const book = adding ? (
        <BookSource topic={topic} back={() => add(false)} />
    ) : selected ? (
        <button className="chip solid attached" title="Stop sending this text" onClick={() => select('')}>
            <Glyph name="attach" /> {selected.title} <Glyph name="close" />
        </button>
    ) : null;
    const answers = (hint: boolean) =>
        items
            .filter((item) => item.hint === hint && item.at === at) // each step shows only its own
            .map((item) => (
                <article key={item.id} className={hint ? 'reply hintReply' : 'reply'} aria-live="polite">
                    {!hint && <p className="myAsk">{item.title}</p>}
                    <button
                        className="icon"
                        aria-label="Remove reply"
                        title="Remove"
                        onClick={() => setItems((rows) => rows.filter((r) => r.id !== item.id))}
                    >
                        <Glyph name="close" />
                    </button>
                    <PromptBox
                        auto
                        sealed
                        coach
                        prompt={item.prompt}
                        replies={replies}
                        renderLive={(reply) => (
                            <>
                                <FeedbackText text={reply} />
                            </>
                        )}
                        renderReply={(reply) => (
                            <>
                                <FeedbackText text={reply} />
                                {!hint && <SaveNote topic={topic} title={item.title} text={reply} />}
                            </>
                        )}
                    />
                </article>
            ));
    return { bar, book, answers, hint: () => void send(true) };
}
