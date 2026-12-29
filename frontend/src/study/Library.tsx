import { localPlanner, PlanConnection } from './PlanConnection';
import { download } from './sync';
import { useState } from 'react';
import './library.css';
import { State, Update, Topic, Subject, parseIndex, schema, dayTimes, hours } from './model';
import { Modal } from './Session';

type Shared = { s: State; update: Update; close: () => void };
export function IndexEditor({ s, update, close }: Shared) {
    const [title, setTitle] = useState(s.geoTitle);
    const [input, setInput] = useState(
        s.geo.map((t) => [t.chapter, t.start + '–' + t.end, t.hardness].join(' | ')).join('\n'),
    );
    const [error, setError] = useState('');
    return (
        <Modal title="Geography book index" close={close}>
          <div className="librarySheet">
            <p>
                Add one chapter per line. Enter its name, page range and optionally a difficulty from 1 to 5.
                This replaces the practice list in your rotation.
            </p>
            <label>
                Book name
                <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label>
                Chapters
                <textarea
                    rows={8}
                    placeholder={'1. Chapter title | 1–12 | 2\n2. Another chapter | 13–28 | 3'}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                />
            </label>
            {error && <p role="alert">{error}</p>}
            <button
                className="primary"
                disabled={!input.trim() || !title.trim()}
                onClick={() => {
                    try {
                        const geo = parseIndex(input);
                        const matches = (t: Topic) =>
                            t.subject !== 'Geography' ||
                            geo.some(
                                (x) => x.chapter === t.chapter && x.start === t.start && x.end === t.end,
                            );
                        if (s.drafts.some((d) => !matches(d.topic)))
                            throw new Error(
                                'Finish the open Geography session before replacing its chapter.',
                            );
                        update({
                            geo,
                            geoTitle: title.trim(),
                            selected: s.selected && matches(s.selected) ? s.selected : null,
                        });
                        close();
                    } catch (e) {
                        setError((e as Error).message);
                    }
                }}
            >
                Save index
            </button>
          </div>
        </Modal>
    );
}
export function Settings({ s, update, close }: Shared) {
    const [name, setName] = useState(s.name);
    const [err, setErr] = useState('');
    const [restore, setRestore] = useState<State | null>(null);
    const rotations: [string, Subject[], State['week']?][] = [
        ['Philosophy, Saturday Geography', ['Western Philosophy', 'Indian Philosophy'], { 6: 'Geography' }],
        ['Philosophy and Geography', ['Western Philosophy', 'Geography', 'Indian Philosophy', 'Geography']],
        ['Philosophy only', ['Western Philosophy', 'Indian Philosophy']],
        ['Geography only', ['Geography']],
    ];
    const chosen = rotations.findIndex(
        ([, r, week = {}]) => r.join() === s.rotation.join() && JSON.stringify(week) === JSON.stringify(s.week),
    );
    return (
        <Modal title="Settings" close={close}>
          <div className="librarySheet">
            <div className="row">
                {([['weekday', 'Weekdays'], ['weekend', 'Weekends']] as const).map(([key, title]) => (
                    <label className="grow" key={key}>
                        {title}
                        <select value={s[key]} onChange={(e) => update({ [key]: Number(e.target.value) })}>
                            {Array.from(new Set([0, ...dayTimes, s[key]]))
                                .sort((a, b) => a - b)
                                .map((x) => (
                                <option key={x} value={x}>
                                    {x ? hours(x) : 'Day off'}
                                </option>
                            ))}
                        </select>
                    </label>
                ))}
            </div>
            <label>
                Studying now
                <select
                    value={chosen}
                    onChange={(e) => {
                        const [, rotation, week = {}] = rotations[Number(e.target.value)];
                        update({ rotation, week, turn: 0, ...(e.target.value === '0' && { selected: null }) });
                    }}
                >
                    {chosen < 0 && <option value={-1}>Custom order</option>}
                    {rotations.map(([title], i) => (
                        <option key={title} value={i}>
                            {title}
                        </option>
                    ))}
                </select>
            </label>
            {localPlanner() && (
                <>
                    <h3>ChatGPT</h3>
                    <PlanConnection />
                </>
            )}
            <details className="quiet">
            <summary>Backup and more</summary>
            <label>
                First name
                <input
                    value={name}
                    maxLength={40}
                    onChange={(e) => setName(e.target.value)}
                    onBlur={() => (name.trim() ? update({ name: name.trim() }) : setName(s.name))}
                />
            </label>
            <div className="row wrap">
                <button className="secondary" onClick={() => download(s)}>
                    Export backup
                </button>
                <label className="secondary">
                    Restore backup
                    <input
                        type="file"
                        accept=".json"
                        className="file"
                        onChange={async (e) => {
                            const file = e.currentTarget.files?.[0];
                            if (!file) return;
                            setRestore(null);
                            try {
                                setRestore(schema.parse(JSON.parse(await file.text())));
                                setErr('');
                            } catch {
                                setErr('Choose a valid study plan backup.');
                            }
                        }}
                    />
                </label>
            </div>
            {err && <p role="alert">{err}</p>}
            {restore && (
                <div className="margin">
                    Replace the synced plan on all devices with {restore.journal.length} entries from the
                    backup?
                    <div className="actions">
                        <button className="link" onClick={() => setRestore(null)}>
                            Cancel
                        </button>
                        <button
                            className="secondary"
                            onClick={() => {
                                update(restore);
                                close();
                            }}
                        >
                            Replace data
                        </button>
                    </div>
                </div>
            )}
            <a className="link" href="?classic" target="_blank" rel="noreferrer">
                Open the previous planner
            </a>
            </details>
          </div>
        </Modal>
    );
}
