"""One private, revisioned workspace alongside the original planner tables."""
import json
import os
import secrets
from contextlib import closing
from datetime import date
from typing import Dict, List, Optional, Tuple

# pydantic 1.10.7 on Python 3.9 only recognises typing_extensions' Literal.
from typing_extensions import Literal
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, conint, conlist, constr
import storage


def authorize(request: Request):
    key = os.getenv("PLANNER_ACCESS_KEY", "")
    if key:
        supplied = request.headers.get("Authorization", "")
        if not secrets.compare_digest(supplied.encode(), ("Bearer " + key).encode()):
            raise HTTPException(401, "Enter your planner access key")
        return
    # Explicit local development only. Never infer private access from a proxy IP.
    local = {"127.0.0.1", "localhost", "::1"}
    origin = request.headers.get("origin")
    if (os.getenv("PLANNER_LOCAL") == "1" and request.client
            and request.client.host in local and request.url.hostname in local
            and (not origin or urlparse(origin).hostname in local)
            and request.headers.get("X-Study-Client") == "planner"):
        return
    raise HTTPException(503, "Configure PLANNER_ACCESS_KEY on the backend")


router = APIRouter(prefix="/api/study", dependencies=[Depends(authorize)])
Subject = Literal["Western Philosophy", "Indian Philosophy", "Geography", "History",
                  "Polity", "Economy", "Ethics", "Art & Culture"]
Page = conint(ge=0, le=100000)
Minutes = conint(ge=0, le=600)
Text = constr(max_length=25000)


class Chapter(BaseModel):
    chapter: constr(min_length=1, max_length=250)
    start: Page
    end: Page
    hardness: float = Field(ge=1, le=5)


class Topic(Chapter):
    subject: Subject
    id: constr(min_length=1, max_length=320)
    starter: bool


class Draft(BaseModel):
    topic: Topic
    first: Page = Field(alias="from")
    through: Page
    step: int = Field(ge=0, le=2)
    cue: Optional[constr(max_length=500)] = None
    aiFocus: Optional[constr(max_length=180)] = None
    recallProbe: Optional[Text] = None
    writingProbe: Optional[Text] = None
    note: Text
    recall: Text
    answer: Text
    correction: Text
    seconds: Tuple[Page, Page, Page]


class Entry(Draft):
    date: date
    rating: Literal["again", "hard", "good", "easy"]
    quick: bool
    question: Text
    turnBefore: Optional[Page] = None
    practice: Optional[bool] = None
    weekly: Optional[bool] = None
    bankId: Optional[constr(min_length=1, max_length=100)] = None
    fromNotes: Optional[bool] = None


class ReviewDraft(BaseModel):
    key: constr(max_length=380)
    topic: Topic
    first: Page = Field(alias="from")
    practice: bool
    question: Text
    recall: Text
    correction: Text
    custom: constr(max_length=1000)
    started: int = Field(ge=0)
    reveal: bool


class StudyNote(BaseModel):
    topic: Topic
    date: date
    title: constr(min_length=1, max_length=300)
    text: Text
    idea: Optional[Text] = None  # the drawn idea behind the text, as the page's own JSON


class PracticeCard(BaseModel):
    id: constr(min_length=1, max_length=100)
    topic: Topic
    kind: Literal["mcq", "paper"]
    focus: constr(max_length=300)
    question: constr(min_length=1, max_length=1500)
    options: conlist(constr(min_length=1, max_length=500), max_items=4)
    correct: conint(ge=0, le=3)
    why: constr(max_length=2000)
    source: constr(max_length=100)
    response: Text
    previous: Optional[Text] = None
    original: Optional[constr(max_length=1500)] = None
    chosen: conint(ge=-1, le=3)
    misses: Page
    streak: Page
    due: Optional[date] = None
    attemptedOn: Optional[date] = None
    missedOn: Optional[date] = None


class Passage(BaseModel):
    id: constr(min_length=1, max_length=100)
    topic: Topic
    title: constr(strip_whitespace=True, min_length=1, max_length=160)
    text: constr(strip_whitespace=True, min_length=1, max_length=6000)


class AssessmentItem(BaseModel):
    topic: Topic
    first: Page = Field(alias="from")
    question: constr(min_length=1, max_length=25000)
    check: Text
    answer: Text
    correction: Text
    revealed: bool
    bankId: Optional[constr(min_length=1, max_length=100)] = None
    rating: Optional[Literal["again", "hard", "good", "easy"]] = None


