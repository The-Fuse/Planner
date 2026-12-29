# Design guidelines

Every book is a place with a path to its summit. The paintings carry the character; everything around them stays plain.

- **One next step.** Each screen has one filled green button. Other actions are grey buttons or underlined links.
- **Plain words.** Write "Chapter 4 · pages 131–136 · 45 min". No codes, no icon-only actions except back, close and week arrows.
- **Paintings.** `src/study/covers/<subject>.webp`, 1200 px wide, about 85 KB, drawn by `Cover.tsx`. A new book needs one hill right of centre, a winding path to the top and quiet sky at the upper left. They were generated with an image model; no people, flags or text.
- **Progress.** A thin line along a painting's bottom edge with a plain count (`3 / 15`). White on a poster.
- **Colour.** Tokens are at the top of `study.css` and follow the device's light or dark setting. Green (`--go`) means the next step, the current item or done. A subject's own colour (`--c`) appears only as a small label.
- **Type.** Figtree everywhere (`fonts/`, kept in the app, with its licence), 17 px body on a wide screen and 5% smaller throughout on a phone (`phone.css`). Titles are semibold, never bold. A chapter's name and the green button are semibold, other names medium, and subject, pages and time regular, so a name fits on one line.
- **Bottom bar.** Three outline icons (`NavIcon.tsx`, `nav.css`). The open page's icon turns solid, and a short green line slides to it along the top edge. On a wide screen the menu is a pill at the top centre instead.
- **Surfaces.** White cards with a 20 px radius on a soft grey-green page. Rows inside a card are split by a thin line.
- **Touch.** Targets are at least 44 px. Nothing scrolls sideways at 390 px.
- **A session is one question on one page.** The question sits on the book's painting and never moves; Read, Write and Fix slide past beside it. The dock at the bottom holds asking and the next step. Page numbers are one small line, opened only to correct them. Writing has no box, just room. ChatGPT answers inside the work, never in a side panel. Before adding anything here, ask which of the three steps it serves.
- **One page for all work.** Revision and quick reviews use the study page's painting, bars and dock (`Stage.tsx`, `Revise.tsx`). A new kind of work starts from these, not from its own layout. Inside a revision the page never reopens: the painting stays still and only the work side changes, with each MCQ right above its options.
- **An MCQ reads straight down.** Set out like the paper (`McqText.tsx`): a larger stem in medium weight, numbered statements, then what is asked. Size separates the question from its options, not bold. In a result, colour marks only the missed sign and the right answer. Choices are cards right under it, then the solution. After an answer the filled button is always the way on: Next question, or Done. It stays in the bottom bar, with save (a ribbon, solid once kept) at the far left, so a quick tap on Next never saves by mistake. There is no Try again on an MCQ: the answer has been seen, and a missed one comes back on its own day. Saving shows nothing while it works; **Not saved** appears only when it fails.
- **Explain with a picture.** One sentence, then a drawn chain, tree or comparison, then the example. Never a wall of text.
- **Settings.** Study time, what you are studying now and ChatGPT. Anything rarer goes under "Backup and more"; anything about one book lives on that book.

Styles: `study.css` (shared), `today.css`, `plan.css`, `subjects.css` (Subjects), `memory.css` (inside a subject), `library.css` (Settings, past work, weekly test), `session.css` (everything full screen), `focus.css` (the study page and reply text), `desktop.css` (900 px and wider) and `phone.css` (type below 900 px), loaded last.

Every step's way forward, skip included, sits in the bottom bar; nothing loose floats under the content. While ChatGPT works the page says what is happening in one line over a faint outline of what is coming (`Waiting` in `PlanConnection.tsx`). Neither verdict is filled until a check is back.

Today says each thing once. The week is the first line, with no app name, page name or date above it. Studied days are green, and the day's length (`3h`) sits at the end of the line and opens the plus and minus sheet; it goes away once the day is done. The sheet shows what the day will hold before it is saved. Only the first open task has a button, and the other rows start when tapped anywhere. A finished row has a tick and no "Done". When everything is done the card names tomorrow's chapter and the streak.

