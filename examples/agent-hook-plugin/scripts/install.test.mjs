import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { claudeCodeCommands, install, installPaths, uninstall } from "./install.mjs";

const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKILLS = ["ov-experience-memory", "ov-memory-doctor", "vibeking-memory", "vibeking-rule-search", "vibeking-skills"];
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

function tempHome(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "ov-install-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return home;
}

function tree(dir, base = "") {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const rel = join(base, entry.name);
    return entry.isDirectory() ? tree(join(dir, entry.name), rel) : [`${rel}\n${readFileSync(join(dir, entry.name), "utf8")}`];
  }).sort();
}

test("install writes the runtime, hooks, MCP server, rule and skills", (t) => {
  const home = tempHome(t);
  const paths = installPaths(home);
  const { integration } = install({ home });

  assert.deepEqual(readJson(join(paths.root, "integration.json")), integration);
  assert.equal(integration.client, "cursor");
  assert.deepEqual(integration.capabilities, ["hooks", "mcp", "rules", "skills"]);
  for (const rel of ["plugin.json", "scripts/hook.mjs", "scripts/uri-guard.mjs", "scripts/ov-memory-doctor.mjs", "servers/mcp-proxy.mjs", "hosts/index.mjs", "hosts/cursor/host.mjs", "hosts/cursor/hooks.json", "lib/flow/entry.mjs"]) {
    assert.ok(existsSync(join(paths.root, rel)), rel);
  }
  assert.ok(!existsSync(join(paths.root, "hosts", "cursor", "fixtures")));
  assert.ok(!existsSync(join(paths.root, "hosts", "claude-code")));

  const template = readJson(join(pluginDir, "hosts", "cursor", "hooks.json")).hooks;
  const hooks = readJson(paths.hooks);
  assert.equal(hooks.version, 1);
  assert.deepEqual(Object.keys(hooks.hooks), Object.keys(template));
  for (const [event, entries] of Object.entries(hooks.hooks)) {
    assert.equal(entries.length, 1);
    const [, script] = /^VIBEKING_INTEGRATION_ID=vibeking-memory VIBEKING_INTEGRATION_VERSION=\S+ node '([^']+\.mjs)' /.exec(entries[0].command) || [];
    assert.ok(script && existsSync(script), `${event}: ${entries[0].command}`);
    assert.ok(script.startsWith(paths.root));
    assert.ok(entries[0].command.endsWith(" cursor"));
    assert.equal(entries[0].timeout, template[event][0].timeout);
    assert.equal(entries[0].matcher, template[event][0].matcher);
  }

  assert.deepEqual(readJson(paths.mcp).mcpServers.vibeking, {
    command: "node",
    args: [join(paths.root, "servers", "mcp-proxy.mjs")],
    env: { VIBEKING_HOOK_SOURCE: "cursor" },
  });
  assert.ok(existsSync(paths.rule));
  for (const skill of SKILLS) assert.ok(existsSync(join(paths.skills, skill, "SKILL.md")), skill);
});

test("install keeps what is already in Cursor's files, and a second run changes nothing", (t) => {
  const home = tempHome(t);
  const paths = installPaths(home);
  mkdirSync(join(paths.skills, "vibeking-memory"), { recursive: true });
  mkdirSync(join(paths.skills, "mine"), { recursive: true });
  writeFileSync(join(paths.skills, "vibeking-memory", "SKILL.md"), "my own\n");
  writeFileSync(join(paths.skills, "mine", "SKILL.md"), "mine\n");
  writeFileSync(paths.hooks, JSON.stringify({ version: 1, note: "kept", hooks: { stop: [{ command: "echo mine" }], afterFileEdit: [{ command: "echo edit" }] } }));
  writeFileSync(paths.mcp, JSON.stringify({ mcpServers: { other: { command: "other" } }, extra: true }));

  const first = install({ home });
  assert.deepEqual(first.keptSkills, ["vibeking-memory"]);
  assert.equal(readFileSync(join(paths.skills, "vibeking-memory", "SKILL.md"), "utf8"), "my own\n");
  assert.equal(readFileSync(join(paths.skills, "mine", "SKILL.md"), "utf8"), "mine\n");

  const hooks = readJson(paths.hooks);
  assert.equal(hooks.note, "kept");
  assert.deepEqual(hooks.hooks.afterFileEdit, [{ command: "echo edit" }]);
  assert.deepEqual(hooks.hooks.stop[0], { command: "echo mine" });
  assert.equal(hooks.hooks.stop.length, 2);
  const mcp = readJson(paths.mcp);
  assert.deepEqual(mcp.mcpServers.other, { command: "other" });
  assert.equal(mcp.extra, true);
  assert.ok(mcp.mcpServers.vibeking);
  assert.ok(existsSync(`${paths.hooks}.bak`));

  const before = [tree(join(home, ".cursor")), tree(join(home, ".vibeking"))];
  install({ home });
  assert.deepEqual([tree(join(home, ".cursor")), tree(join(home, ".vibeking"))], before);
});

