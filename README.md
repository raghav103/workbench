# Workbench

Workbench is the studio. It is an always-on desk you message from your phone. One agent stays running. It routes each message to a specialist and replies in the same chat.

- A product idea goes to the software team. That team writes the files under `studio/projects/<name>/`.
- A follow-up that names a folder keeps editing that project.
- A research question goes to the researcher. That specialist searches the web, fetches the pages it cites, and writes `studio/projects/research/<name>.md`.

Each build is one pass. The phone message is the issue. The record is `BRIEF.md` with Issue, Done check, Check, Files, Evidence, and Review. The check is a file read, or one host action we already allow (`npm-install` or `git-commit`). Ready means that read or the task result matches the done check. Otherwise the review says not ready and names the single gap. A static page stays static HTML and does not get a package install.

Each research note has Questions, Sources, Gaps, and Experiment. Sources lists only URLs that web fetch returned, plus the exact claim from that page. If two sources disagree, both claims stay. Gaps says what the sources do not answer. Experiment states the question, the comparison, and what result would change our mind. It does not invent a result. A conference deadline that is not on a fetched page is deleted before the note is returned.

`studio/projects/INDEX.md` has one line per product folder and one line per research note: name, ready or not ready, and the path of `BRIEF.md` or the note. The specialist updates its own line. When someone asks what exists, Studio reads that file.

Phone replies stay under 3500 characters. They lead with the path and the evidence, and they do not paste a whole source file.

Studio does not run a swarm of agents, so a phone turn stays inside the included pool. One specialist pass per message.

The software team does not get a shell. A shell on this bot could read the Telegram token, and the sandbox blocks network installs. When a project needs it, the team writes `studio-task.json`. The host then runs only `npm install` (with install scripts ignored), a git commit of that project folder, or a refusal to deploy. Deploy to Cursor hosting stays off on the $20 plan.

## Stay on the $20 Pro plan