Plan is for looking first: a calendar list, one tinted block a day with its painting melting in from the right. It opens with today at the top; the title is the month in view and changes on scroll. The second line is subject · revision, with no label. Pages are small grey numbers in the bottom right corner, and the line along the bottom edge is the whole chapter with that day's part filled. A tick replaces the date of a finished day, and a day off is a thin line. No week arrows and no time controls. The gear for Settings is here and nowhere else.

The star beside the gear changes the plan in words. A change is always seen before it is saved: changed days turn green on the calendar itself, and one card says what changed with Undo and Keep it. The app writes that card from the real change, never from the reply. The tip card appears only for a weak chapter, one at a time.

Replies appear as they are written. A list shows only finished items, two faint lines mean more is coming, and totals, saving and the suggested verdict wait for the end. Recall opens on the whole chapter, never on a question that Mains will ask.

Subjects is posters: every subject under its exam paper, all on one page, nothing below them. The count is what is done, and a green number is what to revise today. Inside a subject the bottom bar is hidden. The painting runs to the screen's edges; the card over its foot names one chapter, says why in one line and holds the only green button. Chapters, Notes and Mistakes are three plain rows below. The app chooses; the student does not compare.

Chapters, on a phone, is the painting, the strip and plain rows in book order. A row has the name, one line under it (its days in the plan, its pages when it has none, the page reached, or the notes and mistakes it left) and how long it takes; a tick means done and amber means fading. Only the chapter to do now is bold, with a line for its pages, and the one green button stays at the thumb. The strip says the same for the whole book: green is fresh, amber fading, grey not done. On a wide screen the list beside the painting keeps number, name, pages and a dot.

Notes are for reading, so they use a book face (`--read`) with a thin grey line beside each note, the same on the chapter page and the Notes page. On a phone a chapter's page has no painting: its name and pages sit in the top bar and the notes start right under it. They are shown exactly as saved: no labels, bullets or bold added. Recall sits at the top right and nothing else floats over the text. Mistakes never shows the earlier wrong choice.

Opening the app shows the plan as this device last had it, at once. A thin line runs under the painting while the server is asked, and the green button dims if that takes a moment, because nothing can be started or changed until the server's plan is in. The three tabs can be read meanwhile. The first open on a device has no copy: a phone shows Today's own shape, and a wide screen the painting Today last showed. Words come only when there is a real wait.

## Desktop

Everything from 900 px up is in `desktop.css`; nothing in it touches the phone. `useWide` (`wide.ts`) is for the few places where the markup differs.

- **Today** is the painting, full screen: the menu at the top centre, the week on the left, the day's length on the right, the next step at the bottom left and the day's posters at the bottom right. A finished poster is ticked and faded.
- **Plan and Subjects** are plain pages without a painting. The menu shows only on Today, Plan and Subjects. Whatever a page keeps at its top (title, week, buttons) sits on the menu's own line, 62 px from the edge (`--top`), and the page starts 24 px under it (`--below`).
- **A subject** stays on one page. Its chapters are always open on the left, with the phone's strip, days, minutes, ticks and “Fading”; the search icon there looks only in this book. On the right are the book's notes, with its mistakes under them; each shows only when there is something in it. A chapter, or a run through the mistakes, takes the right side until it is closed. Escape closes the last one opened. The next chapter and its green button are one line along the bottom.
- **Studying** is one sheet over the painting with its own top row, as wide as Subjects. It has 26 px more painting above it than below. From 1200 px it has two columns: the question and what goes with it on the left, the work on the right. Notes are written on the sheet itself, with a line above them and no box. On a big monitor the sheet and its words both grow.
- **Small choices** (the day's length, changing the plan, a subject's menu) drop down from the button that opened them, never in the middle of the screen.
