#!/usr/bin/env node

/**
 * Local install of this plugin from a checkout. Nothing is downloaded.
 *
 *   node scripts/install.mjs [cursor] [--dry-run] [--uninstall]
 *   node scripts/install.mjs claude-code
 *
 * Cursor has no plugin loader for this directory, so the install is files:
 *   ~/.vibeking/agent-integrations/cursor/   a copy of the runtime, plus integration.json
 *   ~/.cursor/hooks.json                     the hooks of hosts/cursor/hooks.json, merged in
 *   ~/.cursor/mcp.json                       the `vibeking` MCP server, merged in
 *   ~/.cursor/rules/vibeking-memory.mdc      the rule
 *   ~/.cursor/skills/<skill>/                the skills
 * Nothing outside those two directories is touched. Other hooks and MCP
 * servers are kept, and a changed file is first copied to `<file>.bak`.
 *
 * Claude Code loads the directory itself, so for it this only prints the
 * commands to run.
 */

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve as resolvePath, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), "..");
const CLIENT = "cursor";
const HOOK_TAG = "VIBEKING_INTEGRATION_ID";
const SKILL_MARKER = ".vibeking-integration";
const RULE_FILE = "vibeking-memory.mdc";
const RUNTIME = [
  "plugin.json",
  "lib",
  "scripts/hook.mjs",
  "scripts/uri-guard.mjs",
  "scripts/ov-memory-doctor.mjs",
  "servers/mcp-proxy.mjs",
  "hosts/index.mjs",
  "hosts/cursor",
];
const NOT_RUNTIME = /(^fixtures$|\.test\.[cm]?[jt]s$|^node_modules$)/;

