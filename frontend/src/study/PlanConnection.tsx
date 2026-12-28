import { useEffect, useState, ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';

type Account = { connected: boolean; signedIn: boolean; email?: string };
export const localPlanner = () => window.location.origin === 'http://127.0.0.1:5173';
export const personalPlanner = () =>
    typeof document !== 'undefined' &&
    document.querySelector('meta[name="planner-mode"]')?.getAttribute('content') === 'personal';
export const directTutor = () => localPlanner() || personalPlanner();
const usage = (
    <a className="link" href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">
        Manage usage <ExternalLink />
    </a>
);

async function request<T>(path: string, body?: object): Promise<T> {
    if (!localPlanner() && !(personalPlanner() && path === 'review'))
        throw new Error('Manage the tutor on your Mac.');
    const key = localStorage.getItem('planner-access');
    const res = await fetch('/api/study/tutor/' + path, {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        headers: {
            'Content-Type': 'application/json',
            'X-Study-Client': 'planner',
            ...(key ? { Authorization: 'Bearer ' + key } : {}),
        },
        body: JSON.stringify(body ?? {}),
        signal: AbortSignal.timeout(95000),
    });
    const data = await res.json();
    if (!res.ok)
        throw new Error(typeof data.detail === 'string' ? data.detail : 'Could not complete the request.');
    return data;
}

const messages: Record<string, string> = {
    cancelled: 'Sign-in cancelled. No review was sent.',
    expired: 'This sign-in expired. Start again in the same browser.',
    denied: 'You signed in without granting plan usage. No review was sent.',
    failed: 'Could not verify the ChatGPT connection. Try signing in again.',
};
export function PlanConnection({ outcome }: { outcome?: string }) {
    const [account, setAccount] = useState<Account>();
    const [message, show] = useState(messages[outcome ?? ''] || '');
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        request<Account>('status')
            .then(setAccount)
            .catch(() => show('Local tutor unavailable. Check that the local backend is running.'));
    }, []);
    async function connect() {
        setBusy(true);
        try {
            const { url } = await request<{ url: string }>('connect');
            if (new URL(url).origin !== 'https://auth.openai.com') throw new Error();
            window.location.assign(url);
        } catch {
            show('Could not start sign-in. Check your local connection.');
            setBusy(false);
        }
    }
    async function disconnect() {
        setBusy(true);
        try {
            const { revoked } = await request<{ revoked: boolean }>('disconnect');
            setAccount({ connected: false, signedIn: false });
            show(
                revoked
                    ? 'Disconnected on this Mac.'
                    : 'Signed out locally. Check the connection in ChatGPT settings to confirm revocation.',
            );
        } catch {
            show('Could not confirm sign-out. Check your connection.');
        } finally {
            setBusy(false);
        }
    }
    return (
        <>
            {message && <p role="alert">{message}</p>}
            {!account && !message && <p>Checking connection…</p>}
            {account && (
                <>
                    {account.signedIn && <small>Signed in {account.email && 'as ' + account.email}</small>}
                    {account.connected ? (
                        <>
                            <p>
                                Using your ChatGPT plan on this Mac. Requests share your allowance. Planner
                                has no paid API fallback.
                            </p>
                            <p>
                                In ChatGPT settings, turn off app credit use and set UPSC Planner’s weekly
                                limit below 100%. Planner cannot check these settings for you.
                            </p>
                            {usage}
                            <details className="extra">
                                <summary>Test with a sample answer</summary>
                                <PlanReview
                                    sample
                                    prompt="For a UPSC Geography review, ask one follow-up question about my explanation. Question: Why are the Himalayas rising? My attempt: The Indian and Eurasian plates converge and compress the crust."
                                />
                            </details>
                        </>
                    ) : (
                        <>
                            <p>
                                Connect your ChatGPT allowance for study plans, explanations and feedback.
                                Signing in sends no study material. No API key is used.
                            </p>
                            <button className="primary" disabled={busy} onClick={connect}>
                                Continue with ChatGPT
                            </button>
                        </>
                    )}
                    {account.signedIn && (
                        <div className="actions">
                            <button disabled={busy} onClick={disconnect}>
                                Disconnect ChatGPT
                            </button>
                            {account.connected && (
                                <button disabled={busy} onClick={connect}>
                                    Reconnect
                                </button>
                            )}
                        </div>
                    )}
                </>
            )}
        </>
    );
}

