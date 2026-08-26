import datetime
import os
import re
import urllib.request
import urllib.error
import zoneinfo

_IST = zoneinfo.ZoneInfo("Asia/Kolkata")

# Opened when the notification is tapped. Defaults to the app's custom URL
# scheme so it launches the installed iOS app; set APP_URL to an https URL
# instead if you'd rather it open the web version.
APP_URL = os.environ.get("APP_URL", "upscplanner://open")

# Custom notification icon, off by default. This CANNOT make the daily
# notification wear the app's icon on iOS: the notification is delivered by the
# ntfy app, and iOS always shows the receiving app's own icon — no header
# changes that. ntfy's Icon header is an Android nicety, and setting it costs us
# the emoji Tags below, so it stays unset unless NTFY_ICON_URL says otherwise.
# The app's own notifications (block reminders) already show the app icon
# because the app itself delivers them.
ICON_URL = os.environ.get("NTFY_ICON_URL") or None


def _today_ist() -> datetime.date:
    # The planner day rolls over at 06:00 IST, matching the app — the 6 AM
    # notification is the first moment of the new day.
    return (datetime.datetime.now(tz=_IST) - datetime.timedelta(hours=6)).date()



def _fmt_date(date_str: str) -> str:
    """'2026-03-08' → '08 Mar'"""
    try:
        d = datetime.date.fromisoformat(date_str)
        return d.strftime("%-d %b")
    except ValueError:
        return date_str


def _parse_chapters(task_text: str):
    """
    Parse '34. High Court (pp.360-362), 35. Subordinate Courts (pp.363-364)'
    Returns list of (num, title, pages) tuples.
    """
    item_regex = re.compile(r'(\d+)\.\s*(.*?)\s*\((pp\.[^)]+)\)(?:,\s*)?')
    return item_regex.findall(task_text)


def _build_chapters_block(matches) -> str:
    """
    Single-line format per chapter, no blank lines between entries:
      Ch.3  Inflation and Business Cycle — pp.20–28
    """
    if not matches:
        return ""
    lines = []
    for num, title, pages in matches:
        pretty_pages = pages.replace("-", "–")
        lines.append(f"Ch.{num}  {title.strip()} — {pretty_pages}")
    return "\n".join(lines)


def get_today_backlog_notification(schedule_cache, completion_status):
    """
    Build a notification message from the top pending backlog item.
    Priority order: Economy > Polity > History (matches frontend display order).
    Returns (subject, title, message) or None if no backlog exists.
    """
    today_str = _today_ist().isoformat()

    # Collect all past incomplete slots grouped by subject. Subjects are taken
    # from the plan itself — hardcoding them silently dropped every slot when
    # the syllabus changed, so nothing was ever sent.
    backlog_by_subject = {}

    for day in schedule_cache:
        if day["date"] >= today_str:
            continue
        # An archived day is frozen history: a replan already folded its unread
        # pages into the live plan, so counting its incomplete slots counts the
        # same reading twice. Every other consumer (stats, the app's backlog,
        # the widget, the replan scan) skips these; this one didn't, which is
        # why the notification claimed 33 pending against a cleared backlog.
        if day.get("archived"):
            continue
        for slot in day["slots"]:
            subj = slot.get("subject")
            if not subj or subj in ("Revision", "Buffer"):
                continue
            key = f"{day['date']}_{slot['name']}"
            if not completion_status.get(key, False) and slot.get("task") != "Revision":
                backlog_by_subject.setdefault(subj, []).append({"slot": slot, "date": day["date"]})

    # Also include today's pending slots as reminders
    today_slots = []
    for day in schedule_cache:
        if day["date"] == today_str and not day.get("archived"):
            for slot in day["slots"]:
                subj = slot.get("subject")
                if not subj or subj in ("Revision", "Buffer"):
                    continue
                key = f"{day['date']}_{slot['name']}"
                if not completion_status.get(key, False) and slot.get("task") != "Revision":
                    today_slots.append({"slot": slot, "date": day["date"], "subject": subj})
            break

    # Oldest backlog first; for today's tasks, plan order (Morning before Evening)
    priority_order = sorted(
        backlog_by_subject,
        key=lambda s: backlog_by_subject[s][0]["date"],
    )
    is_backlog = True

    chosen_subject = None
    chosen_items = []

    for subj in priority_order:
        if backlog_by_subject[subj]:
            chosen_subject = subj
            chosen_items = backlog_by_subject[subj]
            break

    # If no backlog, fall back to today's tasks (first one in plan order)
    if not chosen_subject:
        is_backlog = False
        if today_slots:
            chosen_subject = today_slots[0]["subject"]
            chosen_items = [t for t in today_slots if t["subject"] == chosen_subject]
        if not chosen_subject:
            return None

    top_item = chosen_items[0]
    task_text = top_item["slot"]["task"]
    item_date = top_item["date"]
    slot_name = top_item["slot"].get("name", "")

    matches = _parse_chapters(task_text)
    chapters_block = _build_chapters_block(matches)

    formatted_date = _fmt_date(item_date)

    # ── Title ───────────────────────────────────────────────────
    # Keep it short — ntfy shows this on the lock screen (~50 chars max)
    # The subject emoji comes from Tags, so no emoji in the title itself
    if is_backlog:
        overdue = len(chosen_items)
        title = f"{chosen_subject} - Backlog ({overdue} pending)"
    else:
        title = f"{chosen_subject} - Today's Session"

    # ── Body ───────────────────────────────────────────────────
    lines = []

    if chapters_block:
        lines.append(chapters_block)
    else:
        lines.append(task_text)

    if is_backlog:
        lines.append("")
        lines.append(f"📅 from {formatted_date}")
    elif slot_name:
        lines.append("")
        lines.append(f"🕘 {slot_name}")

    message = "\n".join(lines)

    return chosen_subject, title, message


