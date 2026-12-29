import copy
import os
import re
import json
import datetime
import zoneinfo
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from scheduler import generate_schedule
from storage import (
    load_progress, save_progress, init_db, get_preference, set_preference,
    load_completion_dates, set_completion_date,
    load_study_time, set_study_time,
    load_task_pages, set_task_page,
    load_revisions, set_revision,
    load_reviews, set_review,
    load_confidence, set_confidence,
)

from study import router as study_router

app = FastAPI()
app.include_router(study_router)
if os.getenv("PLANNER_LOCAL") != "1":  # on this Mac, local.py adds the ChatGPT plan connection instead
    from hosted import router as hosted_router
    app.include_router(hosted_router)

# "block_times" holds a JSON map of "YYYY-MM-DD_SlotName" → decimal start hour:
# blocks the user moved off their default window, so the phone and the iPad
# agree on when today's reading actually happens.
# ("ntfy_topic" lived here until the morning brief became a local notification
# the app schedules itself — see notify.ts / schedule.ts.)
# "day_extras" is {date, newsDone, recallCount}: the newspaper mark and the
# due-recall count, so the home-screen widget can draw those two blocks on any
# device. Both derive from data that already syncs (habit marks, reviews,
# confidence) — but the count is computed by the SM-2 engine in the app, so the
# app publishes its answer rather than the widget recomputing it.
# ("rest_days" is a preference too, but not a writable one here: it goes
# through /api/rest-day, which validates the day and re-cuts the plan.)
ALLOWED_PREF_KEYS = {"theme", "block_times", "day_extras"}

class PreferenceInput(BaseModel):
    key: str
    value: str

class ReviewInput(BaseModel):
    key: str
    state: dict

CONFIDENCE_LEVELS = {"weak", "medium", "strong"}

_ALLOWED_ORIGINS = [o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip()]
if not _ALLOWED_ORIGINS:
    _ALLOWED_ORIGINS = ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize database
init_db()


def _ist_today():
    """The user's planner date (Asia/Kolkata) — the server itself runs UTC.
    The day rolls over at 06:00 IST, not midnight: before dawn still counts
    as the previous day, matching the frontend and the widget."""
    now = datetime.datetime.now(tz=zoneinfo.ZoneInfo("Asia/Kolkata"))
    return (now - datetime.timedelta(hours=6)).date()


def _load_plan_archive():
    """Days frozen by past replans, stored as a JSON list of day dicts
    (each already carrying "archived": true). Empty until the first replan."""
    raw = get_preference("plan_archive")
    if not raw:
        return []
    try:
        days = json.loads(raw)
    except (ValueError, TypeError):
        return []
    if not isinstance(days, list):
        return []
    return [d for d in days if isinstance(d, dict) and d.get('date') and isinstance(d.get('slots'), list)]


def _build_schedule_cache():
    """The full plan: archived history (frozen by replans) + the live schedule.
    Archived days keep their original slots so history, streaks and recall
    survive a replan; any archive/live date overlap resolves in favor of live."""
    live = generate_schedule()
    archive = _load_plan_archive()
    if live:
        live_start = live[0]['date']
        archive = [d for d in archive if d['date'] < live_start]
    return archive + live


# Load persistent status
completion_status = load_progress()
completion_dates = load_completion_dates()
schedule_cache = _build_schedule_cache()




@app.get("/api/health")
def health():
    return {"status": "ok"}

@app.get("/api/plan")
def get_plan():
    result = copy.deepcopy(schedule_cache)
    for day in result:
        for slot in day['slots']:
            key = f"{day['date']}_{slot['name']}"
            slot['completed'] = completion_status.get(key, False)
            slot['completedOn'] = completion_dates.get(key)
    return result

