"""The hosted ChatGPT route. No request leaves this machine: the OpenAI side is a stand-in."""
import asyncio
import json
import os
import unittest
from unittest.mock import patch

from fastapi import FastAPI
import httpx

import hosted

ROUTE = "/api/study/tutor/review"
DELTA = 'data: {"type":"response.output_text.delta","delta":"%s"}'
DONE = 'data: {"type":"response.completed"}'


class HostedTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, PLANNER_ACCESS_KEY="planner-key", PLANNER_LOCAL="",
                                     OPENAI_API_KEY="demo-secret", OPENAI_MODEL=""))
        self.app = FastAPI()
        self.app.include_router(hosted.router)
        self.sent = []
        self.answer = httpx.Response(200, text="\n".join([DELTA % "Why", DELTA % " so?", DONE]))
        real = httpx.Client
        transport = httpx.MockTransport(lambda request: (self.sent.append(request), self.answer)[1])
        self.enterContext(patch.object(hosted.httpx, "Client", lambda **kw: real(transport=transport, **kw)))

    def ask(self, key="planner-key", **body):
        async def go():
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app), base_url="https://demo.test",
                                         headers={"Authorization": "Bearer " + key}) as http:
                return await http.post(ROUTE, json=dict(prompt="Test", useSaved=True, **body))
        return asyncio.run(go())

    def fail(self, status, **error):
        self.answer = httpx.Response(status, json={"error": error})
        return self.ask(live=True)

    def test_only_the_owner_can_spend(self):
        self.assertEqual(401, self.ask(key="wrong").status_code)
        with patch.dict(os.environ, PLANNER_ACCESS_KEY="", PLANNER_LOCAL="1"):
            self.assertEqual(503, self.ask().status_code)
        with patch.dict(os.environ, OPENAI_API_KEY=" "):
            self.assertIn("OPENAI_API_KEY", self.ask().json()["detail"])
        self.assertEqual([], self.sent)

    def test_reply(self):
        self.assertEqual({"feedback": "Why so?", "model": "GPT-6.3 Astra"}, self.ask().json())
        self.assertEqual("Bearer demo-secret", self.sent[0].headers["authorization"])
        body = json.loads(self.sent[0].content)
        self.assertEqual(("gpt-6.3-astra", False, True), (body["model"], body["store"], body["stream"]))
        self.assertIn("UPSC study coach", body["instructions"])
        with patch.dict(os.environ, OPENAI_MODEL="gpt-6.2-sol"):
            self.assertEqual("GPT-6.2 Sol", self.ask().json()["model"])

    def test_photos_go_with_the_question(self):
        photo = "data:image/jpeg;base64,QUJD"
        self.assertEqual(200, self.ask(images=[photo] * 2).status_code)
        text, *photos = json.loads(self.sent[0].content)["input"][0]["content"]
        self.assertEqual({"type": "input_text", "text": "Test"}, text)
        self.assertEqual([{"type": "input_image", "image_url": photo, "detail": "high"}] * 2, photos)
        for bad in (["https://example.com/a.jpg"], ["data:text/html;base64,QUJD"], [photo] * 5):
            self.assertEqual(422, self.ask(images=bad).status_code)
        self.assertEqual(1, len(self.sent))

    def test_live_reply(self):
        lines = [json.loads(x) for x in self.ask(live=True).text.splitlines()]
        self.assertEqual([{"model": "GPT-6.3 Astra"}, {"text": "Why"}, {"text": " so?"}, {"done": True}], lines)
        self.answer = httpx.Response(200, text=DELTA % "Half")
        last = json.loads(self.ask(live=True).text.splitlines()[-1])
        self.assertIn("error", last)

    def test_refusals_are_plain_and_never_show_the_key(self):
        spent = self.fail(429, code="credit_balance_exhausted", type="insufficient_quota", message="demo-secret")
        self.assertEqual(429, spent.status_code)
        self.assertIn("used up", spent.text)
        self.assertIn("used up", self.fail(429, code="project_spend_limit_exceeded").text)
        self.assertIn("busy", self.fail(429, code="rate_limit_exceeded").text)
        denied = self.fail(401, message="Incorrect API key: demo-secret")
        self.assertEqual(503, denied.status_code)  # a 401 would ask for the planner's own key
        for reply in (spent, denied):
            self.assertNotIn("demo-secret", reply.text)


if __name__ == "__main__":
    unittest.main()
