import { sync, usePlan } from './store';
import { useEffect, useState, ReactNode } from 'react';
import { download } from './sync';
import { Modal } from './Session';
import { Glyph } from './Glyph';
import { Cover, lastPlace } from './Cover';

export { sync, usePlan };
// Saving is expected to work, so it says nothing. Only trouble is worth a mark.
export function Status() {
    const { status } = usePlan();
    if (status === 'synced' || status === 'saving') return null;
    return (
        <span className="sync" aria-live="polite">
            <Glyph name={status === 'loading' ? 'refresh' : 'offline'} />
            {status === 'loading' ? 'Connecting…' : 'Not saved'}
        </span>
    );
}
export function Connection({ children }: { children: ReactNode }) {
    const { s, status, ready, canMerge } = usePlan();
    const [token, setToken] = useState('');
    const [attempted, setAttempted] = useState(false);
    useEffect(sync.connect, []);
    const retry = () => void sync.retry();
    if (!ready && status === 'loading')
        return (
            <main className="opening" aria-busy="true">
                <Cover subject={lastPlace()} />
                <div className="openingText" aria-live="polite">
                    <i aria-hidden="true" />
                    <p>Opening your planner</p>
                    <small>The first open can take up to a minute.</small>
                </div>
            </main>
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
        ) : status === 'conflict' ? (
            <>
                <p>
                    {canMerge
                        ? 'Your planner is open somewhere else too, and both have changes.'
                        : 'Your planner changed somewhere else, in the same place you were editing. Your version will be downloaded first.'}
                </p>
                {canMerge && (
                    <>
                        <button className="primary" onClick={sync.merge}>
                            Keep both
                        </button>
                    </>
                )}
                <button className={canMerge ? 'link' : 'primary'} onClick={() => void sync.useServer()}>
                    {canMerge ? 'Use the other version' : 'Load the latest'}
                </button>
            </>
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
    if (!ready)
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
            {status === 'offline' && (
                <div className="offline" role="alert">
                    Offline · Changes are waiting to sync. <button onClick={retry}>Retry</button>
                </div>
            )}
            {children}
            {content && <Modal title="Resume sync">{content}</Modal>}
        </>
    );
}