@app.post("/api/mark")
# Optional[...] rather than `str | None` — Render's runtime is Python 3.9
def mark_complete(date: str, slot_name: str, completed: bool, completed_on: Optional[str] = None):
    key = f"{date}_{slot_name}"
    completion_status[key] = completed
    save_progress(completion_status)
    # The day it was marked done (device-local, "YYYY-MM-DD"), which is how the
    # streak tells same-day work from catch-up.
    #
    # Stamped ONCE, on first completion, and kept through an un-mark. It used to
    # be deleted on un-mark and rewritten on the next mark, so a mis-tapped
    # undo on a past day — followed by re-marking it — restamped work done on
    # time as if it had been caught up today, and silently broke a streak that
    # had actually been earned. There is no way to tell that apart afterwards,
    # so the first stamp is the one that stands. Genuine catch-up is unaffected:
    # a day never completed has no stamp, so it gets today's.
    if completed and completed_on and re.fullmatch(r"\d{4}-\d{2}-\d{2}", completed_on):
        if not completion_dates.get(key):
            completion_dates[key] = completed_on
            set_completion_date(key, completed_on)
    return {"status": "success"}

def _load_rest_days():
    """Declared rest days, sorted. Same store the scheduler reads."""
    raw = get_preference("rest_days")
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
    except (ValueError, TypeError):
        return []
    if not isinstance(parsed, list):
        return []
    return sorted({str(d) for d in parsed})


def _set_rest_day(date: Optional[str], rest: bool):
    """Declare a day off (or take it back). The scheduler reads nothing that
    day and consumes no pages, so the reading it held starts the next day and
    the rest of the plan moves on by one — the same pages, re-cut to the days
    they now fall on. No completion, page or timing record is touched, and the
    streak walks past the day like any day with nothing scheduled.

    The day must be inside the live plan: history is frozen, and there is
    nothing to move on a day the plan never reaches. Refused (409) if any block
    on or after that day is already marked done — the re-cut would put
    different pages under a mark that was earned on the old ones. That is
    exactly the "already studied today" case, so the app hides the action then.
    Idempotent: asking for what already holds changes nothing."""
    global schedule_cache
    day = date or _ist_today().isoformat()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
        raise HTTPException(status_code=400, detail="date must be YYYY-MM-DD")
    try:
        datetime.date.fromisoformat(day)
    except ValueError:
        raise HTTPException(status_code=400, detail="date must be a real calendar day")

    live = [d for d in schedule_cache if not d.get('archived')]
    if not live or day > live[-1]['date']:
        raise HTTPException(status_code=400, detail="Nothing is scheduled that day")
    if day < live[0]['date']:
        raise HTTPException(status_code=400, detail="That day is frozen history")

    rest_days = _load_rest_days()
    changed = (day in rest_days) != rest
    if changed:
        for d in live:
            if d['date'] < day:
                continue
            for slot in d['slots']:
                if completion_status.get(f"{d['date']}_{slot['name']}"):
                    raise HTTPException(
                        status_code=409,
                        detail=f"{d['date']} already has completed work — un-mark it first",
                    )
        if rest:
            rest_days = sorted(set(rest_days) | {day})
        else:
            rest_days = [d for d in rest_days if d != day]
        set_preference("rest_days", json.dumps(rest_days))
        schedule_cache = _build_schedule_cache()
        live = [d for d in schedule_cache if not d.get('archived')]

    return {"date": day, "rest": rest, "changed": changed, "end": live[-1]['date'] if live else None}


@app.post("/api/rest-day")
def take_rest_day(date: Optional[str] = None):
    """Take a day off (default: today, IST). Today's reading moves to tomorrow;
    the streak is untouched."""
    return _set_rest_day(date, True)


@app.delete("/api/rest-day")
def undo_rest_day(date: Optional[str] = None):
    """Take back a rest day (default: today, IST). The plan returns to exactly
    what it was, since nothing but the skip was ever recorded."""
    return _set_rest_day(date, False)


@app.get("/api/marks")
def get_marks(prefix: str = ""):
    """Return the subset of completion_status whose keys start with `prefix`.
    A prefix (1..64 chars) is required so this never dumps the full store."""
    if not (1 <= len(prefix) <= 64):
        raise HTTPException(status_code=400, detail="prefix must be 1..64 chars")
    return {k: v for k, v in completion_status.items() if k.startswith(prefix)}

