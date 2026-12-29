// A Mains answer written on paper: photograph it, and its words arrive in the answer to check and correct.
// The photos go with the check too, so the page itself is marked. They live in this tab only and are never saved.
import { useEffect, useRef, useState } from 'react';
import { Glyph } from './Glyph';
import { directTutor, readPhotos } from './PlanConnection';

const most = 4;
// Small enough to send from a phone, large enough to read.
async function shrink(file: File) {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const page = canvas.getContext('2d')!;
    page.fillStyle = '#fff'; // a see-through picture would turn black
    page.fillRect(0, 0, canvas.width, canvas.height);
    page.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return canvas.toDataURL('image/jpeg', 0.8);
}
// The empty page of a Mains answer.
export const writeHere = () =>
    directTutor() ? 'Book closed. Write here, or on paper and add a photo…' : 'Book closed. Start writing…';
// The pages that belong to this question's answer. Clearing the answer lets go of them.
export function usePhotos(question: string, answer: string) {
    const [held, hold] = useState<{ question: string; photos: string[] }>();
    const empty = !answer.trim();
    useEffect(() => {
        if (empty) hold(undefined);
    }, [empty]);
    const photos = held?.question === question && !empty ? held.photos : [];
    return [photos, (more: string[]) => hold({ question, photos: [...photos, ...more] })] as const;
}
// `add` puts the words after what is already written. `tell` says how it is going, beside the answer.
export function Handwritten({
    held,
    add,
    tell,
}: {
    held: number; // photos already with this answer
    add: (text: string, photos: string[]) => void;
    tell: (message: string) => void;
}) {
    const [busy, setBusy] = useState(false);
    const latest = useRef({ add, tell });
    latest.current = { add, tell };
    const here = useRef(true);
    useEffect(() => {
        here.current = true;
        return () => {
            here.current = false;
        };
    }, []);
    if (!directTutor()) return null;
    async function read(files: File[]) {
        if (!files.length) return;
        if (held + files.length > most) return tell('An answer can have up to ' + most + ' photos.');
        setBusy(true);
        tell('Reading your handwriting…');
        let said = '';
        try {
            const photos = await Promise.all(files.map(shrink)).catch(() => {
                throw new Error('Could not open that photo. Try a JPEG or PNG.');
            });
            const text = await readPhotos(photos);
            if (!here.current) return;
            latest.current.add(text, photos);
            said = 'Correct any word it misread. Your ' + (held + photos.length > 1 ? 'photos are' : 'photo is') + ' marked too.';
        } catch (e) {
            said = e instanceof Error ? e.message : 'Could not read that photo.';
        }
        if (!here.current) return;
        latest.current.tell(said);
        setBusy(false);
    }
    return (
        <label
            className="handwritten hintButton"
            title="Upload my handwritten answer"
            data-busy={busy || undefined}
        >
            <Glyph name="photo" />
            <span>Handwritten</span>
            <input
                type="file"
                className="file"
                accept="image/*"
                multiple
                disabled={busy}
                aria-label="Upload my handwritten answer"
                onChange={(e) => {
                    const files = Array.from(e.currentTarget.files ?? []);
                    e.currentTarget.value = ''; // so the same photo can be chosen again
                    void read(files);
                }}
            />
        </label>
    );
}
