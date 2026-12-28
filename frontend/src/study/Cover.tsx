// Every book is a place with a path to its summit. The paintings live in covers/.
import { Subject } from './model';

const files = import.meta.glob('./covers/*.webp', { eager: true, import: 'default' }) as Record<string, string>;
export function Cover({ subject }: { subject: Subject }) {
    const file = subject.toLowerCase().replace(/[^a-z]+/g, '-');
    return <img className="cover" src={files['./covers/' + file + '.webp']} alt="" decoding="async" />;
}