@app.get("/api/stats")
def get_stats():
    # Build stats dynamically from whatever subjects appear in the schedule.
    # Archived days count only their COMPLETED slots: an archived incomplete
    # slot's pages were folded into the live plan by a replan, so counting it
    # too would double-book the same work. Totals therefore read as
    # "blocks completed till now + blocks still scheduled".
    stats = {}

    for day in schedule_cache:
        archived = day.get('archived', False)
        for slot in day['slots']:
            subj = slot['subject']
            if subj in ("Revision", "Buffer"):
                continue
            key = f"{day['date']}_{slot['name']}"
            done = completion_status.get(key, False)
            if archived and not done:
                continue
            if subj not in stats:
                stats[subj] = {"total": 0, "completed": 0}
            stats[subj]["total"] += 1
            if done:
                stats[subj]["completed"] += 1

    completed_subjects = [subj for subj, s in stats.items() if s["total"] > 0 and s["completed"] == s["total"]]
    return {
        "stats": stats,
        "completed_subjects": completed_subjects
    }

@app.get("/api/study-time")
def get_study_time():
    """All studied seconds, keyed "date_slot"."""
    return load_study_time()

@app.post("/api/study-time")
def post_study_time(key: str, seconds: int):
    """Record total studied seconds for a task (monotonic upsert)."""
    if seconds < 0 or seconds > 24 * 3600 * 90 or len(key) > 255:
        raise HTTPException(status_code=400, detail="Invalid study-time payload")
    set_study_time(key, seconds)
    return {"status": "success", "key": key, "seconds": seconds}

@app.get("/api/task-pages")
def get_task_pages():
    """All last-page-reached records, keyed "date_slot"."""
    return load_task_pages()

@app.post("/api/task-pages")
def post_task_page(key: str, page: int, exact: bool = False):
    """Record the last page reached for a task.

    Monotonic by default; `exact=true` overwrites so a deliberate edit can
    also correct the page downwards."""
    if page <= 0 or page >= 100000 or len(key) > 255:
        raise HTTPException(status_code=400, detail="Invalid task-pages payload")
    set_task_page(key, page, exact=exact)
    return {"status": "success", "key": key, "page": page}

@app.get("/api/revisions")
def get_revisions():
    """All revision done-flags, keyed by revision key."""
    return load_revisions()

@app.post("/api/revisions")
def post_revision(key: str, done: bool):
    """Record whether a due revision has been done."""
    if not key or len(key) > 255:
        raise HTTPException(status_code=400, detail="Invalid revisions payload")
    set_revision(key, done)
    return {"status": "success", "key": key, "done": done}

@app.get("/api/reviews")
def get_reviews():
    """All SM-2 review states, keyed by chapter slug."""
    return load_reviews()

@app.post("/api/reviews")
def post_review(review: ReviewInput):
    """Persist a chapter's full review state after a recall rating."""
    if not review.key or len(review.key) > 255:
        raise HTTPException(status_code=400, detail="Invalid review key")
    set_review(review.key, review.state)
    return {"status": "success", "key": review.key}

@app.get("/api/confidence")
def get_confidence():
    """All confidence levels, keyed by chapter slug."""
    return load_confidence()

@app.post("/api/confidence")
def post_confidence(key: str, level: str):
    """Set a chapter's confidence level (weak|medium|strong)."""
    if not key or len(key) > 255:
        raise HTTPException(status_code=400, detail="Invalid confidence key")
    if level not in CONFIDENCE_LEVELS:
        raise HTTPException(status_code=400, detail=f"level must be one of {sorted(CONFIDENCE_LEVELS)}")
    set_confidence(key, level)
    return {"status": "success", "key": key, "level": level}

@app.get("/api/preferences/{key}")
def get_pref_api(key: str):
    val = get_preference(key)
    return {"key": key, "value": val}

@app.post("/api/preferences")
def set_pref_api(pref: PreferenceInput):
    if pref.key not in ALLOWED_PREF_KEYS:
        raise HTTPException(status_code=400, detail=f"Unknown preference key: {pref.key}")
    set_preference(pref.key, pref.value)
    return {"status": "success", "key": pref.key, "value": pref.value}

_PAGE_RE = re.compile(r"pp\.(\d+)-(\d+)")