// Only render emphasis. Model output and user notes stay plain React text.
export function FeedbackText({ text }: { text: string }) {
    return (
        <p className="writing">
            {text
                .split(/\*\*([^*]+)\*\*/g)
                .map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}
        </p>
    );
}

type Reply = { feedback: string; model: string };
export type Responses = Map<string, Promise<Reply>>;
export function PlanReview({
    prompt,
    sample = false,
    coach,
    replies,
    save,
    saved,
    saveLabel,
    buttonLabel,
    renderReply,
    footer,
}: {
    prompt: string;
    sample?: boolean;
    coach?: boolean;
    replies?: Responses;
    footer?: (text: string) => ReactNode;
    saveLabel?: string;
    buttonLabel?: string;
    renderReply?: (text: string) => ReactNode;
    save?: (feedback: string) => void;
    saved?: (feedback: string) => boolean;
}) {
    const [external, paste] = useState('');
    const [verify, ask] = useState(false);
    const [confirmed, setConfirmed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, show] = useState('');
    const [result, setResult] = useState<Reply>();
    function observe(task: Promise<Reply>) {
        setBusy(true);
        show('');
        task.then(setResult)
            .catch((e) => {
                if (replies?.get(prompt) === task) replies.delete(prompt);
                if (e instanceof Error && e.message.includes('Confirm the app credit setting')) ask(true);
                else show(e instanceof Error ? e.message : 'Request unavailable.');
            })
            .finally(() => {
                setBusy(false);
                setConfirmed(false);
            });
    }
    useEffect(() => {
        const existing = replies?.get(prompt);
        if (existing) {
            observe(existing);
            return;
        }
    }, [sample, prompt, replies]);
    function review() {
        if ((verify && !confirmed) || busy || !prompt) return;
        const task =
            replies?.get(prompt) ??
            request<Reply>('review', {
                prompt,
                creditsDisabled: confirmed,
                useSaved: !verify,
                remember: verify && confirmed,
            });
        replies?.set(prompt, task);
        observe(task);
    }
    return (
        <div className="planReview">
            {sample && <p>{prompt}</p>}
            {error && (
                <p role="alert">
                    {error} {usage}
                </p>
            )}
            {result && renderReply ? (
                renderReply(result.feedback)
            ) : result ? (
                <div className="callout" aria-live="polite">
                    <small>ChatGPT · {result.model}</small>
                    <FeedbackText text={result.feedback} />
                    <small>Check suggestions against your book.</small>
                    {footer?.(result.feedback)}
                    {save && (
                        <button
                            type="button"
                            className="link"
                            disabled={saved?.(result.feedback)}
                            onClick={() => save(result.feedback)}
                        >
                            {saved?.(result.feedback)
                                ? 'Saved in reading notes'
                                : saveLabel || 'Save to reading notes'}
                        </button>
                    )}
                </div>
            ) : !directTutor() ? (
                <div className="manualReply">
                    <textarea
                        rows={3}
                        maxLength={12000}
                        placeholder="Paste ChatGPT’s reply here…"
                        aria-label="ChatGPT reply"
                        value={external}
                        onChange={(e) => paste(e.target.value)}
                    />
                    <button
                        className="secondary"
                        disabled={!external.trim()}
                        onClick={() => {
                            const reply = { feedback: external.trim(), model: 'Pasted reply' };
                            setResult(reply);
                            replies?.set(prompt, Promise.resolve(reply));
                        }}
                    >
                        Use reply
                    </button>
                </div>
            ) : (
                <>
                    <small className="usageLine">Using ChatGPT plan · {usage}</small>
                    <div className="reviewActions">
                        {verify && (
                            <>
                                <label className="creditCheck">
                                    <input
                                        type="checkbox"
                                        checked={confirmed}
                                        disabled={busy}
                                        onChange={(e) => setConfirmed(e.target.checked)}
                                    />
                                    App credits are off · Remember for this connection
                                </label>
                            </>
                        )}
                        <button
                            disabled={busy || (verify && !confirmed) || !prompt}
                            className="primary"
                            onClick={review}
                        >
                            {busy
                                ? 'Thinking…'
                                : sample
                                  ? 'Send sample to ChatGPT'
                                  : buttonLabel || (coach ? 'Ask ChatGPT' : 'Review with AI')}
                        </button>
                    </div>
                </>
            )}
            {result && !directTutor() && (
                <button
                    className="link"
                    onClick={() => {
                        replies?.delete(prompt);
                        setResult(undefined);
                    }}
                >
                    Replace reply
                </button>
            )}
        </div>
    );
}
