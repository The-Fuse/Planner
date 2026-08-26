import { motion } from 'framer-motion';
import { useSettings } from '../settings';
import { DAY_START, LEAD_MIN, WINDOWS, hourLabel } from '../schedule';

/** −/value/+ stepper: 32px round chips flanking a large tabular value */
function Stepper({
    label, value, min, max, step, onChange,
}: {
    label: string; value: number; min: number; max: number; step: number;
    onChange: (v: number) => void;
}) {
    const set = (v: number) => onChange(Math.min(max, Math.max(min, v)));
    return (
        <div className="flex items-center justify-between">
            <span className="text-[14px] text-on-surface/85">{label}</span>
            <div className="flex items-center gap-4">
                <button
                    aria-label={`Decrease ${label}`}
                    disabled={value <= min}
                    className="w-8 h-8 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70 disabled:opacity-30"
                    onClick={() => set(value - step)}
                >
                    <span className="material-symbols-outlined text-[18px]">remove</span>
                </button>
                <span className="pixel text-[22px] text-white w-10 text-center">{value}</span>
                <button
                    aria-label={`Increase ${label}`}
                    disabled={value >= max}
                    className="w-8 h-8 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70 disabled:opacity-30"
                    onClick={() => set(value + step)}
                >
                    <span className="material-symbols-outlined text-[18px]">add</span>
                </button>
            </div>
        </div>
    );
}

/** iOS-style glass switch row */
function ToggleRow({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
    return (
        <button
            className="w-full flex items-center justify-between bg-transparent border-0 p-0 cursor-pointer"
            role="switch"
            aria-checked={on}
            aria-label={label}
            onClick={() => onChange(!on)}
        >
            <span className="text-[14px] text-on-surface/85">{label}</span>
            <span
                className="relative w-[46px] h-[28px] rounded-full transition-colors flex-shrink-0"
                style={{ background: on ? '#a9b6f0' : 'rgba(255,255,255,0.12)' }}
            >
                <span
                    className="absolute top-[3px] w-[22px] h-[22px] rounded-full bg-white transition-all"
                    style={{ left: on ? '21px' : '3px' }}
                />
            </span>
        </button>
    );
}

/** Full-screen settings sheet: focus lengths, sounds, memory, reminders */
export function SettingsSheet({ onClose }: { onClose: () => void }) {
    const [settings, setSettings] = useSettings();
    return (
        <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'spring', stiffness: 300, damping: 32 }}
            className="fixed inset-0 z-[70] flex flex-col bg-[#08090b]/85 backdrop-blur-2xl px-8 pb-10 pt-[calc(env(safe-area-inset-top)+1.5rem)]"
        >
            <div className="flex items-center justify-between">
                <h2 className="font-display text-[22px] font-semibold text-on-surface tracking-tight">Settings</h2>
                <button
                    aria-label="Close settings"
                    className="w-10 h-10 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70"
                    onClick={onClose}
                >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar mt-6 space-y-4">
                <div className="glass-card rounded-[24px] px-5 py-5 space-y-5">
                    <p className="mono-label text-white/50">Session lengths</p>
                    <Stepper label="Focus" value={settings.focusMin} min={15} max={60} step={5}
                        onChange={v => setSettings({ focusMin: v })} />
                    <Stepper label="Break" value={settings.breakMin} min={3} max={15} step={1}
                        onChange={v => setSettings({ breakMin: v })} />
                    <Stepper label="Long break" value={settings.longBreakMin} min={10} max={30} step={5}
                        onChange={v => setSettings({ longBreakMin: v })} />
                </div>

                <div className="glass-card rounded-[24px] px-5 py-5 space-y-4">
                    <p className="mono-label text-white/50">Sound</p>
                    <ToggleRow label="Phase chimes" on={settings.chimes} onChange={v => setSettings({ chimes: v })} />
                    <ToggleRow label="Ambient noise" on={settings.ambient} onChange={v => setSettings({ ambient: v })} />
                </div>

                <div className="glass-card rounded-[24px] px-5 py-5 space-y-4">
                    <p className="mono-label text-white/50">Memory</p>
                    <ToggleRow label="Recall after finishing" on={settings.recall} onChange={v => setSettings({ recall: v })} />
                </div>

                <div className="glass-card rounded-[24px] px-5 py-5 space-y-2">
                    <p className="mono-label text-white/50">Reminders</p>
                    <ToggleRow
                        label={`Notify ${LEAD_MIN} min before each block`}
                        on={settings.blockReminders}
                        onChange={v => setSettings({ blockReminders: v })}
                    />
                    <p className="text-on-surface-variant/40 text-[11px] leading-relaxed">
                        Brief at {hourLabel(DAY_START)}
                        {' · '}Paper {hourLabel(WINDOWS.news.start)}–{hourLabel(WINDOWS.news.end)}
                        {' · '}Morning {hourLabel(WINDOWS.morning.start)}–{hourLabel(WINDOWS.morning.end)}
                        {' · '}Recall {hourLabel(WINDOWS.recall.start)}–{hourLabel(WINDOWS.recall.end)}
                        {' · '}Evening {hourLabel(WINDOWS.evening.start)}–{hourLabel(WINDOWS.evening.end)}
                        <br />Sent by the app itself — no server, works offline.
                        Tap a block on the day map to move it for today.
                    </p>
                </div>

            </div>
        </motion.div>
    );
}