Studio uses Grok 4.7 at medium effort, with Fast off, so each turn draws the included first-party pool at the standard rate. Leave on-demand usage off at [Billing](https://grok.com/dashboard/billing). When the monthly pool is used up, turns stop until the next reset.

Run Studio on your own computer. Skip `agent-sdk deploy`. The Cursor-hosted copy bills as extra usage.

## Share it with the team

The code is safe to clone. `studio/.env.local` is gitignored, so the Telegram token is not in the repository. Each person copies `studio/env.example` to `studio/.env.local`, creates their own bot with `@BotFather`, and runs `npx @grok/agent-sdk login` on their own computer. One bot token should not be shared. Invite teammates on the private GitHub repo.

## Run it on this machine

You need Node 22.13 or newer. Use Node, not Bun.

```bash
cd studio
cp env.example .env.local
npx @grok/agent-sdk dev
```

The CLI prints a playground URL. Talk to Studio there before you connect Telegram.

Leave the three Telegram values empty for playground-only use. Fill them when you want the phone path.

## Connect Telegram

1. In Telegram, open `@BotFather`, create a bot, and copy the token into `TELEGRAM_BOT_TOKEN` in `studio/.env.local`.
2. Choose a webhook secret of 1–256 letters, digits, underscores, or hyphens. Put it in `TELEGRAM_WEBHOOK_SECRET`.
3. Leave `TELEGRAM_ALLOWED_CHAT_IDS` empty for the first message.
4. Leave `npx @grok/agent-sdk dev` running on your computer, behind a tunnel, so Telegram can reach it. The computer has to stay on. Skip Cursor-managed hosting on the $20 plan.
5. Point the bot at the webhook. Replace the two placeholders. Do not commit the token.

```bash
curl -sS "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -d "url=<STUDIO_HTTPS_ORIGIN>/v1/channels/telegram/" \
  -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>" \
  -d "allowed_updates=[\"message\"]"
```

6. Send any message to the bot. It replies with your chat id. Put that id in `TELEGRAM_ALLOWED_CHAT_IDS` (comma-separated if you add another chat later).
7. On a hosted deployment, set the same three names with `npx @grok/agent-sdk secret set <slug> <NAME>` and pipe the value on stdin. A hosted secret is read on the next message. You do not redeploy to change it.

After the chat id is allowed, a product idea is written under `studio/projects/` and a research question gets a research note.

On a local server, one chat stays in one conversation. On hosted Cursor, each webhook starts a session, and Studio stitches the chat back together from its own thread store. Do not put a secret or a phone number in a session key.

Loopback requests on your machine skip the webhook secret so you can post fixtures. Telegram itself cannot: a request without the secret is rejected.

```bash
curl -sS -X POST http://127.0.0.1:<port>/v1/channels/telegram/ \
  -H 'content-type: application/json' \
  --data-binary @studio/fixtures/telegram-message.json
```

The route answers `202` and the reply shows up in the playground while the dev server is running. A text message starts a model turn, which needs a Cursor login (`npx @grok/agent-sdk login`).

## Connect Slack

Slack uses a Socket Mode app that the SDK creates. Run this in your own terminal after you log in. It opens a browser wizard. Do not paste tokens into chat.

```bash
npx @grok/agent-sdk login
npx @grok/agent-sdk slack create --dir studio --name "Studio"
npx @grok/agent-sdk slack doctor --prefix STUDIO
```

Invite the bot, then mention it or send a DM. Studio uses the same routing as Telegram. A dev app and a prod app are separate: add `--env prod` when you create the production app.

## Add another specialist

1. Add `studio/bot/subagents/<id>/agent.ts` with a `description` that says when to use it.
2. Add `studio/bot/subagents/<id>/instructions.md` with the packet it must return.
3. Add one routing line to `studio/bot/instructions.md`.

A subagent cannot carry its own tool list. It uses the parent's tools, inside the parent's sandbox. Keep `shell` off `tools` in `bot/agent.ts`. Phone text is untrusted, and a shell could read files outside `studio/projects`.

Use a subagent while the specialist only needs to return a packet to Studio. When the specialist should run on its own, with its own playground and tools, make it a separate agent and connect it as a peer. See the Agent SDK peer-agent guide.

## Where the code goes

`studio/projects/` is the shared workspace for every chat. `hello-world/index.html` is the page from the first build. Open it in a browser. It has no `BRIEF.md` yet, so `INDEX.md` lists it as not ready. The next build gets its own folder. Copy an existing checkout into a new folder there and name that folder in Telegram to keep editing it.

Install and commit happen only when that project folder contains `studio-task.json`. The host deletes the file after it runs and writes `studio-task-result.json`. A deploy request is recorded there as refused.

## Hand a build to a coding agent

Mount the cloud-agent extension only after you have a repository URL. A launch with no repository waits for an approval button. Telegram has no approval button, so those launches would stall. Skip this on the $20 plan: a cloud agent bills outside the included pool.

```ts
// studio/bot/extensions/cloud.ts
import cursorCloudAgents from "@grok/agent-sdk/extensions/cursor-cloud-agents";

export default cursorCloudAgents({
  cloud: {
    repos: [{ url: "https://github.com/you/your-repo" }],
    autoCreatePR: true,
  },
  channels: ["telegram"],
});
```

Then tell Studio in `bot/instructions.md` to call `cloud__launch` only after the software team returns a plan, and to send the agent id and URL back on the phone. Local files under `studio/projects/` are the build this desk does itself.

## Checks

```bash
cd studio
npx @grok/agent-sdk validate --dir .
npx @grok/agent-sdk info --dir . --json
npx @grok/agent-sdk eval --dir . --list
npx tsc --noEmit -p .
```

`eval` without `--list` runs model turns and needs a Cursor login.

## Deploy

Skip this on the $20 Pro plan. Cursor-managed hosting bills model turns outside that plan’s included pool.

When you move to a team plan and want Studio hosted, deploy from your own terminal the first time so the alias token stays on your machine. Save that token in a password manager. It is printed once.

```bash
cd studio
npx @grok/agent-sdk validate --dir .
npx @grok/agent-sdk deploy --dir . --dry-run
npx @grok/agent-sdk deploy --dir .
```

Set the three Telegram secrets, then set the webhook to the hosted origin plus `/v1/channels/telegram/`. Manage the deployment at https://cursor.com/dashboard/deployed-agents.

## Later

These stay out until they can be done without a raw shell, a paid deploy, or a second model call in the same phone turn.

- Slack is documented above and is not connected.
- A public deploy, and `agent-sdk deploy`, bill outside the $20 pool.
- A swarm that hill-climbs one objective with many agents (Darwin-style search, a ResearchTown cast, or a MiroFlow graph) is another model call per role. Workbench keeps one specialist pass.
- A test that decides success by running an arbitrary command (the mini-SWE-agent local shell, or an OpenHands agent on the host filesystem) can read `studio/.env.local`. The sandbox stays on and the shell stays off. The check remains a file read, or `npm-install` / `git-commit` through `studio-task.json`.
- A second model that summarizes a fetched page, or a separate audit agent, is another call. The same pass deletes a deadline the fetched page did not state.
- Running a dev server for a generated app, and inviting teammates, are not part of this loop.
