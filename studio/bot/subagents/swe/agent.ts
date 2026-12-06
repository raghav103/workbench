import { defineAgent } from "@grok/agent-sdk";

export default defineAgent({
  description:
    "Software team. Targets a done check, writes the files, reads them back, and records evidence in BRIEF.md. Use for build, feature, bug, and repo requests.",
});