test("a 'vibeking' MCP server from elsewhere is kept and recorded", (t) => {
  const home = tempHome(t);
  const paths = installPaths(home);
  mkdirSync(dirname(paths.mcp), { recursive: true });
  const theirs = { url: "http://127.0.0.1:1933/mcp" };
  writeFileSync(paths.mcp, JSON.stringify({ mcpServers: { vibeking: theirs } }));

  const { integration, foreignMcp } = install({ home });
  assert.equal(foreignMcp, true);
  assert.deepEqual(integration.capabilities, ["hooks", "rules", "skills"]);
  assert.deepEqual(readJson(paths.mcp).mcpServers.vibeking, theirs);
  uninstall({ home });
  assert.deepEqual(readJson(paths.mcp).mcpServers.vibeking, theirs);
});

test("install refuses before writing when it cannot read or own a target", (t) => {
  const home = tempHome(t);
  const paths = installPaths(home);
  mkdirSync(dirname(paths.hooks), { recursive: true });
  writeFileSync(paths.hooks, "{ not json");
  assert.throws(() => install({ home }), /not valid JSON/);
  assert.equal(readFileSync(paths.hooks, "utf8"), "{ not json");
  assert.ok(!existsSync(paths.root));

  rmSync(paths.hooks);
  mkdirSync(paths.root, { recursive: true });
  writeFileSync(join(paths.root, "notes.txt"), "someone else's\n");
  assert.throws(() => install({ home }), /not written by this script/);
  assert.ok(!existsSync(paths.hooks));
  assert.ok(existsSync(join(paths.root, "notes.txt")));
});

test("--dry-run writes nothing", (t) => {
  const home = tempHome(t);
  const lines = [];
  install({ home, dryRun: true, log: (line) => lines.push(line) });
  assert.deepEqual(readdirSync(home), []);
  assert.ok(lines.length > 0 && lines.every((line) => /^would /.test(line)), lines.join("\n"));

  install({ home });
  const before = [tree(join(home, ".cursor")), tree(join(home, ".vibeking"))];
  uninstall({ home, dryRun: true });
  assert.deepEqual([tree(join(home, ".cursor")), tree(join(home, ".vibeking"))], before);
});

test("uninstall removes only what install wrote", (t) => {
  const home = tempHome(t);
  const paths = installPaths(home);
  mkdirSync(join(paths.skills, "mine"), { recursive: true });
  writeFileSync(join(paths.skills, "mine", "SKILL.md"), "mine\n");
  writeFileSync(paths.hooks, JSON.stringify({ version: 1, hooks: { stop: [{ command: "echo mine" }] } }));
  writeFileSync(paths.mcp, JSON.stringify({ mcpServers: { other: { command: "other" } } }));

  install({ home });
  uninstall({ home });
  assert.deepEqual(readJson(paths.hooks), { version: 1, hooks: { stop: [{ command: "echo mine" }] } });
  assert.deepEqual(readJson(paths.mcp), { mcpServers: { other: { command: "other" } } });
  assert.ok(!existsSync(paths.root));
  assert.ok(!existsSync(paths.rule));
  assert.deepEqual(readdirSync(paths.skills), ["mine"]);
  uninstall({ home });
});

test("the Claude Code commands name the marketplace this directory declares", () => {
  const marketplace = readJson(join(pluginDir, ".claude-plugin", "marketplace.json"));
  const manifest = readJson(join(pluginDir, ".claude-plugin", "plugin.json"));
  assert.deepEqual(marketplace.plugins.map((plugin) => [plugin.name, plugin.source]), [[manifest.name, "./"]]);
  const text = claudeCodeCommands(pluginDir);
  assert.ok(text.includes(`claude plugin marketplace add '${pluginDir}'`));
  assert.ok(text.includes(`claude plugin install ${manifest.name}@${marketplace.name}`));
});

test("the doctor finds nothing wrong with a fresh install", { skip: process.platform === "win32" }, (t) => {
  const home = tempHome(t);
  const paths = installPaths(home);
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, NO_COLOR: "1" };
  const script = join(pluginDir, "scripts", "install.mjs");
  const run = spawnSync(process.execPath, [script], { env, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  mkdirSync(join(home, ".vibeking"), { recursive: true });
  writeFileSync(join(home, ".vibeking", "ovcli.conf"), '{"url": "http://127.0.0.1:1933"}\n', { mode: 0o600 });

  const doctor = spawnSync(process.execPath, [join(paths.root, "scripts", "ov-memory-doctor.mjs"), "--offline", "--json"], { env, cwd: home, encoding: "utf8" });
  const report = JSON.parse(doctor.stdout);
  assert.equal(report.harness, "cursor");
  assert.equal(report.pluginRoot, paths.root);
  const text = JSON.stringify(report);
  for (const expected of ["plugin files present", "shared runtime:", "hooks in ", "MCP server 'vibeking' in ", "5 skills in "]) assert.ok(text.includes(expected), expected);
  assert.equal(doctor.status, 0, doctor.stdout);

  const gone = spawnSync(process.execPath, [script, "--uninstall"], { env, encoding: "utf8" });
  assert.equal(gone.status, 0, gone.stderr);
  assert.ok(!existsSync(paths.root));
});
