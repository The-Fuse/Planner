// The three pages of the bottom bar: an outline that turns solid on the open page.
import './nav.css';

const icons = {
    Today: (
        <>
            <path d="M3 18.5h18M12 5v3M3.7 9l2 2M20.3 9l-2 2M6 18.5a6 6 0 0 1 12 0" />
            <path className="navFill" d="M6 18.5a6 6 0 0 1 12 0z" />
        </>
    ),
    Plan: (
        <>
            <rect x="4" y="5.5" width="16" height="14.5" rx="3" />
            <path d="M4 10.2h16M8.5 3.5V7M15.5 3.5V7" />
            <path className="navFill" d="M4 10.2h16V17a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" />
            <circle className="navDot" cx="12" cy="15" r="1.5" />
        </>
    ),
    Subjects: (
        <>
            <path d="M12 7.5C9.5 5.7 6.5 5.3 3 6v12c3.5-.7 6.5-.3 9 1.5 2.5-1.8 5.5-2.2 9-1.5V6c-3.5-.7-6.5-.3-9 1.5zm0 0v12" />
            <path
                className="navFill"
                d="M12 7.5C9.5 5.7 6.5 5.3 3 6v12c3.5-.7 6.5-.3 9 1.5 2.5-1.8 5.5-2.2 9-1.5V6c-3.5-.7-6.5-.3-9 1.5z"
            />
            <path className="navFold" d="M12 8.2v10.8" />
        </>
    ),
};
export function NavIcon({ name }: { name: keyof typeof icons }) {
    return (
        <svg className="navIcon" viewBox="0 0 24 24" aria-hidden="true">
            {icons[name]}
        </svg>
    );
}
