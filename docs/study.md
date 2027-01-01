# UPSC Planner for the web

Based on `The-Fuse/Planner` main at `d0260e8`. Start the FastAPI backend and Vite in separate terminals. Use Python 3.11 and Node 20 or newer. The local launcher uses a private SQLite copy by default. It honors an explicit database configuration, so leave production credentials out of the local shell.

```sh
cd backend
python3.11 -m venv venv
venv/bin/python -m pip install -r requirements-local.txt
venv/bin/python -m unittest test_study test_tutor test_personal
venv/bin/python local.py
```

```sh
cd frontend
npm ci
npm test
npm run build
npm run dev -- --host 127.0.0.1
```

Visit http://127.0.0.1:5173. The Vite proxy forwards /api to 127.0.0.1:8000. Do not expose the local launcher through a public tunnel.

## Using a workday

The loop follows what toppers' published accounts and learning research agree on: start from past questions, use one book, write to time with the book closed, fix one gap, keep a very short note, and return until it sticks.

1. **Revise first.** Today opens with whatever is due. Answer from memory, then compare with your short note.
2. **Read** for one question. The next unused PYQ of the chapter is picked for you; tap the dots under the question to pick another PYQ, write your own or find more. On a phone or iPad you can also swipe the question, until you start its answer. Tap the small page numbers if you stop somewhere else.
3. **Write** with the book closed. A PYQ gets its exam time (180 minutes for 250 marks, so 7 minutes for 10 marks and 11 for 15). Other questions use the writing share of your day. Time running out never stops you.
4. **Fix.** ChatGPT checks your answer the way a coaching test series does: estimated marks, remarks on your own lines, introduction, body and conclusion, the points an examiner wants, keywords and a model answer. Tap **+** to put a missing point in **My short note**, or **Improve it** to go back and rewrite. **Missed it** and **Got it** stay in the bottom bar; neither is suggested until the check is back, then under 40% the page suggests **Missed it**. To ask a question, go back to **Read**. Missed questions return tomorrow; the rest at growing intervals from `frontend/src/revision.ts`. The marks are ChatGPT's estimate, not a real score. Mains answers in revision get the same check.
5. **Finished books** (Polity and Economics) follow as revision: recall, MCQs, a Mains answer. On Sundays the weekly test joins the list.

Use Exit if work interrupts you. Work saves on its own. If the server can’t be reached, nothing is shown: the changes stay on this device and are sent as soon as it can. Resume the draft from Today or Subjects. The full-screen session, practice and revision views require an explicit exit. Save useful AI replies before leaving.

The suggested order is Western Philosophy, Geography, Indian Philosophy, Geography. Only finishing a focus session advances the rotation. **Settings → Studying now → Philosophy, Saturday Geography** instead reads Western Philosophy to the end, then Indian Philosophy, and keeps Saturdays for Geography. A Saturday you miss is not moved to another day. The study day changes at 6 a.m. local time. A missed day creates no extra work.

The initial suggestion is Western Philosophy chapter 1. To continue from the older July schedule's page 87 bookmark, select chapter 2 in Subjects and set your pages. Suggested ranges use the indexed difficulty as a rough estimate.

Open Subjects → Geography → the three dots → Add your own book’s chapters to replace the six starter topics. Paste one chapter per line, for example `1. My chapter | 1–12 | 2.5`. The last field is optional. Use increasing, non-overlapping page ranges. Existing journal entries keep their original chapter details. Custom Geography titles may have only related paper suggestions.

Use Settings → Backup and more → Export for a private JSON backup. Restore replaces the shared plan after confirmation. Check for existing hosted data before moving a preview backup to that site.

## Optional ChatGPT tutor on this Mac

