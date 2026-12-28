// The small part of Markdown that ChatGPT writes in. Parsed to data, never to HTML.
export type Block =
    | { kind: 'title'; text: string }
    | { kind: 'text'; text: string }
    | { kind: 'list'; ordered: boolean; items: string[] };
export function parseRich(source: string): Block[] {
    const blocks: Block[] = [];
    let open = false; // whether the next plain line continues the paragraph above
    for (const line of source.replace(/\r/g, '').split('\n')) {
        const text = line.trim();
        const title = text.match(/^#{1,6}\s+(.*?)\s*#*$/);
        const item = text.match(/^(?:([-*•])|(\d+)[.)])\s+(.*)$/);
        const last = blocks[blocks.length - 1];
        if (!text || /^([-*_])(\s*\1){2,}$/.test(text)) open = false;
        else if (title) {
            blocks.push({ kind: 'title', text: title[1].replace(/\*\*/g, '') });
            open = false;
        } else if (item) {
            const ordered = !!item[2];
            if (last?.kind === 'list' && last.ordered === ordered) last.items.push(item[3]);
            else blocks.push({ kind: 'list', ordered, items: [item[3]] });
            open = true;
        } else if (open && last?.kind === 'list' && !/^\*\*[^*]+:\*\*/.test(text)) last.items[last.items.length - 1] += ' ' + text;
        else if (open && last?.kind === 'text') last.text += '\n' + text;
        else {
            blocks.push({ kind: 'text', text });
            open = true;
        }
    }
    return blocks;
}
export type Span = { kind: 'plain' | 'strong' | 'em' | 'code'; text: string };
export function parseSpans(text: string): Span[] {
    return text
        .split(/(\*\*[^*]+\*\*|\*[^*\s](?:[^*\n]*[^*\s])?\*|`[^`\n]+`)/g)
        .filter(Boolean)
        .map((part) =>
            /^\*\*.+\*\*$/s.test(part)
                ? { kind: 'strong', text: part.slice(2, -2) }
                : /^\*.+\*$/s.test(part)
                  ? { kind: 'em', text: part.slice(1, -1) }
                  : /^`.+`$/.test(part)
                    ? { kind: 'code', text: part.slice(1, -1) }
                    : { kind: 'plain', text: part },
        );
}
