// ChatGPT's JSON while it is still being written: everything finished so far, closed off so it can be read.
// Only a whole top-level value, or a whole item in a top-level list, counts as finished.
export function soFar(text: string) {
    const start = text.search(/[[{]/);
    if (start < 0) return '';
    const open: string[] = [];
    let quoted = false;
    let cut = 0;
    let closers = '';
    const keep = (end: number) => {
        if (open.length > 2 || (open.length === 2 && open[1] === '}')) return;
        cut = end;
        closers = [...open].reverse().join('');
    };
    for (let i = start; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c === '\\') i++;
            else if (c === '"') quoted = false;
        } else if (c === '"') quoted = true;
        else if (c === '{' || c === '[') {
            open.push(c === '{' ? '}' : ']');
            if (open.length === 1) keep(i + 1);
        } else if (c === ',') keep(i);
        else if (c === '}' || c === ']') {
            open.pop();
            keep(i + 1);
            if (!open.length) break;
        }
    }
    return text.slice(start, cut) + closers;
}
// The backend sends one JSON object a line, and a line can arrive in two halves.
export async function readLive(body: ReadableStream<Uint8Array>, heard: (text: string) => void) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let rest = '';
    let feedback = '';
    let model = '';
    for (;;) {
        const { done, value } = await reader.read();
        rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
        const lines = rest.split('\n');
        rest = lines.pop() ?? '';
        let grew = false;
        for (const line of lines) {
            if (!line.trim()) continue;
            const part = JSON.parse(line);
            if (part.error) throw new Error(part.error);
            if (part.model) model = part.model;
            if (part.text) {
                feedback += part.text;
                grew = true;
            }
            if (part.done) return { feedback: feedback.trim(), model };
        }
        if (grew) heard(feedback);
        if (done) throw new Error('ChatGPT stopped before finishing. Try again.');
    }
}