Use the exact local address http://127.0.0.1:5173 with the launcher above. The hosted backend uses an OpenAI API key instead, if it has one. See [personal device access](../DEPLOY.md#chatgpt-across-your-personal-devices) for the optional private Mac host and the manual hosted workflow. Sign-in requires an eligible account and a browser on the same computer. The [OpenAI local app flow](https://developers.openai.com/siwc/token-sharing-open-source) uses a loopback callback at http://127.0.0.1:8000/auth/callback. Keep the local launcher private.

1. Open Settings → Continue with ChatGPT. Authorize UPSC Planner with your personal Plus account. Finish in the same browser within ten minutes. A new attempt replaces the previous one.
2. Check [ChatGPT usage settings](https://chatgpt.com/settings/usage) before the first request. Keep app credit use off and set the Planner weekly share below 100% if offered. [OpenAI controls app usage limits and credits](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites). Planner cannot inspect or enforce these settings. Confirm that credits are off only after you have checked. The local backend remembers your confirmation for this connection when you send. Disconnecting or reconnecting clears the confirmation. If you change credit settings later, disconnect before making another request.
3. Ask from the bar at the bottom of a session, or tap **See the idea as a picture** or **Hint**. Each sends one request. Opening a new chapter also requests its PYQs, and **Check** sends your answer. A request may include your chapter, focus, draft, recent questions or a previous correction. By default the tutor has the chapter index, not the book text. Check feedback against your book.
4. Choose the action for that tool to send a request. Planner uses the local ChatGPT connection, has no paid API fallback and never retries generation automatically. If the plan limit is reached, keep studying with the built-in prompts.
5. Use Disconnect in Settings to clear local tokens. This preview supports one personal account. Credentials stay in `backend/.local/chatgpt` with owner-only file permissions. The client identity and host ID persist for reconnection. Never share or deploy this folder.

### Choosing a tool

- While reading: **See the idea as a picture** draws the idea behind your question as a chain, a tree or a comparison, with one everyday example. It is kept on this device; **Another example** asks again. **Save note** keeps it in the chapter's notes as it was drawn; select any part of it and tap **Save to notes** to keep just those words. While writing: **Hint**, which never gives the answer. Anything else goes in the box.
- **PYQs** come from ChatGPT for any chapter: the question, its marks and the year. It is told to leave out anything it is unsure of, but it can still misremember wording, marks or years. If it is sure of none, it sets three original Mains-style questions instead, marked **Practice question** and never given a year. The first time you open a chapter on this Mac the list is requested once and kept on this device; **+** asks for more. A 10-mark question sets a 150-word goal, a longer one 250.
- An MCQ solution covers every option. **Explain every option** asks ChatGPT once to expand a short one, then keeps it with the question.
- Missed MCQs return tomorrow, then after 3 and 7 days on successful scheduled attempts. A third scheduled success retires the question.

Practice cards sync with the plan. A missed question comes back in its subject under **Mistakes** without showing the earlier choice. The questions Today asks for first end the same way as a run through the mistakes: how many were right, and when each comes back. A question is not saved to notes, since Mistakes already keeps it; select any part of its explanation and tap **Save to notes** to keep just that. Use Save note to keep a reply in the chapter’s notes. Unsaved general replies are temporary. Typed Mains answers are not kept once you save a session: the short note, the result and the review date are. A draft in progress stays until you finish it, and answers saved before this change are still under a chapter’s **Past work**.

### Optional chapter context

Use the paperclip in the ask bar to paste a few lines from your book or your own notes, up to 6,000 characters. A name is optional. **Use this** attaches the text to every request in the session; tap its tag to stop sending it. Saved excerpts sync and are included in backups. The next session defaults to chapter only. Review the prompt before sending. No file upload is needed here.

### Weekly tests


The weekly test appears on Today on Sundays, or any day while one is unfinished. The default test draws up to three exercises from the last seven study dates, prioritises recent mistakes and weak recalls, and spreads questions across chapters. Older question cards without an attempt date become eligible after a new attempt. No model call is needed. New questions with AI sends the listed exercise prompts and checks, including any recorded corrections, only on explicit action. The test saves each answer and reveal state. Resume from either view. Rate each answer to save it. A weak question-bank result requeues the original card separately from your reading bookmark. Finished tests are under the three dots on the Subjects page.

### Past papers

PYQs shown in the app come from ChatGPT (see above). `frontend/src/study/exam.ts` keeps a small index of themes from 2024–26 papers that is only used inside prompts. Check important questions in the [UPSC archive](https://www.upsc.gov.in/exam-documents/question-papers/).

## Syllabus topics

A subject has a Syllabus tab beside Chapters (on a wide screen, a Chapters / Syllabus switch above the left list). It lists the official UPSC syllabus lines for that subject, the most asked in Mains first, with how many of each line's chapters are read. A line opens its own page: times asked, chapters read, mistakes to fix, what gets asked (sub-topics, each opening the years and marks it came in), the chapters that cover it, and Revise this topic, which opens the chapter of that line that is fading, has mistakes, or comes first.

A finished book's chapters are revised for the first time syllabus line by line, the most asked line first, so a line's chapters fall on days that follow each other. First reading stays in book order.

The counts are in `frontend/src/syllabus.json`. They were sorted once from the official papers on upsc.gov.in and then checked a second time against the papers: Civil Services (Main) 2016 to 2026 (General Studies I to IV and Philosophy Paper I), and Civil Services (Preliminary) General Studies Paper I for 2016 and 2018 to 2026 (the site lists no 2017 paper). A line shows its Mains and Prelims counts apart. Each row keeps the year, marks (0 for a Prelims question), syllabus line, a sub-topic name and a summary in our own words, never the question. Questions outside the app's subjects (society, governance, international relations, environment, science, security, schemes) are left out. The chapters under a line are set by hand in the same file, by their place in the book; Geography, whose chapters the student lists, is matched by chapter name.

A line asked in Prelims has **Real Prelims questions** on its page: every question on that line, newest first, with its four options as printed (`frontend/src/prelims.json`, 551 questions copied from the booklets and proofread once more against them; loaded only when opened). The student picks an option first; only then is ChatGPT asked for the answer and why, shown under **AI answer**. UPSC's official answer keys are no longer on its site, so no key is stored and the answer is ChatGPT's, not UPSC's. Nothing from these rounds is saved.

## Interface

The rules every screen follows are in [design.md](design.md): each book is a painted place with a path to its summit.

- **Today** shows the next task with one button, then the rest of the day as rows you tap to start. The time at the end of the week row sets the length of the day or takes it off. A longer day brings in the next chapters and revisions; no sitting with a chapter is planned for much over an hour and a half, and a page or two left at a chapter's end joins the sitting before. After a save, a sheet offers the following task.
- **Revision slot.** Finished books are revised one at a time, chapter by chapter; the next book starts when the last chapter is done. **Revise … first** on Today puts another book in front. The time follows the chapter: about a minute and a half a page to read it again, plus 30 minutes, and never more than half of what is left of the day (30 minutes at least). A chapter that needs over an hour and a quarter, and more than that half, takes two days: its pages again, then recall, MCQs and the answer the day after. There are four steps: **Read again** (its pages, book open, with your last note and the questions you missed), **Recall**, **MCQs** (five Prelims questions from ChatGPT; it is asked for real previous-year questions it is sure of and labels the rest original, and any year shown is marked "as recalled by AI, check the paper"), then a timed **Mains** answer (ten minutes, or the exam's time for a real question's marks). It uses the study page: the question on the painting, the four steps as bars you can tap, the work beside it. Recall asks what you remember from the whole chapter, not a question, then shows the points you missed, the ones you had and the chapter in short; say it out loud and leave the page blank to get only the points and summary. It is checked on content alone, MCQs come one at a time and end with your score under Prelims marking (+2, −0.66), what you chose against the right answer, each solution a tap away and **Retry missed**, and Mains picks the next PYQ for you, or a practice question when no PYQ is certain. Once all are used, the one asked longest ago comes back. For a Mains answer on paper, tap the photo button and choose up to four photos: ChatGPT copies out your words for you to correct, then **Check** marks the page itself, with its diagrams and presentation, as well as the words. The photos stay in the open page until you leave it and are never saved; if you leave before the check, only the words are marked. The button is there only where ChatGPT answers in place. Polity and Economics are on by default; turn **I’ve finished this book** on or off under the three dots on the subject's page.
- **Plan** is a calendar from today to the last planned chapter; more days load as you scroll, and a line says where the plan ends. It opens on today, and the last two weeks of finished days are one scroll up. Each day has the chapter, then the subject and the book to revise. If the book has page numbers, the day also shows its pages and a line for its part of the chapter. A small **+2** in the corner means the day has two more sittings than the card names; Today lists them all. Coming days are estimates and move with what you actually read. Every day names its chapter, its pages (“p. 8–16”) and the chapter to revise, so a day makes sense on its own. Tap a day for everything in it: each sitting in order, its pages and its time. Today’s also has **Open Today**. The gear opens Settings.
  - **Change the plan.** Tap the star and say what changed, such as “I'm travelling on Friday”. The calendar shows the new days in green; **Keep it** saves them and **Undo** drops them. ChatGPT only turns the words into day lengths, and the app checks them and moves the chapters. It needs ChatGPT, so a hosted site without an API key uses copy and paste here too.
  - **Tip.** If you got half or fewer right in a chapter's last MCQs (three or more, in the past two weeks), a tip above today offers to revise it on a day with room. This is worked out in the app, without ChatGPT. **Not now** hides it on that device until the chapter has new results.
- **Subjects** shows every subject as a poster under its exam paper, with chapters done out of the total. A book being studied or revised also shows the day it is due to end, worked out from the calendar; it moves with your study time and what you finish. A green number on a poster is how many of its chapters are due for revision. The magnifier (or `/`) finds a chapter or a line in your notes.
  - **A subject** has **Chapters**, **Notes** and **Mistakes**. On a phone they are tabs, with Chapters open first; tap one or swipe sideways. The list marks the chapter that comes next: an unfinished revision, then the one due longest, then the next to read. The three dots hold **I’ve finished this book**, the UPSC syllabus, previous papers and your own Geography chapters.
  - **Chapters** lists the book in order. Each bar on the strip is a chapter: green is fresh, amber is fading (its review date has come), grey is not done yet. Slide along the strip to jump. Each chapter also shows its days in the plan and about how long it takes; once read, its notes and mistakes. Search there looks only in that book's chapters and notes, without leaving the page. On a wide screen the list stays open on the left, with the notes and mistakes beside it.
  - **A chapter** shows its notes, with its mistakes and **Revise** or **Start** at the bottom, or **Continue** if a revision was left halfway. The three dots make it today’s chapter, or open **Past work** to read, retry or undo an entry.
  - **Notes** is every note in the subject on one page. **Recall** hides them behind their first words; tap to check, then say whether you had it all. That sets when the chapter comes back, and does not count as the day’s revision.
  - **Mistakes** asks the missed questions one after another. A question leaves after three right answers, each on a day it was due (3, then 7 days apart).
- **Pictures and code** are kept on the device after the first visit to the hosted site (`frontend/public/sw.js`), so they do not load again until they change. The page and your plan always come fresh.
- **Settings** has study time, what you are studying now and ChatGPT. Backup, name and the previous planner are under **Backup and more**.
- **ChatGPT** answers in place at http://127.0.0.1:5173; the dev site sends `localhost:5173` there because sign-in and direct calls work on no other address. The hosted site has no ChatGPT sign-in. It answers in place when its backend has `OPENAI_API_KEY` ([setup](../DEPLOY.md#chatgpt-across-your-personal-devices)), and otherwise uses **Copy and open ChatGPT**, then paste.

## Sync and compatibility

The personal web planner uses `GET /api/study` and `PUT /api/study` in the existing FastAPI service. Startup creates `study_workspace` alongside the original tables using the same connection. The single versioned record holds the rotation, budget overrides, selected topic, Geography index, drafts, journal, recall history, practice cards and saved notes. Older plans can omit the new fields. Old checkboxes cannot establish understanding and stay in the classic planner, available from Settings. The native Capacitor app and widget retain their original schedule and endpoints.

With no database configured, local.py seeds `backend/.local/progress.db` once from the tracked SQLite file and keeps new notes outside git. Hosted use requires the existing persistent DATABASE_URL or a durable DATABASE_PATH. The study endpoint refuses the legacy SQLite fallback if PostgreSQL fails. See [deployment instructions](../DEPLOY.md).

The browser reads from the server when opened, on focus and every 15 seconds while visible. Editing pauses incoming changes. Writes include a revision check and an idempotency ID. When another device has saved first, both sets of changes are combined without asking (`combine` in `sync.ts`): each item and field is kept from the device that changed it, and where both changed the same field the later save wins. Unsent edits are sent again every 15 seconds, on focus and when the connection returns; the app shows no mark for them. The browser keeps a retry copy of unsent edits and the personal access key. Unsent data is removed after acknowledgement. It also keeps a copy of the last plan it read, which opens at once and can be read, but not changed, until the service answers; the copy is removed if the access key is refused. Working on the plan after a fresh load requires the service. A browser-only v1 plan is automatically transferred when the database is empty. If another device has already initialized the database, the server version wins and the earlier browser copy is left untouched. Each full snapshot has an 8 MiB limit.

`backend/data.py` is the source of the seven indexed books. Run `python3 export_books.py` from `backend/` after editing it and include the updated `frontend/src/indexes.json` in the build. Geography pages sync with the rest of the plan. No chapter or page numbers were inferred for Geography.

## Design references

The [Graphite screens in Spending Copilot](https://www.figma.com/design/xZEipOzhxisJkWxR7LYs9i/Spending-Copilot?node-id=37-3388) inspired the warm lighting, typography and floating navigation. The time scale in the duration dialog shows how planned minutes are divided among activities. The book jackets use the existing subject illustrations. The two background layers are local Figma exports in `frontend/public/graphite.svg` and `frontend/public/dot-grid.svg`.

The [UPSC 2026 syllabus](https://upsc.gov.in/uploads/2026/05/Civil-Services-Preliminary-Examination-2026-Notice-E.pdf#page=32) and [Philosophy Paper I](https://www.upsc.gov.in/uploads/2026/07/philosophy-paper-i-10.pdf) informed the application step. The user's own chapter order governs the reading. The first Philosophy prompt also draws on [Presocratic Philosophy](https://plato.stanford.edu/entries/presocratics/index.html).

[Retrieval practice and conceptual learning](https://pubmed.ncbi.nlm.nih.gov/21252317/) informed the book-closed explanation. [The spacing review](https://pubmed.ncbi.nlm.nih.gov/16719566/) and [AERO practice guide](https://www.edresearch.edu.au/guides-resources/practice-guides/spacing-and-retrieval-practice-guide-full-publication) informed delayed recall and checking against a source. Neither the exact time split nor the review intervals are claims of an experimentally optimal UPSC plan.

### Preparing while working

- [Raj Krishna Jha, AIR 8](https://indianexpress.com/article/education/upsc-cse-results-2024-used-chatgpt-for-mains-essay-says-bihars-air-8-raj-krishna-jha-9960382/) used days off for revision and mock papers. Week offers timed practice and Revision brings back difficult ideas.
- [Pradeep Singh](https://indianexpress.com/article/jobs/how-upsc-topper-pradeep-singh-cracked-civil-service-ias-exam-preparation-tips-upsc-gov-in-6539467/) worked study into time around the office and commuting. Today offers one optional recall question for a short break.
- [Anudeep Durishetty](https://indianexpress.com/article/education/upsc-topper-2017-drive-to-serve-country-constant-hard-work-fulfilled-my-dream-upsc-2017-topper-anudeep-durishetty-reveals-his-success-mantra-upsc-gov-in-5156318/) linked chapters with past questions and timed answers. For a concrete example, see [Philosophy I, 2021, Q1(a–b)](https://www.upsc.gov.in/uploads/2026/07/philosophy-paper-i-4-1.pdf#page=2).

These interviews describe individual routines. They cannot establish which routine causes selection. This plan adapts their practices to 90 minutes. It covers the requested restart priorities, leaving full mock exams, CSAT and other papers to be planned separately.

## Pre-deployment checks

The local walkthrough used a temporary SQLite workspace with the normal ChatGPT connection. It exercised chapter priorities, linked paper selection, outline feedback, recall coaching, answer review and a Geography MCQ. A reload restored the pinned follow-up, written attempt and stage. Early MCQ success left the next-day review intact. The timers were advanced manually. This checks the interactions and data flow, not the sustained pace of a 90-minute workday.

Two separate browser origins using a staging PostgreSQL instance verified the desktop and 390px mobile layouts, a synced passage, a recall handoff, a weekly answer handoff and conflict detection. A physical phone and private Tailscale route still need verification before deployment. Keep the ChatGPT connection on the local machine. Hosted pages offer copyable prompts. Never copy the local credential folder into a deployment.

## Changed files

- Personal device access uses `backend/personal.py` and `backend/test_personal.py`. The optional text context, progress and weekly tests add `frontend/src/study/BookSource.tsx`, `PassageContext.ts`, `learning.ts`, `WeeklyTest.tsx` and `frontend/tests/learning.test.mjs`. The shared schema, tutor, journal, practice, schedule, styles and deployment configuration below also support these changes.

- Backend storage and sync cover `backend/main.py`, `backend/storage.py`, `backend/study.py`, `backend/test_study.py` and `backend/.env.example`.
- The local launcher and ChatGPT connection use `backend/local.py`, `backend/requirements-local.txt`, `backend/tutor.py` and `backend/test_tutor.py`.
- ChatGPT on the hosted site uses `backend/hosted.py` and `backend/test_hosted.py`. Both share `backend/replies.py`.
- The book snapshot uses `backend/export_books.py` and `frontend/src/indexes.json`.
- The web entry point and configuration include `frontend/index.html`, `frontend/src/main.tsx`, `frontend/src/api.ts`, `frontend/package.json`, `frontend/package-lock.json` and `frontend/vite.config.ts`.
- In `frontend/src/study/`, the schedule and sessions use `Planner.tsx`, `Session.tsx`, `Week.tsx`, `Subjects.tsx`, `Chapters.tsx`, `Notes.tsx`, `Mistakes.tsx`, `Past.tsx`, `memory.ts`, `Library.tsx`, `model.ts`, `questions.ts` and `study.css`. Sync uses `Connection.tsx` and `sync.ts`. The study guide and practice tools use `Coach.tsx`, `Lab.tsx`, `PlanConnection.tsx`, `Tutor.tsx`, `exam.ts` and `practice.ts`.
- Tests in `frontend/tests/` include `coach.test.mjs`, `practice.test.mjs`, `study.test.mjs`, `sync.test.mjs` and `tutor.test.mjs`.
- Setup and documentation include `.gitignore`, `DEPLOY.md`, `docs/study.md`, `docker-compose.yml`, `backend/.dockerignore`, `frontend/Dockerfile`, `frontend/.dockerignore` and `frontend/nginx.conf`.
- The illustrations below sit alongside `frontend/public/graphite.svg` and `frontend/public/dot-grid.svg`.

## Artwork

The built-in image generation tool created these assets. The prompts follow each filename.

### frontend/public/philosophy.jpg

Standalone art asset, landscape 3:2. Beautiful light, airy hand-drawn vintage editorial travel journal illustration of a life-size classical marble bust of the Greek philosopher Plato in three quarter profile facing to the LEFT, against an idyllic landscape of the Acropolis in Athens. The bust of Plato dominates the RIGHT foreground, his head centered at x=74%, thoughtful expression, characteristic long wavy carved beard and hair, draped robe, ivory stone with exquisite intricate blue grey ink hatching and delicate golden sunlight. His head has a little space above it, shoulders cut off at bottom of image. In the middle distance on the LEFT of him, a small detailed recognizable ancient Greek Parthenon temple on a rocky hill, cypress trees, distant hazy blue hills. A few small flying birds in pale powder blue sky with wispy white cloud washes. Loose olive tree branches framing the far right border. Watercolor and fine pen lines on ivory paper, refined art with muted warm ochre stone, silvery sage green trees, blue washes, exquisite and inviting. The leftmost 20% fades to blank light cream paper for seamless blending, like a vignette of watercolor. Full bleed on right and bottom. No lettering, no frames, no UI.

### frontend/public/geography.jpg

Landscape 3:2 standalone fine art for educational banner. Beautiful airy watercolor landscape and fine ink travel journal linework on pale ivory paper of an idyllic Himalayan mountain valley in India. A grand snow capped mountain range with towering peaks in the middle right glows with golden sunlight, green terraced fields and pine trees descend towards a winding turquoise river deep below, a few tiny white houses. Frame the right edge with a majestic pine. Tiny birds in the powder-blue sky. Layered atmospheric perspective, muted blues greens and warm highlights, refined, enchanting and exquisitely detailed in pen and wash. Leftmost 25% fades away to completely blank ivory paper. Full bleed on right and bottom. No text, no people, no border, no UI.

### frontend/public/parliament.jpg

Create a standalone beautiful editorial travel sketch for the right side of a study app banner. Landscape format 3:2. A finely detailed on-location ink and watercolor architectural illustration of the iconic OLD round Indian Parliament House (Sansad Bhavan) in New Delhi, India, showing its long curving front facade, rows of many ivory pillars, red sandstone base, central steps and portico, small tricolour Indian national flag waving above the roof. Eye level three-quarter perspective, the building is LARGE and extends off the right edge, receding into the distance to the left. Its main portico is right of center. Loose lush sage and olive green trees and layered foreground shrubbery along bottom and right edge. A few tiny flying birds in light airy powder-blue sky with soft wispy white cloud washes. Late morning golden light. Elegant confident dark blue fine ink outlines, hatching and delicate watercolor pigment bleeds, sophisticated charming hand-painted journal style, beautiful realistic proportions, detailed but clean, muted colors including warm terracotta. The leftmost 20 percent of the picture fades out to pure white blank paper in irregular brushstrokes, for blending into the banner. Bottom and right full bleed. No people, no text, no type, no watermark, no UI or border.

### Live replies

`POST /api/study/tutor/review` with `"live": true` streams one JSON object a line: `{"model"}`, then `{"text"}` pieces, then `{"done": true}` or `{"error"}`. A refusal before the first piece is still a normal HTTP error. Without `live` it answers once, as before. The model list is remembered for an hour, and forgotten when ChatGPT refuses a request. The page sends one question at a time and queues the next.

### One time for the whole day

The day's length (up to 10 hours) covers everything, not only new reading. `planDay` in `model.ts` divides it: questions that are back take 3 minutes each and at most half the day, a weekly test takes 20 minutes, revision of a finished book takes 30, and new study gets the rest. If less than 45 minutes would be left for revision and reading together, revision waits for another day unless it has begun. Questions beyond the limit stay in Review. The Plan page uses the same rule. Changing today's length moves the stopping page of a chapter still being read, never the place reached. The backend and the web app must be deployed together, because older versions refuse days over 180 minutes.
