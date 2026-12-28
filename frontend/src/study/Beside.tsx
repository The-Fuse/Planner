// What stands beside the writing on a wide screen. It helps to start, and never gives the answer away.
const near5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

export function AnswerPlan({ goal, count }: { goal: number; count: number }) {
    const end = near5(goal * 0.15);
    const parts = [
        ['Introduction', 'Say what the question is about in a line or two.', end],
        ['Body', 'Answer each part it asks, a new point each time, with an example.', goal - 2 * end],
        ['Conclusion', 'Give your judgement, or the way forward.', end],
    ] as const;
    let from = 0;
    return (
        <ol className="answerPlan" aria-label="Answer plan">
            {parts.map(([name, what, size], i) => {
                const start = from;
                from += size;
                const here = count >= start && (count < from || i === 2);
                return (
                    <li key={name} data-here={here || undefined} data-done={(count >= from && !here) || undefined}>
                        <b>{name}</b>
                        <small>{size} words</small>
                        <p>{what}</p>
                    </li>
                );
            })}
        </ol>
    );
}

export function RecallCues() {
    return (
        <div className="recallCues">
            <b>Stuck? Go one by one</b>
            <ul>
                <li>What it means</li>
                <li>Names, dates and Articles</li>
                <li>How it works, or why it happened</li>
                <li>Problems and criticism</li>
                <li>An example</li>
            </ul>
        </div>
    );
}
