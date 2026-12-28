// "What changed?": the student says it in their own words, and the calendar behind shows the result.
import { useEffect, useRef, useState } from 'react';
import { Modal } from './Session';
import { Glyph } from './Glyph';
import { PromptBox } from './Tutor';
import { Responses } from './PlanConnection';
import { State } from './model';
import { Change, adjustPrompt, parseAdjust } from './replan';

const starts = [
    ['I need a day off', 'I need a day off on '],
    ['I’m running behind', 'I’m running behind. '],
];
export function Adjust({
    s,
    day,
    apply,
    close,
}: {
    s: State;
    day: string;
    apply: (c: Change) => void;
    close: () => void;
}) {
    const [text, write] = useState('');
    const [prompt, ask] = useState('');
    const input = useRef<HTMLInputElement>(null);
    const replies = useRef<Responses>(new Map());
    useEffect(() => {
        if (!prompt) input.current?.focus();
    }, [prompt]);
    return (
        <Modal title="What changed?" under=".planTop .icon" close={close}>
            {!prompt ? (
                <div className="adjust">
                    <div className="chips">
                        {starts.map(([name, start]) => (
                            <button
                                key={name}
                                className="chip"
                                onClick={() => {
                                    write(start);
                                    input.current?.focus();
                                }}
                            >
                                {name}
                            </button>
                        ))}
                    </div>
                    <form
                        className="askBar"
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (text.trim()) ask(adjustPrompt(s, day, text.trim()));
                        }}
                    >
                        <input
                            ref={input}
                            aria-label="What changed?"
                            placeholder="I’m travelling on Friday"
                            maxLength={500}
                            value={text}
                            onChange={(e) => write(e.target.value)}
                        />
                        <button className="icon send" aria-label="Send" disabled={!text.trim()}>
                            <Glyph name="send" />
                        </button>
                    </form>
                </div>
            ) : (
                <div className="adjust">
                    <p className="said">{text.trim()}</p>
                    <PromptBox
                        auto
                        sealed
                        coach
                        prompt={prompt}
                        replies={replies.current}
                        wait={{ text: 'Changing your plan…' }}
                        buttonLabel="Try again"
                        renderLive={() => null}
                        renderReply={(reply) => <Outcome reply={reply} s={s} day={day} apply={apply} />}
                    />
                    <button
                        className="link"
                        onClick={() => {
                            replies.current.delete(prompt);
                            ask('');
                        }}
                    >
                        Say it another way
                    </button>
                </div>
            )}
        </Modal>
    );
}
function Outcome({ reply, s, day, apply }: { reply: string; s: State; day: string; apply: (c: Change) => void }) {
    const read = parseAdjust(reply, s, day);
    useEffect(() => {
        if (read?.change) apply(read.change);
    }, [reply]);
    if (read?.change) return null;
    return (
        <p role={read ? undefined : 'alert'} aria-live="polite">
            {read ? read.reply || 'Your plan already looks like that.' : 'That reply could not be read. Nothing has changed.'}
        </p>
    );
}
