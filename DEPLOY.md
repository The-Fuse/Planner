# UPSC Planner deployment

For a private local preview and test commands, see [Study planner](docs/study.md).

## Hosted web app

1. Back up the existing database. Keep the same FastAPI service and persistent `DATABASE_URL`. Run the backend from `backend/` with Python 3.11, `pip install -r requirements.txt` and `uvicorn main:app --host 0.0.0.0 --port "$PORT"`. Startup creates the additional study table without replacing previous progress.
2. Configure a private random `PLANNER_ACCESS_KEY` on the backend only. For example, generate one with `python -c 'import secrets; print(secrets.token_urlsafe(32))'`. Keep it in a password manager. Leave `PLANNER_LOCAL` unset. Set `ALLOWED_ORIGINS` to the exact frontend origin, including the scheme. Use HTTPS. The new access key covers the study workspace. Legacy routes keep their prior behavior and need separate access controls if exposed.
3. Build the static frontend from `frontend/` with `npm ci && npm run build` and publish `dist/`. Set `VITE_API_URL` to the HTTPS backend origin for a split deployment. The checked-in production environment points at the previous Render service. Never put the private access key or database URL in a frontend variable.
4. On each personal device, open the same frontend and enter the backend key once. Verify a change on a second device after the first reports Synced. Export a backup before restoring a local preview into a shared database.

## Docker Compose

Set `PLANNER_ACCESS_KEY` and the existing `DATABASE_URL` in the environment, then use `docker compose up --build`. Nginx forwards /api to FastAPI. Without PostgreSQL the Compose setup uses the named planner-data volume. If migrating an earlier SQLite deployment, copy its backed-up database into that volume before starting the app. Never use an ephemeral filesystem for production progress.

## ChatGPT across your personal devices

**Public web deployment, with an API key.** The hosted backend asks ChatGPT itself when it has an OpenAI API key. This is billed per use to your OpenAI account and is separate from a ChatGPT plan.

1. In the [OpenAI platform](https://platform.openai.com/api-keys) create a key for the planner. Set a monthly limit under [Limits](https://platform.openai.com/settings/organization/limits) and turn on **Enforce a hard limit**; without it the amount only sends an alert.
2. On the backend service only, set `OPENAI_API_KEY`. `PLANNER_ACCESS_KEY` must be set too: every request needs it, so nobody else can spend your credit. Never put either in a frontend variable or in git.
3. Optional: `OPENAI_MODEL` picks another model. The default is `gpt-6.3-astra`.
4. Redeploy the backend and reopen the app. Questions, feedback and calendar changes then answer in place. Remove `OPENAI_API_KEY` to turn this off.

**Public web deployment, without a key.** Use Copy study prompt, open ChatGPT on the device with your existing account, send the prompt and paste the complete reply into Use reply. For questions and weekly tests, include the entire structured reply. Only choose Save note if you want to keep the explanation. The hosted service never receives ChatGPT sign-in credentials. Direct plan access for a remotely hosted product requires separate eligibility under [OpenAI's integration guide](https://developers.openai.com/siwc/token-sharing-open-source).

**Private Mac deployment.** For direct study actions from your own phone or tablet, the optional personal server keeps inference on the Mac where you signed in. The Mac must be awake and online. Use [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) on a personal network with access limited to your own devices. Check [personal plan eligibility](https://tailscale.com/pricing) first. Keep this separate from the public deployment. Never expose the development server, forward port 8000, enable Funnel, or deploy the Mac credential directory.

1. Run the local planner and connect ChatGPT on the Mac once as described in [the study guide](docs/study.md). In [ChatGPT usage](https://chatgpt.com/settings/usage), disable app credit spending and set the Planner app limit below 100% if available. Confirm after checking this on the first local request. The Mac can remember this check but cannot inspect or enforce the current OpenAI switches. [OpenAI explains the limits](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites). No fallback to a pay-as-you-go key exists.
2. Stop the development backend before switching to the private host. Only one process should manage the local OAuth session. Install Tailscale on your devices, use your personal account, and enable HTTPS for the private network. Use the Mac's full HTTPS origin without a trailing slash and your exact Tailscale login. Put a unique random planner key of at least 32 characters in your password manager. Keep all values out of git.
3. Build from the repository root with Node 22. The private launcher serves its own study API. It uses the same Mac database by default. To share with the public planner set the same persistent PostgreSQL DATABASE_URL on both backends after backing up and checking existing progress. Use separate access keys for the two sites.

```sh
(cd frontend && npm ci && VITE_API_URL='' npm run build)
cd backend
venv/bin/python -m pip install -r requirements-local.txt
unset PLANNER_LOCAL
export PLANNER_PERSONAL_ORIGIN='https://your-mac.your-network.ts.net'
export PLANNER_OWNER_LOGIN='your-tailscale-login'
# Provide PLANNER_ACCESS_KEY through your private shell environment or password manager.
venv/bin/python personal.py
```

4. In a second terminal run `tailscale serve --bg 8020`. Verify the HTTPS URL with `tailscale serve status` and open it on each authorised device. Enter the planner key once per device. The private endpoint requires loopback traffic from Serve, an exact owner identity and origin, the study client header and the planner key. Only study sync and review are enabled. Account management stays in the local preview. If reconnecting is necessary, stop the private host, reconnect through the preview and restart the private host.
5. Before relying on this setup, try a draft handoff, a missed MCQ, a weekly test and one tutor request from an actual phone. Confirm another account cannot open it. Stop private access with `tailscale serve --https=443 off` for this dedicated Serve listener and stop the Python process. No Tailscale setup is run automatically.
