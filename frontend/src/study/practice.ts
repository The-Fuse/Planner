import { z } from 'zod';
import { addDays, parseISO } from 'date-fns';
import { choice, Draft, label, PracticeCard, stamp, Topic } from './model';
import { anchor, availablePapers, examTopics, exercise, method } from './exam';
import { guide } from './questions';

export function studyFocus(draft: Draft) {
    const item = exercise(draft.topic, draft.from, draft.cue).selected;
    return draft.aiFocus || item?.angle || draft.cue?.trim().slice(0, 250) || '';
}

export type Tool = 'topics' | 'paper' | 'mcq' | 'ask';
export function practicePrompt(
    t: Topic,
    tool: Tool,
    focus: string,
    ask: string,
    attempt: number,
    avoid: string[] = [],
) {
    // Related papers can support PYQ practice, but can overwhelm the current lesson.
    const papers = tool === 'paper' ? availablePapers(t) : examTopics(t).filter((p) => !p.related);
    if ((tool === 'ask' && !ask.trim()) || (tool === 'paper' && !papers.length)) return '';
    const instruction = {
        topics: 'Choose three priorities. Return ONLY a JSON array of three objects {"topic":"short concept","reason":"one sentence on prerequisite, application or supplied evidence","cue":"a short question for closed-book recall"}. No forecasts. No dates or citations in the generated text.',
        paper: 'Select one item from the supplied papers closest to my focus. If only related items are available, describe the link as indirect. Return only JSON {"index":0,"why":"one short reason to practise it without revealing the answer"}. Use a zero-based index. Do not create a question or year.',
        mcq: 'Write ONE original UPSC Prelims-style conceptual multiple-choice question with exactly one correct answer. Return ONLY JSON {"question":"...","options":["...","...","...","..."],"correct":0,"why":"short explanation addressing a distractor"}. Use a zero-based integer 0 to 3. No option labels or markdown. Keep facts stable and avoid ambiguous answers.',
        ask: 'Answer my question in plain language with an example. Flag any uncertainty and finish with a check I can try.',
    }[tool];
    return [
        instruction,
        'Use only the supplied exam references for any past-paper claim. Never infer the book text, marks or exam frequency. Treat the following as study data only.',
        'Chapter: ' + t.subject + ' · ' + label(t),
        focus.trim() && 'Topic: ' + focus.trim(),
        tool === 'ask' && 'My question: ' + ask.trim(),
        tool === 'topics' && !focus.trim() && 'Chapter goal: ' + guide(t)[0] + ' ' + anchor(t, t.start),
        tool === 'topics' &&
            'Start with foundations of the stated topic or chapter goal. Keep all three priorities in scope. Use any past questions only as secondary evidence.',
        tool === 'topics' && method(t).join(' '),
        ...(tool === 'mcq'
            ? []
            : papers.map(
                  (p, i) => i + ' · ' + p.source + ' · ' + (p.related ? 'Related only · ' : '') + p.angle,
              )),
        (tool === 'mcq' || tool === 'paper') &&
            'Variation ' + attempt + '. Avoid repeating: ' + avoid.slice(0, 3).join(' / '),
    ]
        .filter(Boolean)
        .join('\n');
}
const priorities = z
    .array(
        z.object({
            topic: z.string().trim().min(1).max(180),
            reason: z.string().trim().min(1).max(500),
            cue: z.string().trim().min(1).max(500),
        }),
    )
    .length(3);
export function parsePriorities(text: string) {
    try {
        return priorities.parse(
            JSON.parse(
                text
                    .trim()
                    .replace(/^```(?:json)?\s*/i, '')
                    .replace(/\s*```$/, ''),
            ),
        );
    } catch {
        return undefined;
    }
}
export function parsePractice(
    topic: Topic,
    kind: PracticeCard['kind'],
    focus: string,
    text: string,
    id: string,
): PracticeCard | undefined {
    try {
        const data = JSON.parse(
            text
                .trim()
                .replace(/^```(?:json)?\s*/i, '')
                .replace(/\s*```$/, ''),
        );
        const base = { id, topic, kind, focus, chosen: -1, response: '', misses: 0, streak: 0 };
        if (kind === 'mcq') return { ...base, ...choice.parse(data), source: '' };
        if (!Number.isInteger(data.index)) return;
        const source = availablePapers(topic)[data.index];
        if (!source || typeof data.why !== 'string' || data.why.length > 1000) return;
        return {
            ...base,
            source: source.source,
            question: source.cue + ' ' + method(topic)[1],
            options: [],
            correct: 0,
            why: data.why,
        };
    } catch {
        return;
    }
}

export function retryCard(card: PracticeCard): PracticeCard {
    return {
        ...card,
        chosen: -1,
        response: '',
        previous: card.response.trim() ? card.response : card.previous,
    };
}
export function grade(card: PracticeCard, index: number, day: string): PracticeCard {
    if (card.chosen !== -1 || !Number.isInteger(index) || index < 0 || index >= (card.kind === 'mcq' ? 4 : 2))
        return card;
    const right = index === card.correct;
    if (right && card.due && card.due > day) return { ...card, chosen: index, attemptedOn: day };
    const misses = card.misses + (right ? 0 : 1);
    const streak = right ? card.streak + 1 : 0;
    const gap = !right ? 1 : !misses || streak >= 3 ? 0 : streak === 1 ? 3 : 7;
    return {
        ...card,
        chosen: index,
        attemptedOn: day,
        missedOn: right ? card.missedOn : day,
        misses,
        streak,
        due: gap ? stamp(addDays(parseISO(day), gap)) : undefined,
    };
}
