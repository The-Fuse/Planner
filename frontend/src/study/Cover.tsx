// Every book is a place with a path to its summit. The paintings live in covers/.
import { Subject, subjects } from './model';

const files = import.meta.glob('./covers/*.webp', { eager: true, import: 'default' }) as Record<string, string>;
// Every painting, so all of them can be kept on the device at once.
export const paintings = Object.values(files);
export function Cover({ subject }: { subject: Subject }) {
    const file = subject.toLowerCase().replace(/[^a-z]+/g, '-');
    return <img className="cover" src={files['./covers/' + file + '.webp']} alt="" decoding="async" />;
}

// The painting Today last showed, so opening the app starts on it and the page settles in around it.
const key = 'planner-place';
export function lastPlace(): Subject {
    try {
        return subjects.find((x) => x === localStorage.getItem(key)) ?? 'Geography';
    } catch {
        return 'Geography';
    }
}
export function rememberPlace(subject: Subject) {
    try {
        localStorage.setItem(key, subject);
    } catch {
        // Private browsing: it opens on the usual painting.
    }
}