class Assessment(BaseModel):
    started: date
    items: conlist(AssessmentItem, min_items=1, max_items=3)


class Workspace(BaseModel):
    version: Literal[1]
    name: constr(strip_whitespace=True, min_length=1, max_length=40)
    weekday: Minutes
    weekend: Minutes
    days: Dict[constr(regex=r"^\d{4}-\d\d-\d\d$"), Minutes]
    geo: conlist(Chapter, max_items=500)
    geoTitle: constr(max_length=120)
    selected: Optional[Topic] = Field(...)
    drafts: List[Draft]
    journal: List[Entry]
    reviewDrafts: List[ReviewDraft] = Field(default_factory=list)
    cards: List[PracticeCard] = Field(default_factory=list)
    notes: List[StudyNote] = Field(default_factory=list)
    passages: List[Passage] = Field(default_factory=list)
    assessments: conlist(Assessment, max_items=12) = Field(default_factory=list)
    rotation: conlist(Subject, min_items=1, max_items=12)
    turn: Page
    # Finished subjects that get a daily revision slot. Older plans omit it.
    revise: conlist(Subject, max_items=8) = Field(default_factory=lambda: ["Polity", "Economy"])
    # A chapter kept for revision on one day. Older plans omit it.
    planned: Dict[constr(regex=r"^\d{4}-\d\d-\d\d$"), Topic] = Field(default_factory=dict)
    # Weekdays that belong to one subject, Sunday being 0. Older plans omit it.
    week: Dict[constr(regex=r"^[0-6]$"), Subject] = Field(default_factory=dict)
    # When each finished chapter was last read again. Older plans omit it.
    reread: Dict[constr(max_length=400), date] = Field(default_factory=dict)


class Save(BaseModel):
    revision: int = Field(ge=0)
    mutation: constr(min_length=8, max_length=80)
    state: Workspace


def exchange(save=None, since=None):
    """Compare and swap in SQL, so a second worker cannot clobber a newer edit."""
    conn, engine = storage.get_db_connection()
    with closing(conn):
        if storage.DATABASE_URL and engine != "postgres":
            raise HTTPException(503, "Primary database unavailable")
        marker = "%s" if engine == "postgres" else "?"
        cur = conn.cursor()
        if save is not None:
            data = save.state.dict(by_alias=True, exclude_none=True)
            data.setdefault("selected", None)
            body = json.dumps(data, ensure_ascii=False, default=str, allow_nan=False)
            if len(body.encode()) > 8 * 1024 * 1024:
                raise HTTPException(413, "Study data exceeds 8 MiB")
            if save.revision == 0:
                cur.execute(f"""INSERT INTO study_workspace (id, revision, mutation, payload)
                                VALUES (1, 1, {marker}, {marker}) ON CONFLICT(id) DO NOTHING""",
                            (save.mutation, body))
            else:
                cur.execute(f"""UPDATE study_workspace SET revision=revision+1,
                                mutation={marker},payload={marker}
                                WHERE id=1 AND revision={marker}""",
                            (save.mutation, body, save.revision))
            if cur.rowcount == 1:
                conn.commit()
                return {"revision": save.revision + 1}
        cur.execute("SELECT revision, mutation FROM study_workspace WHERE id=1")
        row = cur.fetchone()
        revision, mutation = row or (0, None)
        if save is not None:
            if save.mutation == mutation and save.revision + 1 == revision:
                return {"revision": revision}
            raise HTTPException(409, "A newer version exists")
        if since == revision:
            return {"revision": revision}
        if not row:
            return {"revision": 0, "state": None}
        cur.execute("SELECT revision, payload FROM study_workspace WHERE id=1")
        revision, payload = cur.fetchone()
        return {"revision": revision, "state": json.loads(payload)}


@router.get("")
def read_study(response: Response, since: Optional[int] = None):
    response.headers["Cache-Control"] = "private, no-store"
    # "tutor" tells the page this server can ask ChatGPT itself, with its own API key (hosted.py).
    return dict(exchange(since=since), tutor=bool(os.getenv("OPENAI_API_KEY", "").strip()))


@router.put("")
def write_study(save: Save):
    return exchange(save)

