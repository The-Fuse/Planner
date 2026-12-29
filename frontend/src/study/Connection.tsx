import { sync, usePlan } from './store';
import { useEffect, useState, ReactNode } from 'react';
import { download } from './sync';
import { Modal } from './Session';
import { Glyph } from './Glyph';
import { NavIcon } from './NavIcon';
import { Cover, lastPlace } from './Cover';

export { sync, usePlan };
// Saving is expected to work, so it says nothing. Only trouble is worth a mark.
export function Status() {
    const { status, ready } = usePlan();
    if (!ready || status === 'synced' || status === 'saving') return null;
    return (
        <span className="sync" aria-live="polite">
            <Glyph name={status === 'loading' ? 'refresh' : 'offline'} />
            {status === 'loading' ? 'Connecting…' : 'Not saved'}
        </span>
    );
}
// Today's own shape on a phone, for the first open on a device, when there is no plan yet to show.
function Shape() {
    const row = (a: string, b: string) => (
        <div className="taskRow">
            <span className="thumb" />
            <span className="grow">
                <u style={{ width: a, height: 14 }} />
                <u style={{ width: b, height: 10, marginTop: 10 }} />
            </span>
        </div>
    );
    return (
        <div className="planner shape" aria-hidden="true">
            <header>
                <i className="topEdge" />
                <div className="container bar">
                    <nav {...{ inert: '' }}>
                        {(['Today', 'Plan', 'Subjects'] as const).map((x) => (
                            <button key={x} tabIndex={-1} aria-current={x === 'Today' ? 'page' : undefined}>
                                <NavIcon name={x} />
                                {x}
                            </button>
                        ))}
                        <i className="navLine" />
                    </nav>
                </div>
            </header>
            <main className="container daily">
                <div className="heading">
                    <ol className="weekMarks">
                        {[...'MTWTFSS'].map((_, i) => (
                            <li key={i} />
                        ))}
                    </ol>
                    <u className="shapeTime" />
                </div>
                <section className="now card">
                    <Cover subject={lastPlace()} />
                    <div className="nowText">
                        <u style={{ width: 84, height: 10, marginTop: 5 }} />
                        <u style={{ width: '78%', height: 18, marginTop: 15 }} />
                        <u style={{ width: '60%', height: 11, marginTop: 14 }} />
                        <u style={{ height: 48, marginTop: 25, borderRadius: 14 }} />
                    </div>
                </section>
                <div className="alsoToday">
                    <small className="longWait">The first open can take up to a minute.</small>
                    <section className="card padded">
                        {row('52%', '70%')}
                        {row('74%', '56%')}
                        {row('64%', '48%')}
                    </section>
                </div>
            </main>
        </div>
    );
}
export function Connection({ children }: { children: ReactNode }) {
    const { s, status, ready, copy } = usePlan();
    const [token, setToken] = useState('');
    const [attempted, setAttempted] = useState(false);
    useEffect(sync.connect, []);
    const retry = () => void sync.retry();
    // Coming back from the ChatGPT sign-in opens a sheet that needs the real plan.
    const showCopy = copy && !new URLSearchParams(location.search).has('tutor');
    const copied = !ready && showCopy && (status === 'loading' || status === 'offline');
    if (!ready && !copied && status === 'loading')
        return (
            <>
                <Shape />
                <main className="opening" aria-busy="true">
                    <Cover subject={lastPlace()} />
                    <div className="openingText" aria-live="polite">
                        <i aria-hidden="true" />
                        <p>Opening your planner</p>
                        <small>The first open can take up to a minute.</small>
                    </div>
                </main>
            </>
        );
    const content =
        status === 'locked' ? (
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    setAttempted(true);
                    void sync.retry(token);
                }}
            >
                <label>
                    Private access key
                    <input
                        type="password"
                        autoComplete="current-password"
                        required
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                    />
                </label>
                <p>
                    {attempted
                        ? 'That key didn’t work. Try again.'
                        : 'Use the same planner key on each personal device. It will be remembered here.'}
                </p>
                <button className="primary">Unlock planner</button>
            </form>
        ) : status === 'invalid' || status === 'setup' ? (
            <>
                <p>
                    {status === 'setup'
                        ? 'Set PLANNER_ACCESS_KEY on the backend to enable private sync.'
                        : 'Could not validate the study data. Your server copy has not been replaced.'}
                </p>
                {ready && (
                    <button className="secondary" onClick={() => download(s)}>
                        Export this copy
                    </button>
                )}
                <button className="link" onClick={retry}>
                    Retry
                </button>
            </>
        ) : null;
    if (!ready && !copied)
        return (
            <main className="panel gate plannerGate">
                <Cover subject="Geography" />
                <h2>UPSC Planner</h2>
                {content ?? (
                    <>
                        <p>Can’t reach the planner database. Check your connection and try again.</p>
                        <button className="primary" onClick={retry}>
                            Retry
                        </button>
                    </>
                )}
            </main>
        );
    return (
        <>
            {/* One place for the page, copy or not, so it stays as it is when the real plan comes in. */}
            {copied && status === 'offline' && (
                <div className="offline" role="alert">
                    Can’t reach your planner. This is your last copy. <button onClick={retry}>Retry</button>
                </div>
            )}
            {children}
            {content && <Modal title="Resume sync">{content}</Modal>}
        </>
    );
}
