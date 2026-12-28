// The painted side of a page: way out, clock, the question, and the steps as bars.
import { ReactNode } from 'react';
import { Cover } from './Cover';
import { Glyph } from './Glyph';
import { Status } from './Connection';
import { Topic } from './model';

export function Stage({
    topic,
    close,
    clock,
    children,
}: {
    topic: Topic;
    close: () => void;
    clock?: ReactNode;
    children: ReactNode;
}) {
    return (
        <aside className="stage">
            <Cover subject={topic.subject} />
            <div className="stageTop">
                <button className="icon" aria-label="Exit" title="Exit" onClick={close}>
                    <Glyph name="back" />
                </button>
                <Status />
                {clock}
            </div>
            <div className="stageText">{children}</div>
        </aside>
    );
}
export type Bar = { name: string; fill: number; go?: () => void };
export function Bars({ items, at }: { items: Bar[]; at: number }) {
    return (
        <ol className="bars" aria-label="Steps" style={{ gridTemplateColumns: 'repeat(' + items.length + ', 1fr)' }}>
            {items.map(({ name, fill, go }, i) => (
                <li key={name}>
                    <button aria-current={i === at ? 'step' : undefined} disabled={!go} onClick={go}>
                        <i>
                            <b style={{ transform: 'scaleX(' + Math.max(i === at ? 0.04 : 0, Math.min(1, fill)) + ')' }} />
                        </i>
                        {name}
                    </button>
                </li>
            ))}
        </ol>
    );
}
