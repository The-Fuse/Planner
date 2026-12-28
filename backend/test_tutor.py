import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import time
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import FastAPI
import asyncio
import httpx
import jwt

import tutor

BASE = "/api/study/tutor/"
HEADERS = {"Origin": tutor.APP, "X-Study-Client": "planner"}
SAMPLE = {"prompt": "Test my understanding of plate boundaries.", "creditsDisabled": True}


class LocalClient:
    def __init__(self, app):
        self.http = httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                      base_url="http://127.0.0.1:8000", headers=HEADERS)

    def post(self,*args,**kwargs):
        return asyncio.run(self.http.post(*args,**kwargs))

    def get(self,*args,**kwargs):
        return asyncio.run(self.http.get(*args,**kwargs))

    def close(self):
        asyncio.run(self.http.aclose())


class TutorTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.enterContext(patch.object(tutor, "PATH", Path(tmp.name) / "account.json"))
        self.enterContext(patch.dict(os.environ, PLANNER_LOCAL="1", PLANNER_ACCESS_KEY="", OPENAI_API_KEY="never"))
        tutor.MODEL.clear()
        app = FastAPI()
        app.include_router(tutor.router)
        self.client = LocalClient(app)
        self.addCleanup(self.client.close)
        self.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        key = jwt.algorithms.RSAAlgorithm.to_jwk(self.key.public_key(), as_dict=True)
        self.get = self.enterContext(patch.object(tutor.httpx, 'get', return_value=self.result({"keys":[dict(key,kid="test")]})))
        self.post = self.enterContext(patch.object(tutor.httpx, 'post'))
        self.post.return_value = self.result({})

    def result(self, data):
        return httpx.Response(200, json=data, request=httpx.Request("POST", tutor.AUTH))

    def start(self):
        url = self.client.post(BASE+"connect").json()["url"]
        self.params = {k:v[0] for k,v in parse_qs(urlparse(url).query).items()}
        self.args = {"code":"test-code","state":self.params["state"],"client_id":"oaiapp_test"}
        self.claims = dict(sub="demo", aud="oaiapp_test", iss=tutor.ISSUER, exp=int(time.time())+300,
                           nonce=self.params["nonce"], email="demo@example.org")

    def finish(self, scope=tutor.DIRECT):
        token = jwt.encode(self.claims, self.key, algorithm="RS256", headers={"kid":"test"})
        self.post.return_value = self.result(dict(token_type="Bearer", id_token=token, scope=scope,
                                                access_token="demo-access",refresh_token="demo-refresh",
                                                expires_in=3600))
        return self.client.get("/auth/callback",params=self.args,follow_redirects=False).headers["location"]

    def test_oauth_and_logout(self):
        self.start()
        host = self.params["ext_agent_host_id"]
        self.assertEqual(tutor.DYNAMIC,self.params["client_id"])
        self.assertTrue(self.finish().endswith("=connected"))
        self.assertEqual(0o600, tutor.PATH.stat().st_mode & 0o777)
        self.assertTrue(self.finish().endswith("=expired"))
        status = self.client.post(BASE+"status").json()
        self.assertTrue(status["connected"])
        self.assertNotIn("demo-access", str(status))
        self.assertTrue(self.client.post(BASE+"disconnect").json()["revoked"])
        self.assertNotIn("refresh_token",tutor.read())
        self.start()
        self.assertEqual(host,self.params["ext_agent_host_id"])
        self.assertEqual("oaiapp_test",self.params["client_id"])
        self.args["client_id"]="different"
        self.assertTrue(self.finish().endswith("=failed"))

    def test_state_cookie_and_consent(self):
        self.start()
        original = dict(self.args)
        self.args["state"]="wrong"
        self.assertTrue(self.finish().endswith("=expired"))
        self.args=original
        self.client.http.cookies.clear()
        self.assertTrue(self.finish().endswith("=expired"))
        self.start()
        self.args["error"]="access_denied"
        self.assertTrue(self.finish().endswith("=cancelled"))
        self.post.assert_not_called()

    def test_identity_checks(self):
        for name,value in (("nonce","other"),("aud","other"),("iss","other"),("exp",1)):
            self.start()
            self.claims[name]=value
            self.assertTrue(self.finish().endswith("=failed"))
            self.assertFalse(tutor.enabled(tutor.read()))

    def test_no_billing_fallback(self):
        self.start()
        self.assertTrue(self.finish("openid").endswith("=denied"))
        with patch.object(tutor.httpx,"Client") as transport:
            self.assertEqual(401,self.client.post(BASE+"review",json=SAMPLE).status_code)
            self.start()
            self.finish()
            self.assertEqual(403,self.client.post(BASE+"review",json=dict(SAMPLE,creditsDisabled=False)).status_code)
            self.assertEqual(422,self.client.post(BASE+"review",json={"prompt":"test"}).status_code)
            self.assertEqual(403,self.client.post(BASE+"review",json=SAMPLE,headers={"Origin":"https://example.com"}).status_code)
            transport.assert_not_called()

    def test_credit_confirmation_is_per_connection(self):
        self.start()
        self.finish()
        saved=dict(SAMPLE,creditsDisabled=False,useSaved=True)
        with patch.object(tutor,"review_with_plan",return_value={"feedback":"ok"}) as generate:
            self.assertEqual(403,self.client.post(BASE+"review",json=saved).status_code)
            generate.assert_not_called()
            self.assertEqual(200,self.client.post(BASE+"review",json=dict(SAMPLE,remember=True)).status_code)
            self.assertEqual(200,self.client.post(BASE+"review",json=saved).status_code)
            self.assertEqual(2,generate.call_count)
            self.start()
            self.finish()
            self.assertEqual(403,self.client.post(BASE+"review",json=saved).status_code)
            self.assertEqual(2,generate.call_count)

    def test_stream_and_renewal(self):
        self.start()
        self.finish()
        tutor.save(dict(tutor.read(),expires=0))
        self.post.return_value=self.result(dict(access_token="renewed",refresh_token="rotated",token_type="Bearer",expires_in=3600))
        with patch.object(tutor.httpx,"Client") as transport:
            api=transport.return_value.__enter__.return_value
            api.get.return_value=self.result({"models":[{"visibility":"list","slug":"demo-model"}]})
            stream=api.stream.return_value.__enter__.return_value
            stream.iter_lines.return_value=['data: {"type":"response.output_text.delta","delta":"Why?"}',
                                            'data: {"type":"response.completed"}']
            self.assertEqual(self.client.post(BASE+"review",json=SAMPLE).json()["feedback"],"Why?")
            self.assertEqual("rotated",tutor.read()["refresh_token"])
            self.assertEqual(transport.call_args.kwargs["headers"]["Authorization"],"Bearer renewed")
            body=api.stream.call_args.kwargs["json"]
            self.assertIn("requested study stage", body["instructions"])
            self.assertIn("supplied past-paper evidence", body["instructions"])
            self.assertEqual(body["input"], [{"role": "user", "content": SAMPLE["prompt"]}])
            self.assertTrue(body["stream"])
            self.assertFalse(body["store"])
            self.assertEqual(body["model"],"demo-model")
            stream.iter_lines.return_value=['data: {"type":"response.output_text.delta","delta":"Partial"}']
            self.assertEqual(503,self.client.post(BASE+"review",json=SAMPLE).status_code)
            stream.iter_lines.return_value.append('data: {"type":"response.failed","response":{"error":{"code":"subscription_sharing_usage_limit_exceeded"}}}')
            self.assertEqual(429,self.client.post(BASE+"review",json=SAMPLE).status_code)
            self.assertEqual(3,api.stream.call_count)

    def test_live_reply(self):
        self.start()
        self.finish()
        live=dict(SAMPLE,live=True)
        delta='data: {"type":"response.output_text.delta","delta":"%s"}'
        with patch.object(tutor.httpx,"Client") as transport:
            api=transport.return_value.__enter__.return_value
            api.get.return_value=self.result({"models":[{"visibility":"list","slug":"demo-model"}]})
            stream=api.stream.return_value.__enter__.return_value
            stream.iter_lines.return_value=[delta%"Why",delta%" so?",'data: {"type":"response.completed"}']
            reply=self.client.post(BASE+"review",json=live)
            self.assertEqual("no-store",reply.headers["cache-control"])
            self.assertEqual([{"model":"demo-model"},{"text":"Why"},{"text":" so?"},{"done":True}],
                             [json.loads(line) for line in reply.text.splitlines()])
            stream.iter_lines.return_value=[delta%"Half"]
            last=json.loads(self.client.post(BASE+"review",json=live).text.splitlines()[-1])
            self.assertIn("error",last)
            self.assertEqual(1,api.get.call_count)
            stream.is_success=False
            stream.status_code=429
            self.assertEqual(429,self.client.post(BASE+"review",json=live).status_code)
            self.assertFalse(tutor.MODEL)
            self.assertFalse(tutor.GUARD.locked())
            stream.is_success=True
            lines=tutor.review(tutor.Review(**live)).body_iterator
            self.assertTrue(tutor.GUARD.locked())
            asyncio.run(lines.aclose())
            del lines
            self.assertFalse(tutor.GUARD.locked())
