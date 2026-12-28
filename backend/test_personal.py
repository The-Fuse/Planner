import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch
import httpx
import personal
import tutor

ORIGIN = "https://device.example.ts.net"
KEY = "test-only-" + "x"*32
OWNER = "owner@example.test"


class PersonalHost(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.enterContext(patch.dict(os.environ, PLANNER_ACCESS_KEY=KEY, PLANNER_PERSONAL_ORIGIN=ORIGIN,
                                     PLANNER_OWNER_LOGIN=OWNER, PLANNER_LOCAL=""))
        self.folder = Path(self.enterContext(TemporaryDirectory()))
        (self.folder / "index.html").write_text("<head></head>")
        app = personal.create_app(self.folder)
        self.http = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=ORIGIN)
        self.addAsyncCleanup(self.http.aclose)
        self.headers = {"x-study-client": "planner", "origin": ORIGIN, "tailscale-user-login": OWNER,
                        "authorization": "Bearer " + KEY}
        self.body = dict(prompt="Test", useSaved=True, creditsDisabled=False)
        self.route = "/api/study/tutor/review"

    async def test_fail_closed(self):
        for env in ({"PLANNER_ACCESS_KEY": "short"}, {"PLANNER_LOCAL": "1"},
                    {"PLANNER_PERSONAL_ORIGIN": "https://public.example.com"}, {"PLANNER_OWNER_LOGIN": ""}):
            with patch.dict(os.environ, env), self.assertRaises(RuntimeError):
                personal.create_app(self.folder)
        with patch.object(tutor,"review") as review:
            for k in self.headers:
                head = dict(self.headers)
                del head[k]
                response = await self.http.post(self.route, headers=head, json=self.body)
                self.assertIn(response.status_code, (401,403))
            for changes in [{"origin":"https://untrusted.example"}, {"tailscale-user-login":"someone-else"},
                            {"host":"other.example.ts.net"}]:
                self.assertEqual((await self.http.post(self.route,headers=self.headers|changes,json=self.body)).status_code,403)
            self.assertEqual((await self.http.post(self.route,headers=self.headers,json=self.body|{"remember":True})).status_code,403)
            review.assert_not_called()

    async def test_only_saved_approval_and_no_account_management(self):
        result = await self.http.get("/",headers=self.headers)
        self.assertIn('content="personal"',result.text)
        self.assertNotIn(KEY,result.text)
        for route in ["status","connect","disconnect"]:
            response = await self.http.post("/api/study/tutor/"+route,headers=self.headers)
            self.assertIn(response.status_code,(404,405))
        with patch.object(tutor, "read", return_value={"access_token":"test", "scopes":[tutor.DIRECT]}), patch.object(tutor,"review_with_plan") as send:
            result = await self.http.post(self.route, headers=self.headers, json=self.body)
            self.assertEqual(result.status_code,403)
            send.assert_not_called()
        with patch.object(tutor,"review",return_value={"feedback":"Okay","model":"Test"}) as review:
            self.assertEqual((await self.http.post(self.route,headers=self.headers,json=self.body)).status_code,200)
            review.assert_called_once()