def _compute_replan_preview():
    """Simulate a fresh plan starting TOMORROW (IST), folding every unread page
    (all catch-up backlog first, then upcoming) into it. No side effects. Today
    is left alone: whatever was completed stays history, whatever wasn't moves
    to tomorrow.

    For every subject in the CURRENT plan we look at each slot's page range and
    whether that slot is completed. The resume page is the EARLIEST unread page —
    the min start page across the subject's INCOMPLETE slots — so no backlog is
    ever skipped, even if a later slot was completed out of order. A subject with
    no incomplete slots is finished, so it resumes past its furthest read page
    (and the scheduler treats it as done). A subject with nothing completed simply
    stays at its current plan start.

    Archived days are frozen history: their COMPLETED slots still anchor resume
    points, but their incomplete slots are skipped — the replan that archived
    them already folded those pages forward, so the live copies carry them.
    """
    first_page = {}       # subject -> min first page across its slots
    earliest_unread = {}  # subject -> min start page across INCOMPLETE slots
    max_completed = {}    # subject -> max end page across COMPLETED slots

    for day in schedule_cache:
        archived = day.get('archived', False)
        for slot in day['slots']:
            subj = slot['subject']
            if subj in ("Revision", "Buffer"):
                continue
            ranges = _PAGE_RE.findall(slot.get('task', ''))
            if not ranges:
                continue
            key = f"{day['date']}_{slot['name']}"
            done = completion_status.get(key, False)
            if archived and not done:
                continue
            fp = min(int(a) for a, _ in ranges)
            if subj not in first_page or fp < first_page[subj]:
                first_page[subj] = fp
            if done:
                mx = max(int(b) for _, b in ranges)
                if subj not in max_completed or mx > max_completed[subj]:
                    max_completed[subj] = mx
            else:
                if subj not in earliest_unread or fp < earliest_unread[subj]:
                    earliest_unread[subj] = fp

    # Seed from the stored map so a subject that no longer appears in the plan
    # (finished long ago) keeps its resume point instead of restarting at page 1
    resume_pages = {}
    stored = get_preference("resume_pages")
    if stored:
        try:
            parsed = json.loads(stored)
            if isinstance(parsed, dict):
                resume_pages = {str(k): int(v) for k, v in parsed.items()}
        except (ValueError, TypeError):
            resume_pages = {}
    for subj, fp in first_page.items():
        if subj in earliest_unread:
            # Resume from the earliest page not yet read, so all catch-up is kept
            resume_pages[subj] = earliest_unread[subj]
        elif subj in max_completed:
            # Every slot in the window is done — pick up past the furthest page
            resume_pages[subj] = max_completed[subj] + 1
        else:
            resume_pages[subj] = fp

    start = _ist_today() + datetime.timedelta(days=1)
    sim = generate_schedule(start_date=start, resume_pages=resume_pages)
    blocks = sum(len(day['slots']) for day in sim)
    return {
        "start": start.isoformat(),
        "end": sim[-1]['date'] if sim else start.isoformat(),
        "blocks": blocks,
        "resume_pages": resume_pages,
    }


@app.get("/api/replan/preview")
def replan_preview():
    """Preview a replan-from-tomorrow without touching anything."""
    return _compute_replan_preview()


@app.post("/api/replan")
def replan():
    """Apply a replan: freeze every day before tomorrow as archived history,
    persist the new start date + resume pages, and rebuild the cached schedule.
    Completion data is never touched. Once per day."""
    global schedule_cache
    today_iso = _ist_today().isoformat()
    if get_preference("last_replan") == today_iso:
        raise HTTPException(status_code=409, detail="Already replanned today")

    preview = _compute_replan_preview()
    start = preview["start"]

    # Freeze the past (previous archives included — schedule_cache already
    # merges them) so progress, streaks and recall keep their history. Rest
    # days are kept too — empty, but a record of a day deliberately taken off.
    archive = []
    for day in schedule_cache:
        if day['date'] >= start or (not day['slots'] and not day.get('rest')):
            continue
        frozen = copy.deepcopy(day)
        frozen['archived'] = True
        archive.append(frozen)

    set_preference("plan_archive", json.dumps(archive))
    set_preference("schedule_start", start)
    set_preference("resume_pages", json.dumps(preview["resume_pages"]))
    set_preference("last_replan", today_iso)
    schedule_cache = _build_schedule_cache()
    return {**preview, "archived_days": len(archive), "applied": True}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
