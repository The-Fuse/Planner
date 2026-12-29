"""Run with python -m unittest test_study. Optional PG test uses a disposable schema."""
import os
import asyncio
import json
from fastapi import FastAPI
import secrets
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from starlette.requests import Request
from pydantic import ValidationError
import storage
import study


def request(token=""):
    return Request({"type": "http", "method": "GET", "path": "/", "scheme": "http",
                    "headers": [(b"authorization", ("Bearer " + token).encode())]})


class AuthTests(unittest.TestCase):
    def test_private_by_default(self):
        with patch.dict(os.environ, {"PLANNER_ACCESS_KEY": "", "PLANNER_LOCAL": ""}):
            with self.assertRaises(HTTPException):
                study.authorize(request())
        with patch.dict(os.environ, {"PLANNER_ACCESS_KEY": "unit-test-key"}):
            with self.assertRaises(HTTPException) as exc:
                study.authorize(request("wrong"))
            self.assertEqual(exc.exception.status_code, 401)
            study.authorize(request("unit-test-key"))

    def test_reject_incomplete_save(self):
        with self.assertRaises(ValidationError):
            study.Save(revision=0, mutation="first-test", state={"name": "Someone"})

    def test_fallback_cannot_acknowledge_a_save(self):
        with patch.object(storage, "DATABASE_URL", "configured"), patch.object(
                storage, "get_db_connection", return_value=(storage.sqlite3.connect(":memory:"), "sqlite")):
            with self.assertRaises(HTTPException) as exc:
                study.exchange()
            self.assertEqual(exc.exception.status_code, 503)


class SyncTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        url = os.getenv("TEST_POSTGRES_URL")
        if url:
            import psycopg2
            from psycopg2.extensions import make_dsn
            name = "study_test_" + secrets.token_hex(8)
            conn = psycopg2.connect(url)
            conn.autocommit = True
            self.addCleanup(conn.close)
            conn.cursor().execute("CREATE SCHEMA " + name)
            self.addCleanup(conn.cursor().execute, "DROP SCHEMA " + name + " CASCADE")
            url = make_dsn(url, options="-csearch_path=" + name)
        patches = patch.multiple(storage, DATABASE_URL=url, DB_PATH=str(Path(temp.name) / "progress.db"))
        patches.start()
        self.addCleanup(patches.stop)
        storage.init_db()
        storage.set_task_page("existing", 87)
        storage.init_db()

    def save(self, rev, change):
        state = dict(version=1, name=change, days={"2026-12-27": 30}, weekday=90, weekend=60,
                     rotation=["Western Philosophy", "Geography"], turn=0, selected=None,
                     journal=[], drafts=[], geoTitle="My book", geo=[])
        return study.Save(revision=rev, mutation=change, state=state)

    def test_reload_replay_and_legacy_data(self):
        self.assertEqual(study.exchange(), {"revision": 0, "state": None})
        first = self.save(0, "device-1")
        self.assertEqual(study.exchange(first), {"revision": 1})
        self.assertEqual(study.exchange(first), {"revision": 1})
        self.assertEqual(study.exchange(since=1), {"revision": 1})
        self.assertEqual(study.exchange()["state"]["selected"], None)
        self.assertEqual(study.exchange(self.save(1, "device-2")), {"revision": 2})
        self.assertEqual(study.exchange()["state"]["name"], "device-2")
        self.assertEqual(storage.load_task_pages()["existing"], 87)

    def test_private_api_roundtrip(self):
        app = FastAPI()
        app.include_router(study.router)
        async def call(method, payload=None, token="private-test"):
            messages = []
            async def receive():
                return {"type": "http.request", "body": json.dumps(payload).encode()}

            async def send(message):
                messages.append(message)
            await app({"type": "http", "http_version": "1.1", "path": "/api/study",
                       "method": method, "scheme": "http", "query_string": b"",
                       "headers": [(b"content-type", b"application/json"),
                                   (b"authorization", ("Bearer " + token).encode())]}, receive, send)
            return messages[0]["status"], json.loads(messages[-1]["body"])

        state = self.save(0, "device-A").dict()
        topic = {"id":"topic-1", "subject":"Indian Philosophy", "chapter":"Nyāya",
                 "start":149, "end":210, "hardness":5, "starter":False}
        draft = {"topic":topic, "from":149, "through":151, "step":1, "recall":"smoke",
                 "cue":"Why?", "answer":"", "note":"a note", "correction":"", "seconds":[10,22,0]}
        draft.update(aiFocus="Inference", recallProbe="What is the premise?", writingProbe="Test the example.")
        session = dict(draft, question="Why?", date="2026-12-25", rating="good", quick=False)
        recalled = dict(session, quick=True, fromNotes=True)
        exercise = {"key":"practice/topic-1#149", "topic":topic, "from":149,
                    "practice":True, "question":"Explain inference", "recall":"example",
                    "correction":"", "custom":"", "started":1798105100000, "reveal":False}
        card=dict(id="sample", topic=topic, kind="mcq", focus="Inference",question="Which?",
                  options=["A","B","C","D"],correct=2,why="Example",source="",response="",
                  chosen=1,misses=1,streak=0,due="2026-12-26")
        note=dict(topic=topic,date="2026-12-25",title="Nyaya",text="Example",idea='{"idea":"Example"}')
        card.update(attemptedOn="2026-12-25", missedOn="2026-12-25")
        passage=dict(topic=topic, title="Inference", text="A premise", id="extract")
        item={"topic":topic, "from":149, "question":"Which?", "check":"Look again",
              "answer":"In progress", "correction":"", "revealed":False, "bankId":"sample"}
        assessment=dict(started="2026-12-25",items=[item])
        state["state"].update(selected=topic, drafts=[draft], journal=[session, recalled], reviewDrafts=[exercise],
                              passages=[passage], assessments=[assessment],
                              cards=[card], notes=[note], planned={"2026-12-31": topic},
                              week={"6": "Geography"}, reread={topic["id"]: "2026-12-29"})
        with patch.dict(os.environ, {"PLANNER_ACCESS_KEY":"private-test"}):
            self.assertEqual(asyncio.run(call("GET", token="wrong"))[0], 401)
            self.assertEqual(asyncio.run(call("PUT", state)), (200, {"revision":1}))
            status, data = asyncio.run(call("GET"))
            self.assertEqual(status, 200)
            self.assertEqual(data["state"], state["state"])
            state["mutation"] = "device-B"
            self.assertEqual(asyncio.run(call("PUT", state))[0], 409)
            self.assertEqual(asyncio.run(call("PUT", {}))[0], 422)

    def test_concurrent_writes(self):
        def write(change):
            try:
                return study.exchange(self.save(rev, change))["revision"]
            except HTTPException as error:
                return error.status_code

        for rev in (0, 1):
            with ThreadPoolExecutor(2) as pool:
                answers = list(pool.map(write, ["computer-" + str(rev), "phone-id-" + str(rev)]))
            self.assertEqual(sorted(answers), [rev + 1, 409])
            self.assertEqual(study.exchange()["revision"], rev + 1)

