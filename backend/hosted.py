"""ChatGPT for the hosted planner, billed to the owner's OpenAI API key.

The key lives only in this server's OPENAI_API_KEY. It is never sent to the page, and every request
needs PLANNER_ACCESS_KEY, so nobody else can spend it."""
from itertools import chain
import json
import os

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, StrictBool, constr
from replies import INSTRUCTIONS, Photos, deltas, message
from study import authorize

URL = "https://api.openai.com/v1/responses"
MODEL = "gpt-6.3-astra"
MOST = 16000  # tokens in one reply, thinking included, so a runaway reply cannot cost much
BROKEN = (ValueError, KeyError, TypeError, httpx.HTTPError)


def private():
    # authorize() also lets a local preview in without a key. Spending money never does.
    if not os.getenv("PLANNER_ACCESS_KEY", ""):
        raise HTTPException(503, "Configure PLANNER_ACCESS_KEY on the backend")


router = APIRouter(prefix="/api/study/tutor", dependencies=[Depends(authorize), Depends(private)])


class Question(BaseModel):
    prompt: constr(strip_whitespace=True, min_length=1, max_length=52000)
    images: Photos = []
    live: StrictBool = False  # send the reply as it is written, one JSON object a line


def refuse(status=None, code=None, kind=None):
    # Never a 401: to the page that means the planner's own key is wrong.
    code = code or ""
    if kind == "insufficient_quota" or code == "credit_balance_exhausted" or code.endswith("spend_limit_exceeded"):
        raise HTTPException(429, "Your OpenAI credit or monthly limit is used up.")
    if status == 429 or code in ("rate_limit_exceeded", "slow_down"):
        raise HTTPException(429, "ChatGPT is busy. Try again in a minute.")
    if status in (401, 403):
        raise HTTPException(503, "OpenAI refused the API key. Check OPENAI_API_KEY on the server.")
    if status in (400, 404):
        raise HTTPException(503, "OpenAI refused this request. Check OPENAI_MODEL on the server.")
    raise HTTPException(503, "ChatGPT could not complete this request. Try again.")


def title(model):
    """gpt-6.3-astra → GPT-6.3 Astra"""
    maker, _, rest = model.partition("-")
    return "GPT-" + " ".join(w.capitalize() for w in rest.split("-")) if maker == "gpt" and rest else model


def ask(prompt, images=()):
    """The model's name first, once OpenAI has accepted the request, then the reply in pieces."""
    key = os.getenv("OPENAI_API_KEY", "").strip()
    if not key:
        raise HTTPException(503, "Add OPENAI_API_KEY on the server to use ChatGPT here.")
    model = os.getenv("OPENAI_MODEL", "").strip() or MODEL
    body = {"model": model, "stream": True, "store": False, "max_output_tokens": MOST,
            "instructions": INSTRUCTIONS, "input": [message(prompt, images)]}
    with httpx.Client(headers={"Authorization": "Bearer " + key}, timeout=60) as client:
        with client.stream("POST", URL, json=body) as result:
            if not result.is_success:
                result.read()
                try:
                    error = result.json()["error"]
                    code, kind = error.get("code"), error.get("type")
                except (ValueError, KeyError, TypeError, AttributeError):
                    code = kind = None
                refuse(result.status_code, code, kind)
            yield title(model)
            yield from deltas(result.iter_lines(), lambda code: refuse(code=code))


def lines(parts):
    """One JSON object a line. An error after the start is the last line."""
    try:
        yield json.dumps({"model": next(parts)}) + "\n"
        for part in parts:
            yield json.dumps({"text": part}) + "\n"
        yield json.dumps({"done": True}) + "\n"
    except HTTPException as exc:
        yield json.dumps({"error": exc.detail}) + "\n"
    except BROKEN:
        yield json.dumps({"error": "ChatGPT stopped before finishing. Try again."}) + "\n"


@router.post("/review")
def review(data: Question):
    parts = ask(data.prompt, data.images)
    try:
        model = next(parts)  # a refusal here is still a plain HTTP error
        if data.live:
            return StreamingResponse(lines(chain([model], parts)), media_type="application/x-ndjson",
                                     headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
        return {"feedback": "".join(parts).strip(), "model": model}
    except BROKEN:
        refuse()
