/** A streak flame that actually burns.
 *
 *  Scaling and fading a static icon reads as a pulsing logo, not fire — what
 *  sells a flame is the silhouette changing shape. So the body and the core
 *  each morph between three hand-drawn tongues on their own loop (SMIL `d`
 *  interpolation, which needs every variant to share the same command
 *  structure), with a spark rising off the tip. No Lottie runtime, no JSON
 *  payload, and it keeps burning whether or not React re-renders — the
 *  animation lives in the document, not in a component's state.
 */
export function StreakFlame({ size = 20 }: { size?: number }) {
    return (
        <svg
            width={size} height={size} viewBox="0 0 24 24" aria-hidden
            style={{ display: 'block', overflow: 'visible' }}
        >
            <defs>
                <linearGradient id="sf-body" x1="12" y1="1" x2="12" y2="23" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#ffd08a" />
                    <stop offset="0.45" stopColor="#ff9a3c" />
                    <stop offset="1" stopColor="#f2542d" />
                </linearGradient>
                <linearGradient id="sf-core" x1="12" y1="8" x2="12" y2="20" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#fff8e2" />
                    <stop offset="1" stopColor="#ffc247" />
                </linearGradient>
            </defs>

            {/* Body — licks left and right, ~1.5s */}
            <path fill="url(#sf-body)" d="M12 1.4c0 0-7.6 7.1-7.6 13.5a7.6 7.6 0 0 0 15.2 0c0-4.6-3.9-7.6-5.5-11.6 0 3.6-1.5 5.7-3 7.2-.8-2.4.9-6.2.9-9.1Z">
                <animate
                    attributeName="d"
                    dur="1.5s" repeatCount="indefinite" calcMode="spline"
                    keyTimes="0;0.33;0.66;1"
                    keySplines="0.4 0 0.6 1;0.4 0 0.6 1;0.4 0 0.6 1"
                    values="
                        M12 1.4c0 0-7.6 7.1-7.6 13.5a7.6 7.6 0 0 0 15.2 0c0-4.6-3.9-7.6-5.5-11.6 0 3.6-1.5 5.7-3 7.2-.8-2.4.9-6.2.9-9.1Z;
                        M12.8 1c0 0-8.4 7.6-8.4 14a7.6 7.6 0 0 0 15.2 0c0-4.2-3.4-7.2-5-11.2 0 3.4-1.8 5.9-3.3 7.4-.8-2.4 1.5-7 1.5-10.2Z;
                        M11.2 0.8c0 0-6.9 7.4-6.9 14.2a7.6 7.6 0 0 0 15.2 0c0-4.8-4.3-7.9-5.9-11.9 0 3.8-1.2 5.5-2.7 7-.8-2.4.3-6.4.3-9.3Z;
                        M12 1.4c0 0-7.6 7.1-7.6 13.5a7.6 7.6 0 0 0 15.2 0c0-4.6-3.9-7.6-5.5-11.6 0 3.6-1.5 5.7-3 7.2-.8-2.4.9-6.2.9-9.1Z"
                />
            </path>

            {/* Core — faster and out of phase, so the inside never moves with
                the edge (the thing that makes real fire look alive) */}
            <path fill="url(#sf-core)" d="M12 9.2c0 0-3.6 3.6-3.6 6.6a3.6 3.6 0 0 0 7.2 0c0-2.4-2.1-4.1-3.6-6.6Z">
                <animate
                    attributeName="d"
                    dur="0.95s" repeatCount="indefinite" calcMode="spline"
                    keyTimes="0;0.33;0.66;1"
                    keySplines="0.4 0 0.6 1;0.4 0 0.6 1;0.4 0 0.6 1"
                    values="
                        M12 9.2c0 0-3.6 3.6-3.6 6.6a3.6 3.6 0 0 0 7.2 0c0-2.4-2.1-4.1-3.6-6.6Z;
                        M12.4 8.4c0 0-4 4-4 7a3.6 3.6 0 0 0 7.2 0c0-2.2-1.9-4.3-3.2-7Z;
                        M11.6 8.8c0 0-3.2 3.8-3.2 6.8a3.6 3.6 0 0 0 7.2 0c0-2.6-2.4-4-4-6.8Z;
                        M12 9.2c0 0-3.6 3.6-3.6 6.6a3.6 3.6 0 0 0 7.2 0c0-2.4-2.1-4.1-3.6-6.6Z"
                />
                <animate attributeName="opacity" dur="0.95s" repeatCount="indefinite"
                    values="0.95;1;0.8;0.95" keyTimes="0;0.35;0.7;1" />
            </path>

            {/* Spark off the tip */}
            <circle r="0.9" fill="#ffd98a" cx="12" cy="3" opacity="0">
                <animate attributeName="cy" dur="2.1s" repeatCount="indefinite" values="4;-2" />
                <animate attributeName="cx" dur="2.1s" repeatCount="indefinite" values="12;13.4;12.2" keyTimes="0;0.6;1" />
                <animate attributeName="opacity" dur="2.1s" repeatCount="indefinite"
                    values="0;0.85;0" keyTimes="0;0.35;1" />
                <animate attributeName="r" dur="2.1s" repeatCount="indefinite" values="0.9;0.35" />
            </circle>
        </svg>
    );
}
