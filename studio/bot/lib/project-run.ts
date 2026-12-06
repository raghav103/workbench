import { execFile } from "node:child_process";
import { lstat, readdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const TASK_NAME = "studio-task.json";
const CLAIM_NAME = "studio-task.claimed.json";
const RESULT_NAME = "studio-task-result.json";
const PROJECT_NAME = /^[a-z0-9][a-z0-9-]{0,48}$/;
const ACTIONS = new Set(["npm-install", "git-commit", "deploy"]);

export type ProjectAction = "npm-install" | "git-commit" | "deploy";

export type ProjectRunRequest = {
  actions: ProjectAction[];
  commitMessage?: string;
};

export type ActionResult = {
  action: ProjectAction;
  ok: boolean;
  output: string;
};

const studioRoot = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));

export function projectsDir(): string {
  return path.join(studioRoot, "projects");
}

export async function repoRoot(): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-C", studioRoot, "rev-parse", "--show-toplevel"], {
    timeout: 10_000,
  });
  return stdout.trim();
}

export function parseTask(body: unknown): ProjectRunRequest | null {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  if (!Array.isArray(record.actions) || record.actions.length === 0 || record.actions.length > 3) {
    return null;
  }
  const actions: ProjectAction[] = [];
  for (const action of record.actions) {
    if (typeof action !== "string" || !ACTIONS.has(action) || actions.includes(action as ProjectAction)) {
      return null;
    }
    actions.push(action as ProjectAction);
  }
  const message = record.commitMessage;
  if (message !== undefined && (typeof message !== "string" || message.trim() === "" || message.length > 200 || /[\r\n]/.test(message))) {
    return null;
  }
  if (actions.includes("git-commit") && (typeof message !== "string" || message.trim() === "")) return null;
  return { actions, ...(typeof message === "string" ? { commitMessage: message.trim() } : {}) };
}

function cleanEnv(): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    HOME: process.env.HOME ?? "/tmp",
    TMPDIR: process.env.TMPDIR ?? "/tmp",
    LANG: process.env.LANG ?? "C.UTF-8",
    npm_config_ignore_scripts: "true",
  };
}

async function runCommand(file: string, args: string[], cwd: string): Promise<{ ok: boolean; output: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(file, args, {
      cwd,
      env: cleanEnv(),
      timeout: 120_000,
      maxBuffer: 200_000,
    });
    const output = `${stdout}${stderr}`.trim();
    return { ok: true, output: output === "" ? "Finished with no output." : output.slice(0, 2000) };
  } catch (error) {
    const failed = error as { stdout?: string; stderr?: string; message?: string };
    const output = `${failed.stdout ?? ""}${failed.stderr ?? ""}${failed.message ?? "Command failed."}`.trim();
    return { ok: false, output: output.slice(0, 2000) };
  }
}

export async function runProjectTask(
  projectDir: string,
  request: ProjectRunRequest,
  gitRoot: string,
): Promise<ActionResult[]> {
  const results: ActionResult[] = [];
  for (const action of request.actions) {
    if (action === "deploy") {
      results.push({
        action,
        ok: false,
        output:
          "Not deployed. Cursor-managed hosting bills outside the $20 plan. The files stay on this computer.",
      });
      continue;
    }
    if (action === "npm-install") {
      const installed = await runCommand(
        "npm",
        ["install", "--ignore-scripts", "--no-audit", "--no-fund"],
        projectDir,
      );
      results.push({ action, ...installed });
      continue;
    }
    const relative = path.relative(gitRoot, projectDir);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      results.push({ action, ok: false, output: "The project is outside the git repository." });
      continue;
    }
    const added = await runCommand("git", ["-C", gitRoot, "add", "--", relative], gitRoot);
    if (!added.ok) {
      results.push({ action, ok: false, output: added.output });
      continue;
    }
    const committed = await runCommand(
      "git",
      ["-C", gitRoot, "commit", "-m", request.commitMessage ?? "Update project", "--", relative],
      gitRoot,
    );
    results.push({ action, ...committed });
  }
  return results;
}

async function directChild(dir: string, root: string): Promise<boolean> {
  if (!PROJECT_NAME.test(path.basename(dir))) return false;
  const resolvedRoot = await realpath(root);
  const resolved = await realpath(dir);
  return path.dirname(resolved) === resolvedRoot;
}

/** Claim every ready task file, run it, and return text for the phone reply. */
export async function runReadyTasks(): Promise<string> {
  const root = projectsDir();
  let gitRoot: string;
  try {
    gitRoot = await repoRoot();
  } catch {
    return "";
  }
  let names: string[];
  try {
    names = await readdir(root);
  } catch {
    return "";
  }
  const blocks: string[] = [];
  for (const name of names) {
    if (!PROJECT_NAME.test(name)) continue;
    const project = path.join(root, name);
    const taskPath = path.join(project, TASK_NAME);
    const claimPath = path.join(project, CLAIM_NAME);
    try {
      const info = await lstat(taskPath);
      if (!info.isFile()) continue;
      await rename(taskPath, claimPath);
    } catch {
      continue;
    }
    if (!(await directChild(project, root))) {
      await rm(claimPath, { force: true });
      continue;
    }
    let request: ProjectRunRequest | null = null;
    try {
      request = parseTask(JSON.parse(await readFile(claimPath, "utf8")));
    } catch {
      request = null;
    }
    const results =
      request === null
        ? [{ action: "deploy" as const, ok: false, output: "studio-task.json was not a valid request." }]
        : await runProjectTask(project, request, gitRoot);
    await writeFile(path.join(project, RESULT_NAME), `${JSON.stringify({ results }, null, 2)}\n`);
    await rm(claimPath, { force: true });
    const lines = results.map((result) => `${result.ok ? "ok" : "failed"} ${result.action}: ${result.output}`);
    blocks.push([`studio/projects/${name}`, ...lines].join("\n"));
  }
  return blocks.join("\n\n").slice(0, 1500);
}
