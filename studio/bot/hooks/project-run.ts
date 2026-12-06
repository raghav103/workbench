import { defineHook } from "@grok/agent-sdk/hooks";
import { runReadyTasks } from "../lib/project-run.js";

export default defineHook({
  events: {
    async "turn.completed"(_event, ctx) {
      if (ctx.session.purpose === "eval") return;
      if (ctx.channel.id === "telegram") return;
      await runReadyTasks();
    },
  },
});
