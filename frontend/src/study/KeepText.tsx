// An explanation to read. Selecting any of it offers to keep just that part in the chapter's notes.
import { ReactNode, useEffect, useRef, useState } from 'react';
import { localToday } from '../day';
import { sync } from './Connection';
import { Glyph } from './Glyph';
import { picked } from './memory';
import { Topic } from './model';

type Spot = { text: string; x: number; y: number };
export function KeepText({ topic, children }: { topic: Topic; children: ReactNode }) {
    const area = useRef<HTMLDivElement>(null);
    const button = useRef<HTMLButtonElement>(null);
    const [spot, setSpot] = useState<Spot>();
    const [saved, setSaved] = useState(false);
    useEffect(() => {
        function look() {
            const sel = document.getSelection();
            const text = sel?.toString().trim().replace(/\s*\n\s*/g, '\n') ?? '';
            const range = sel?.rangeCount ? sel.getRangeAt(0) : undefined;
            // An explanation is far shorter than a note may be, so the text always fits.
            if (!range || text.length < 2 || !area.current?.contains(range.commonAncestorContainer)) {
                setSpot(undefined);
                return;
            }
            // Under the selection: a phone puts its own Copy menu above.
            const box = range.getBoundingClientRect();
            setSaved(false);
            setSpot({
                text,
                x: Math.min(Math.max(box.left + box.width / 2, 90), innerWidth - 90),
                y: Math.min(Math.max(box.bottom + 14, 60), innerHeight - 150),
            });
        }
        document.addEventListener('selectionchange', look);
        window.addEventListener('scroll', look, true);
        return () => {
            document.removeEventListener('selectionchange', look);
            window.removeEventListener('scroll', look, true);
        };
    }, []);
    const shown = !!spot;
    useEffect(() => {
        // Above everything, wherever the page under it scrolls or sits.
        if (shown) button.current?.showPopover?.();
    }, [shown]);
    useEffect(() => {
        if (!saved) return;
        const id = setTimeout(() => document.getSelection()?.removeAllRanges(), 900);
        return () => clearTimeout(id);
    }, [saved]);
    function keep() {
        if (!spot || saved) return;
        const { notes } = sync.snapshot().s;
        if (!notes.some((n) => n.topic.id === topic.id && n.text === spot.text))
            sync.update({ notes: [{ topic, title: picked, date: localToday(), text: spot.text }, ...notes] });
        setSaved(true);
    }
    return (
        <div ref={area}>
            {children}
            {spot && (
                <button
                    ref={button}
                    className="keepText"
                    style={{ left: spot.x, top: spot.y }}
                    // Keeps the selection while it is tapped.
                    onPointerDown={(e) => e.preventDefault()}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={keep}
                    {...{ popover: 'manual' }}
                >
                    <Glyph name={saved ? 'saved' : 'save'} /> {saved ? 'Saved' : 'Save to notes'}
                </button>
            )}
        </div>
    );
}
