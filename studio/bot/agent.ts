import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineAgent } from "@grok/agent-sdk";

const studioRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

export default defineAgent({
  model: {
    id: "grok-4.7",
    params: [
      { id: "reasoning_effort", value: "medium" },
      { id: "fast", value: "false" },
    ],
  },
  description:
    "Phone desk that routes a message to a software team or a researcher and replies on that same chat.",
  local: {
    // Phone text is untrusted. Sandbox on, no shell, so reads and writes stay in projects/.
    sandbox: true,
    workspaceDir: path.join(studioRoot, "projects"),
  },
  hosting: {
    egressDomains: ["api.telegram.org"],
    secretNames: [
      "TELEGRAM_BOT_TOKEN",
      "TELEGRAM_WEBHOOK_SECRET",
      "TELEGRAM_ALLOWED_CHAT_IDS",
    ],
  },
  concurrency: { maxRunningTurns: 4 },
  tools: ["task", "read", "grep", "glob", "ls", "edit", "delete", "webSearch", "webFetch"],
});
