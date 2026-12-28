import { API } from '../api';
import { useEffect, useState, useSyncExternalStore, ReactNode } from 'react';
import { CloudCheck, CloudOff, LoaderCircle, KeyRound } from 'lucide-react';
import { StudySync, download } from './sync';
import { Modal } from './Session';

export const sync = new StudySync(API.replace(/\/$/, '') + '/api/study');
export const usePlan = () => useSyncExternalStore(sync.subscribe, sync.snapshot);
export function Status() {
    const { status } = usePlan();
    const ok = status === 'synced';
    return (
        <span className="sync" title={ok ? 'Saved to the planner database' : status}>
            {ok ? (
                <CloudCheck />
            ) : status === 'saving' || status === 'loading' ? (
                <LoaderCircle />
            ) : (
                <CloudOff />
            )}
            {ok
                ? 'Synced'
                : status === 'saving'
                  ? 'Saving…'
                  : status === 'loading'
                    ? 'Connecting…'
                    : 'Sync paused'}
        </span>
    );
}
export function Connection({ children }: { children: ReactNode }) {
    const { s, status, ready, differences, canMerge } = usePlan();
    const [token, setToken] = useState('');
    const [attempted, setAttempted] = useState(false);
    useEffect(sync.connect, []);
    const retry = () => void sync.retry();
    if (!ready && status === 'loading')
        return (
            <div className="connecting">
                <Status />
            </div>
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
                <button className="primary">
                    <KeyRound /> Unlock planner
                </button>
            </form>
        ) : status === 'conflict' ? (
            <>
                <p>
                    Another tab or device saved a newer plan. Your edits are safe here.
                    {differences?.length
                        ? ' Changes in ' +
                          differences
                              .map(
                                  (k) =>
                                      (
                                          ({
                                              selected: 'current chapter',
                                              drafts: 'study drafts',
                                              reviewDrafts: 'practice drafts',
                                          }) as Record<string, string>
                                      )[k] ?? k,
                              )
                              .join(', ') +
                          '.'
                        : ''}
                </p>
                {canMerge && (
                    <>
                        <p>
                            There are no conflicting answers. Keep both sets of drafts, the furthest timer for
                            each step and this tab’s chapter.
                        </p>
                        <button className="primary" onClick={sync.merge}>
                            Combine drafts
                        </button>
                    </>
                )}
                <button className={canMerge ? 'link' : 'primary'} onClick={() => void sync.useServer()}>
                    Download my edits & load latest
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
            <main className="panel gate">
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
