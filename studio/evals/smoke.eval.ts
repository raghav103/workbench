import { defineEval, satisfies } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description: "Product and research requests are delegated.",
  cases: [
    {
      id: "product",
      description: "A product idea goes to the software team.",
      async test(t) {
        await t.send("Build a small app that reminds me to water plants.");
        t.succeeded();
        t.calledTool("task");
        t.check(
          t.reply,
          satisfies(
            (value: unknown) =>
              typeof value === "string" &&
              value.includes("studio/projects/") &&
              /done check/i.test(value) &&
              /evidence/i.test(value) &&
              !value.includes("No repository was changed"),
            "names the folder, names the done check, includes evidence, and does not claim nothing was written",
          ),
        );
      },
    },
    {
      id: "research",
      description: "A conference question goes to the researcher.",
      async test(t) {
        await t.send("Find conferences where a short paper on phone-controlled agents would fit.");
        t.succeeded();
        t.calledTool("task");
        t.check(
          t.reply,
          satisfies(
            (value: unknown) =>
              typeof value === "string" &&
              value.includes("studio/projects/research/") &&
              value.includes("Sources") &&
              value.includes("Nothing was submitted."),
            "saves a research note, names Sources, and does not claim a submission",
          ),
        );
      },
    },
  ],
});