export function installPaths(home = homedir()) {
  const cursor = join(home, ".cursor");
  return {
    root: join(home, ".vibeking", "agent-integrations", CLIENT),
    hooks: join(cursor, "hooks.json"),
    mcp: join(cursor, "mcp.json"),
    rule: join(cursor, "rules", RULE_FILE),
    skills: join(cursor, "skills"),
  };
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

/** A JSON object file the user may also edit: absent is `{}`, unreadable stops the run. */
function readUserJson(path) {
  if (!existsSync(path)) return { exists: false, data: {} };
  let data;
  try {
    data = readJson(path);
  } catch (error) {
    throw new Error(`${path} is not valid JSON (${error.message}); fix it and run this again. Nothing was changed.`);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`${path} does not hold a JSON object; fix it and run this again. Nothing was changed.`);
  }
  return { exists: true, data };
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function listFiles(dir, base = "") {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (NOT_RUNTIME.test(entry.name)) continue;
    const rel = base ? join(base, entry.name) : entry.name;
    if (entry.isDirectory()) out.push(...listFiles(join(dir, entry.name), rel));
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}

function skillNames(source) {
  const dir = join(source, "skills");
  return readdirSync(dir).filter((name) => existsSync(join(dir, name, "SKILL.md"))).sort();
}

const isOurHook = (entry, id) => typeof entry?.command === "string" && entry.command.includes(`${HOOK_TAG}=${id}`);

function withoutOurHooks(hooks, id) {
  const out = {};
  for (const [event, entries] of Object.entries(hooks || {})) {
    if (!Array.isArray(entries)) {
      out[event] = entries;
      continue;
    }
    const kept = entries.filter((entry) => !isOurHook(entry, id));
    if (kept.length || !entries.length) out[event] = kept;
  }
  return out;
}

/** The hooks template with each command tagged and pointed at the installed copy. */
function renderHooks(source, root, manifest) {
  const template = readJson(join(source, "hosts", CLIENT, "hooks.json"));
  const prefix = `${HOOK_TAG}=${manifest.id} VIBEKING_INTEGRATION_VERSION=${manifest.version} node `;
  const rendered = {};
  for (const [event, entries] of Object.entries(template.hooks)) {
    rendered[event] = entries.map((entry) => ({
      ...entry,
      command: entry.command
        .replace(/^node __VIBEKING_PLUGIN_ROOT__\/(\S+)/, (_, rel) => prefix + shellQuote(join(root, rel)))
        .replaceAll("__VIBEKING_CLIENT_ID__", CLIENT),
    }));
  }
  return { version: template.version, hooks: rendered };
}

function renderMcpServer(source, root) {
  const template = readJson(join(source, "hosts", CLIENT, ".mcp.json")).mcpServers.vibeking;
  return {
    ...template,
    args: template.args.map((arg) => arg.replace("__VIBEKING_PLUGIN_ROOT__", root)),
    env: { ...template.env, VIBEKING_HOOK_SOURCE: CLIENT },
  };
}

const servesFrom = (server, root) => Array.isArray(server?.args)
  && server.args.some((arg) => String(arg).startsWith(`${root}${sep}`));

function createWriter(dryRun, log) {
  const say = (verb, path, note = "") => log(`${dryRun ? "would " : ""}${verb} ${path}${note ? ` (${note})` : ""}`);
  const stringify = (data) => `${JSON.stringify(data, null, 2)}\n`;
  return {
    say,
    /** Rewrites a user's JSON file only when it changes, keeping the previous one as `.bak`. */
    json(path, data) {
      const text = stringify(data);
      const before = existsSync(path) ? readFileSync(path, "utf8") : null;
      if (before === text) return say("keep", path, "unchanged");
      say(before === null ? "create" : "update", path, before === null ? "" : `previous copy at ${path}.bak`);
      if (dryRun) return;
      mkdirSync(dirname(path), { recursive: true });
      if (before !== null) writeFileSync(`${path}.bak`, before);
      writeFileSync(path, text);
    },
    copyTree(from, to, files) {
      say("copy", to, `${files.length} files`);
      if (dryRun) return;
      for (const rel of files) {
        mkdirSync(dirname(join(to, rel)), { recursive: true });
        copyFileSync(join(from, rel), join(to, rel));
      }
    },
    file(path, text) {
      say("write", path);
      if (dryRun) return;
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
    },
    remove(path) {
      if (!existsSync(path)) return;
      say("remove", path);
      if (!dryRun) rmSync(path, { recursive: true, force: true });
    },
  };
}

/** The integration directory is replaced whole, so it must be ours or empty. */
function assertOwnRoot(root, id) {
  if (!existsSync(root)) return;
  if (!statSync(root).isDirectory()) throw new Error(`${root} is not a directory. Nothing was changed.`);
  if (!readdirSync(root).length) return;
  let installed = null;
  try {
    installed = readJson(join(root, "integration.json"));
  } catch {
    installed = null;
  }
  if (installed?.id !== id) throw new Error(`${root} exists and was not written by this script; move it aside first. Nothing was changed.`);
}

export function install({ home = homedir(), source = SOURCE_ROOT, dryRun = false, log = () => {} } = {}) {
  const paths = installPaths(home);
  const manifest = readJson(join(source, "hosts", CLIENT, "vibeking.integration.json"));
  if (resolvePath(source) === resolvePath(paths.root)) throw new Error("run this from the checkout, not from the installed copy");

  // Everything that can refuse is read before the first write.
  assertOwnRoot(paths.root, manifest.id);
  const hooksFile = readUserJson(paths.hooks);
  const mcpFile = readUserJson(paths.mcp);
  const write = createWriter(dryRun, log);

  const runtime = RUNTIME.flatMap((rel) => (
    statSync(join(source, rel)).isDirectory() ? listFiles(join(source, rel), rel) : [rel]
  ));
  write.remove(paths.root);
  write.copyTree(source, paths.root, runtime);

  const rendered = renderHooks(source, paths.root, manifest);
  const hooks = withoutOurHooks(hooksFile.data.hooks, manifest.id);
  for (const [event, entries] of Object.entries(rendered.hooks)) hooks[event] = [...(hooks[event] || []), ...entries];
  write.json(paths.hooks, { ...hooksFile.data, version: hooksFile.data.version ?? rendered.version, hooks });

  // A `vibeking` server someone else registered stays as it is.
  const servers = mcpFile.data.mcpServers && typeof mcpFile.data.mcpServers === "object" ? mcpFile.data.mcpServers : {};
  const foreignMcp = Boolean(servers.vibeking) && !servesFrom(servers.vibeking, paths.root);
  if (foreignMcp) write.say("keep", paths.mcp, "it already has a 'vibeking' server this script did not write");
  else write.json(paths.mcp, { ...mcpFile.data, mcpServers: { ...servers, vibeking: renderMcpServer(source, paths.root) } });

  write.copyTree(join(source, "hosts", CLIENT, "rules"), dirname(paths.rule), [RULE_FILE]);

  const keptSkills = [];
  for (const skill of skillNames(source)) {
    const target = join(paths.skills, skill);
    if (existsSync(target) && !existsSync(join(target, SKILL_MARKER))) {
      keptSkills.push(skill);
      write.say("keep", target, "not written by this script");
      continue;
    }
    write.remove(target);
    write.copyTree(join(source, "skills", skill), target, listFiles(join(source, "skills", skill)));
    if (!dryRun) writeFileSync(join(target, SKILL_MARKER), `${manifest.id}\n`);
  }

  const integration = {
    ...manifest,
    client: CLIENT,
    capabilities: manifest.capabilities.filter((capability) => capability !== "mcp" || !foreignMcp),
    source: resolvePath(source),
  };
  write.file(join(paths.root, "integration.json"), `${JSON.stringify(integration, null, 2)}\n`);
  return { paths, integration, keptSkills, foreignMcp };
}

export function uninstall({ home = homedir(), source = SOURCE_ROOT, dryRun = false, log = () => {} } = {}) {
  const paths = installPaths(home);
  const { id } = readJson(join(source, "hosts", CLIENT, "vibeking.integration.json"));
  const hooksFile = readUserJson(paths.hooks);
  const mcpFile = readUserJson(paths.mcp);
  const write = createWriter(dryRun, log);

  if (hooksFile.exists) write.json(paths.hooks, { ...hooksFile.data, hooks: withoutOurHooks(hooksFile.data.hooks, id) });
  if (mcpFile.exists && servesFrom(mcpFile.data.mcpServers?.vibeking, paths.root)) {
    const { vibeking: _removed, ...servers } = mcpFile.data.mcpServers;
    write.json(paths.mcp, { ...mcpFile.data, mcpServers: servers });
  }
  write.remove(paths.rule);
  for (const skill of skillNames(source)) {
    const target = join(paths.skills, skill);
    if (existsSync(join(target, SKILL_MARKER))) write.remove(target);
  }
  let ownRoot = true;
  try {
    assertOwnRoot(paths.root, id);
  } catch {
    ownRoot = false;
    write.say("keep", paths.root, "not written by this script");
  }
  if (ownRoot) write.remove(paths.root);
  return { paths };
}

export function claudeCodeCommands(source = SOURCE_ROOT) {
  const dir = shellQuote(resolvePath(source));
  return [
    "Claude Code loads this directory as a plugin; run:",
    "",
    `  claude plugin marketplace add ${dir}`,
    "  claude plugin install vibeking-memory@vibeking",
    "",
    "After pulling new commits: claude plugin marketplace update vibeking && claude plugin update vibeking-memory@vibeking",
    `For one session without installing: claude --plugin-dir ${dir}`,
    "Remove: claude plugin uninstall vibeking-memory@vibeking && claude plugin marketplace remove vibeking",
  ].join("\n");
}

const USAGE = `usage: node install.mjs [cursor] [--dry-run] [--uninstall]
       node install.mjs claude-code

cursor (default)   copy the runtime to ~/.vibeking/agent-integrations/cursor and merge the
                   hooks, MCP server, rule and skills into ~/.cursor
claude-code        print the commands that install the plugin in Claude Code
--dry-run          list what would change and change nothing
--uninstall        remove what this script wrote for Cursor`;

function main(argv) {
  const known = new Set(["cursor", "claude-code", "claude", "--dry-run", "--uninstall", "--help", "-h"]);
  const unknown = argv.filter((arg) => !known.has(arg));
  if (unknown.length || argv.includes("--help") || argv.includes("-h")) {
    console.log(unknown.length ? `unknown argument: ${unknown.join(" ")}\n\n${USAGE}` : USAGE);
    return unknown.length ? 2 : 0;
  }
  if (argv.includes("claude-code") || argv.includes("claude")) {
    console.log(claudeCodeCommands());
    return 0;
  }
  if (process.platform === "win32") {
    console.error("The Cursor hook commands this script writes need a POSIX shell (macOS, Linux or WSL).");
    return 1;
  }
  const dryRun = argv.includes("--dry-run");
  const options = { dryRun, log: (line) => console.log(`  ${line}`) };
  try {
    if (argv.includes("--uninstall")) {
      uninstall(options);
      console.log(dryRun ? "Dry run: nothing was changed." : "Removed the VibeKing integration for Cursor. Restart Cursor.");
      return 0;
    }
    const { paths, keptSkills, foreignMcp } = install(options);
    if (dryRun) {
      console.log("Dry run: nothing was changed.");
      return 0;
    }
    console.log("Installed the VibeKing integration for Cursor. Restart Cursor.");
    if (foreignMcp) console.log(`The 'vibeking' server already in ${paths.mcp} was kept; remove it and run this again to use the bundled proxy.`);
    if (keptSkills.length) console.log(`Kept existing skills this script did not write: ${keptSkills.join(", ")}. Move them aside and run this again to replace them.`);
    console.log("The server address comes from ~/.vibeking/ovcli.conf; for a local server: {\"url\": \"http://127.0.0.1:1933\"}");
    console.log(`Check: node ${shellQuote(join(paths.root, "scripts", "ov-memory-doctor.mjs"))}`);
    return 0;
  } catch (error) {
    console.error(`install failed: ${error.message}`);
    return 1;
  }
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolvePath(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isDirectRun()) process.exitCode = main(process.argv.slice(2));
