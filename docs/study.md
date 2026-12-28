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

1. Open Today → Start session. **Before you read** shows foundations, selected past-paper themes and relevant earlier corrections. You can pick a topic for the session before the clock starts. The selected focus follows you into recall and writing. A topic chosen from AI suggestions also fills the PYQ, MCQ and Ask AI fields. Edit the field for a one-off query. Open the paper link for the original question.
2. Choose Start reading when you are ready. A 90-minute day allows 45 minutes of reading, 20 of closed-book recall and 25 of writing. At 15 or 30 minutes the plan uses two thirds for reading and one third for recall. The timer never completes a stage for you. Check your actual stopping page before moving on.
3. Explain the idea from memory, then try a question or outline. Reopen your book, record one correction and rate your recall. The chapter review intervals in `frontend/src/revision.ts` start at 1, 1, 3 or 5 days depending on your rating. Each section has its own history. Undo an accidental rating from the latest entry in Journal.
4. Use Exit if work interrupts you. Wait for Synced, then resume the draft from Today or Books. The full-screen session, practice and revision views require an explicit exit. Opening the study guide pauses the session timer. Save useful AI replies before leaving.

The suggested order is Western Philosophy, Geography, Indian Philosophy, Geography. Only finishing a focus session advances the rotation. The study day changes at 6 a.m. local time. A missed day creates no extra work. Today may offer a short review for a break. You can also use Quick revision for Polity, Modern History or Economics without moving your reading bookmark.

The initial suggestion is Western Philosophy chapter 1. To continue from the older July schedule's page 87 bookmark, select chapter 2 in Books and set your pages. Suggested ranges use the indexed difficulty as a rough estimate.

Open Books → Geography index to replace the six starter topics. Paste one chapter per line, for example `1. My chapter | 1–12 | 2.5`. The last field is optional. Use increasing, non-overlapping page ranges. Existing journal entries keep their original chapter details. Custom Geography titles may have only related paper suggestions.

Use Settings → Export for a private JSON backup. Restore replaces the shared plan after confirmation. Check for existing hosted data before moving a preview backup to that site.

## Optional ChatGPT tutor on this Mac

Use the exact local address http://127.0.0.1:5173 with the launcher above. The public backend does not mount the tutor routes. See [personal device access](../DEPLOY.md#chatgpt-across-your-personal-devices) for the optional private Mac host and the manual hosted workflow. Sign-in requires an eligible account and a browser on the same computer. The [OpenAI local app flow](https://developers.openai.com/siwc/token-sharing-open-source) uses a loopback callback at http://127.0.0.1:8000/auth/callback. Keep the local launcher private.

