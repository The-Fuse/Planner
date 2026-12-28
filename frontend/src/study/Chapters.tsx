// One book in order. The strip shows how fresh every chapter is, and sliding along it moves the list.
import { useEffect, useRef, useState } from 'react';
import { Glyph } from './Glyph';
import { Held } from './memory';
import { Topic, brief, label, ordinal } from './model';

export function FreshnessStrip({ rows, at }: { rows: Held[]; at?: number }) {
    return (
        <span className="strip" data-many={rows.length > 60 || undefined} aria-hidden="true">
            {rows.map((h, i) => (
                <i key={h.topic.id} data-grip={h.grip} data-at={i === at || undefined} />
            ))}
        </span>
    );
}

export function BookRows({
    rows,
    current,
    pick,
}: {
    rows: Held[];
    current?: string; // the chapter open beside the list, or the one that comes next
    pick: (topic: Topic) => void;
}) {
    return (
        <>
            {rows.map(({ topic: t, grip }) => (
                <li key={t.id}>
                    <button aria-current={t.id === current || undefined} onClick={() => pick(t)}>
                        <small className="number">{ordinal(t)}</small>
                        <span className="grow">
                            {brief(t)}
                            <small>
                                {!t.starter && t.start + '–' + t.end}
                                {grip === 'fading' && (
                                    <span className="fadingWord">{t.starter ? 'fading' : ' · fading'}</span>
                                )}
                            </small>
                        </span>
                        {grip !== 'new' && (
                            <i
                                className="grip"
                                data-grip={grip}
                                role="img"
                                aria-label={grip === 'fresh' ? 'Fresh' : 'Fading'}
                            />
                        )}
                    </button>
                </li>
            ))}
        </>
    );
}

export function Chapters({
    rows,
    back,
    pick,
    search,
}: {
    rows: Held[];
    back: () => void;
    pick: (topic: Topic) => void;
    search: () => void;
}) {
    const [at, setAt] = useState(0);
    const bar = useRef<HTMLDivElement>(null);
    const list = useRef<HTMLUListElement>(null);
    const slid = useRef(0); // while the strip is held, it leads and the page follows
    useEffect(() => {
        function follow() {
            if (Date.now() - slid.current < 200) return;
            const line = bar.current!.getBoundingClientRect().bottom + 4;
            const items = Array.from(list.current!.children);
            const i = items.findIndex((x) => x.getBoundingClientRect().bottom > line);
            setAt(i < 0 ? items.length - 1 : i);
        }
        follow();
        window.addEventListener('scroll', follow, { passive: true });
        return () => window.removeEventListener('scroll', follow);
    }, []);
    function slide(i: number) {
        slid.current = Date.now();
        setAt(i);
        const row = list.current!.children[i].getBoundingClientRect();
        window.scrollBy(0, row.top - bar.current!.getBoundingClientRect().bottom);
    }
    return (
        <div className="plainPage">
            <div className="pageBar" ref={bar}>
                <div className="pageBarRow">
                    <button className="icon" aria-label="Back" onClick={back}>
                        <Glyph name="back" />
                    </button>
                    <h1>Chapters</h1>
                    <button className="icon" aria-label="Search chapters and notes" onClick={search}>
                        <Glyph name="search" />
                    </button>
                </div>
                {rows.length > 1 && (
                    <div className="slider">
                        <FreshnessStrip rows={rows} at={at} />
                        <input
                            type="range"
                            aria-label="Go to chapter"
                            aria-valuetext={label(rows[at].topic)}
                            min={0}
                            max={rows.length - 1}
                            value={at}
                            onChange={(e) => slide(Number(e.target.value))}
                        />
                    </div>
                )}
            </div>
            <ul className="bookList" ref={list}>
                <BookRows {...{ rows, pick }} />
            </ul>
        </div>
    );
}