def send_ntfy_notification(topic: str, title: str, message: str, tags: list = None, priority: str = "default", click_url: str = None, icon_url: str = None):
    """
    Send a notification via ntfy.sh.
    Returns (ok, detail) — detail carries ntfy's own words on failure, because a
    bare "Failed to reach ntfy.sh" left no way to tell a rate limit from a
    timeout from a rejected header without Render's logs.
    """
    if not topic or not topic.strip():
        return False, "No topic configured"

    url = f"https://ntfy.sh/{topic.strip()}"
    headers = {
        "Title": title,
        "Priority": priority,
        "Content-Type": "text/plain; charset=utf-8",
    }
    # Icon takes precedence — skip Tags when a custom icon is set so ntfy
    # displays the favicon instead of the generic emoji tag icon
    if icon_url:
        headers["Icon"] = icon_url
    elif tags:
        headers["Tags"] = ",".join(tags)
    if click_url:
        headers["Click"] = click_url

    data = message.encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")

    try:
        # 10s was tight for a cold Render container's first outbound TLS
        with urllib.request.urlopen(req, timeout=25) as resp:
            if resp.status in (200, 201):
                return True, "sent"
            return False, f"ntfy returned HTTP {resp.status}"
    except urllib.error.HTTPError as e:
        try:
            body = e.read().decode("utf-8", "replace")[:300]
        except Exception:
            body = ""
        detail = f"ntfy HTTP {e.code} {e.reason}: {body}".strip()
        print(detail)
        return False, detail
    except urllib.error.URLError as e:
        detail = f"ntfy network error: {e.reason}"
        print(detail)
        return False, detail
    except Exception as e:  # malformed header, bad topic, anything else
        detail = f"ntfy request failed: {type(e).__name__}: {e}"
        print(detail)
        return False, detail


def send_daily_notification(schedule_cache, completion_status, topic: str) -> dict:
    """
    Compose and send the daily backlog notification.
    Returns a status dict.
    """
    result = get_today_backlog_notification(schedule_cache, completion_status)
    if result is None:
        return {"status": "no_backlog", "message": "Nothing pending in backlog"}

    subject, title, message = result

    subject_tags = {
        "Economy": ["chart_with_upwards_trend"],
        "Polity": ["classical_building"],
        "History": ["scroll"],
    }
    tags = subject_tags.get(subject, ["books"])

    success, detail = send_ntfy_notification(topic, title, message, tags=tags, priority="high", click_url=APP_URL, icon_url=ICON_URL)
    if success:
        return {"status": "sent", "subject": subject, "title": title}
    return {"status": "failed", "message": detail}