1. Open the profile initial → ChatGPT tutor → Continue with ChatGPT. Authorize UPSC Planner with your personal Plus account. Finish in the same browser within ten minutes. A new attempt replaces the previous one.
2. Check [ChatGPT usage settings](https://chatgpt.com/settings/usage) before the first request. Keep app credit use off and set the Planner weekly share below 100% if offered. [OpenAI controls app usage limits and credits](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites). Planner cannot inspect or enforce these settings. Confirm that credits are off only after you have checked. The local backend remembers your confirmation for this connection when you send. Disconnecting or reconnecting clears the confirmation. If you change credit settings later, disconnect before making another request.
3. Open **AI study guide** from Today, a chapter in Books or the session. Select a tool and optionally enter a narrower topic. Opening the guide never generates an answer. Preview or copy the prompt to see what will be sent. It may include your chapter, focus, draft, recent questions or a previous correction. By default the tutor has the chapter index, not the book text. Check feedback against your book.
4. Choose the action for that tool to send a request. The optional sample in settings also counts towards your allowance. Planner uses the local ChatGPT connection, has no paid API fallback and never retries generation automatically. If the plan limit is reached, keep studying with the built-in prompts.
5. Use Disconnect ChatGPT in the same settings to clear local tokens. This preview supports one personal account. Credentials stay in `backend/.local/chatgpt` with owner-only file permissions. The client identity and host ID persist for reconnection. Never share or deploy this folder.

### Choosing a tool

- **Important topics** suggests three priorities with reasons and recall questions. It starts from the chapter goal or the topic you enter. Only direct matches supply paper evidence here. Choose a focus or save the result as a note.
- **PYQs** asks AI to select from a curated set of paper references. Open the linked source and paste the exact wording if desired, or try the original practice variation. Write an answer, ask for feedback if helpful, then rate it yourself.
- **Prelims MCQ** generates one original four-option question. Check the explanation against your source because generated keys can be wrong. For Philosophy optional this is only a format exercise. Misses return tomorrow, then after 3 and 7 days on successful scheduled attempts. A third scheduled success retires the question. A miss restarts the cycle and an early success leaves the due date in place.
- **Ask AI** takes a question about the chapter or a narrower topic.
- **Study coach** offers help for the current stage, from planning a reading to testing recall or finding gaps in an answer. After writing a draft, the coach defaults to Probe my recall or Find a gap. Use in recall or Use while writing pins the reply beside that draft. It stays with that stage through reloads and appears in the completed Journal entry. Remove it with the close icon. Pinning a new reply replaces the previous one for that stage.

Practice cards and attempted answers sync with the plan. Opening an answered card in Revision hides the result until you attempt it again or reveal it. Opening and closing the card leaves your prior answer and schedule intact. Use Save note to keep a reply in Journal or save feedback into your reading notes where offered. Unsaved general replies are temporary.

### Optional chapter context

Use AI study guide → Chapter context to paste a few lines from your book or your own notes, up to 6,000 characters. A label is optional. Save & use attaches the text for this chapter in the current session. The selector in each prompt lets you switch back to Chapter only. Saved excerpts sync and are included in backups. The next session defaults to chapter only. Review the prompt before sending. No file upload is needed or available.

### Progress and weekly tests

Progress groups the latest self-rating per chapter section into Needs work and On my own. It counts repeated weak ratings and links to the recall exercise. Mistakes shows outstanding missed questions, with the most frequently missed first. These are signs of where to practise, not a predicted exam score.

Week and Progress both open Weekly test. The default test draws up to three exercises from the last seven study dates, prioritises recent mistakes and weak recalls, and spreads questions across chapters. Older question cards without an attempt date become eligible after a new attempt. No model call is needed. New questions with AI sends the listed exercise prompts and checks, including any recorded corrections, only on explicit action. The test saves each answer and reveal state. Resume from either view. Rate each answer to save it in Journal. A weak question-bank result requeues the original card separately from your reading bookmark. Progress shows the last twelve test sets including any unfinished set.

### Past papers

The chapter brief reads a local index in `frontend/src/study/exam.ts`. It includes selected questions from 2024–26 and older Geography examples. Counts apply only to this sample. They cannot predict the next exam. Each entry gives the paper, year, question number, page, a brief theme and an original exercise. Related entries indicate a broader connection. Where a chapter has no direct match, the guide can suggest other themes from the same subject.

Examples include [Philosophy I, 2025, Q1](https://www.upsc.gov.in/uploads/2026/07/philosophy-paper-i-10.pdf#page=2) and [GS I, 2025, Q16](https://www.upsc.gov.in/uploads/2026/07/general-studies-paper-i-1-1.pdf#page=4). See the [UPSC archive](https://www.upsc.gov.in/exam-documents/question-papers/) for full papers. Older GS I links use [Career Launcher's 2015 copy](https://www.careerlauncher.com/upsc/pdf/mains-2015-gs-paper1.pdf#page=2) and [Shankar IAS's 2017 copy](https://www.shankariasparliament.com/uploads/downloads/UPSC_2017_G.S_Paper_I1.pdf#page=3).

## Interface

- **Today** shows one next study action. Select the subject to change chapters or the time button to shorten the day or rest. Settings holds recurring weekday and weekend defaults.
- **Week** starts today and shows seven days at a time. Each row shows the chapter, pages where known and duration. Upcoming ranges are estimates based on your place in each book and available time. Select a review count to open Revision. It includes scheduled recalls, practice cards and unfinished questions. Change a future day's budget without changing your bookmarks. Week → Timed answer gives you ten minutes to practise a question separately.
- **Books** shows drafts and next chapters. Use / or ⌘K (Ctrl+K on other keyboards) outside a dialog or text field to search the index. The sparkle button opens AI for that chapter.
- **Revision** brings back due questions and unfinished practice. **Journal** searches your sessions and saved notes together.

## Sync and compatibility

The personal web planner uses `GET /api/study` and `PUT /api/study` in the existing FastAPI service. Startup creates `study_workspace` alongside the original tables using the same connection. The single versioned record holds the rotation, budget overrides, selected topic, Geography index, drafts, journal, recall history, practice cards and saved notes. Older plans can omit the new fields. Old checkboxes cannot establish understanding and stay in the classic planner, available from Settings. The native Capacitor app and widget retain their original schedule and endpoints.

With no database configured, local.py seeds `backend/.local/progress.db` once from the tracked SQLite file and keeps new notes outside git. Hosted use requires the existing persistent DATABASE_URL or a durable DATABASE_PATH. The study endpoint refuses the legacy SQLite fallback if PostgreSQL fails. See [deployment instructions](../DEPLOY.md).

The browser reads from the server when opened, on focus and every 15 seconds while visible. Editing pauses incoming changes. Use Exit on the first device and wait for Synced before continuing on another device. Writes include a revision check and an idempotency ID. A stale edit gets a conflict notice and can be downloaded before loading the current copy. Use Combine drafts when offered to keep compatible edits. Conflicting answers require a choice. Changes never merge automatically. The browser keeps a retry copy of unsent edits and the personal access key. Unsent data is removed after acknowledgement. A fresh load requires the service. A browser-only v1 plan is automatically transferred when the database is empty. If another device has already initialized the database, the server version wins and the earlier browser copy is left untouched. Each full snapshot has an 8 MiB limit.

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

- Personal device access uses `backend/personal.py` and `backend/test_personal.py`. The optional text context, progress and weekly tests add `frontend/src/study/BookSource.tsx`, `PassageContext.ts`, `learning.ts`, `Progress.tsx` and `frontend/tests/learning.test.mjs`. The shared schema, tutor, journal, practice, schedule, styles and deployment configuration below also support these changes.

- Backend storage and sync cover `backend/main.py`, `backend/storage.py`, `backend/study.py`, `backend/test_study.py` and `backend/.env.example`.
- The local launcher and ChatGPT connection use `backend/local.py`, `backend/requirements-local.txt`, `backend/tutor.py` and `backend/test_tutor.py`.
- The book snapshot uses `backend/export_books.py` and `frontend/src/indexes.json`.
- The web entry point and configuration include `frontend/index.html`, `frontend/src/main.tsx`, `frontend/src/api.ts`, `frontend/package.json`, `frontend/package-lock.json` and `frontend/vite.config.ts`.
- In `frontend/src/study/`, the schedule and sessions use `Planner.tsx`, `Session.tsx`, `Week.tsx`, `Library.tsx`, `model.ts`, `questions.ts` and `study.css`. Sync uses `Connection.tsx` and `sync.ts`. The study guide and practice tools use `Coach.tsx`, `Lab.tsx`, `PlanConnection.tsx`, `Tutor.tsx`, `exam.ts` and `practice.ts`.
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
