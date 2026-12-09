#!/usr/bin/env node

/**
 * Client-side diagnostics for the hook hosts.
 *
 * Cursor is installed by `scripts/install.mjs` writing into its own
 * configuration files, not as a plugin, so what can go wrong is different from Claude
 * Code's: the host config may have lost the VibeKing entries, the runtime
 * beside the integration may be missing or stale, or the client may simply
 * never have been installed. The configuration and connection sections are
 * the ones both hosts share. Claude Code has a doctor of its own, and this
 * script hands over to it.
 *
 * Usage:
 *   node ov-memory-doctor.mjs [cursor|claude-code] [--json] [--offline] [--timeout <ms>] [--no-color]
 *
 * The client defaults to the one this copy was installed for, else the host
 * the environment names. Exit code 1 when any check fails, 0 otherwise. Never
 * prints a full api key.
 */

import { spawnSync } from "node:child_process";
import { readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve as resolvePath, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { loadAgentHookConfig } from "../lib/agent-hook-runtime.mjs";
import {
  credentialSources,
  existsPath,
  fmtAge,
  fmtBytes,
  homeShort,
  inspectConfigFiles,
  inspectJsonFile,
  reportCredentials,
  reportPeer,
  reportTimeouts,
  reportToggles,
  runDoctor,
  scanDebugLog,
  sweepEnv,
  tryJson,
} from "../lib/doctor-core.mjs";

const PLUGIN_ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), "..");
const REQUIRED_PLUGIN_FILES = ["scripts/hook.mjs", "scripts/uri-guard.mjs", "servers/mcp-proxy.mjs", "hosts/index.mjs"];
const SKILLS = ["vibeking-memory", "vibeking-skills", "ov-experience-memory", "vibeking-rule-search", "ov-memory-doctor"];

/**
 * Where each client keeps what `scripts/install.mjs` writes. No client names timeout
 * budgets: each hook's requests share one deadline its host adapter sets
 * inside the hook's timeout, so no knob can make one outlive it.
 */
const CLIENTS = {
  cursor: {
    cliName: "cursor",
    launcherHint: "Cursor",
    hooks: () => join(homedir(), ".cursor", "hooks.json"),
    mcp: () => join(homedir(), ".cursor", "mcp.json"),
    skills: () => join(homedir(), ".cursor", "skills"),
    extras: () => [join(homedir(), ".cursor", "rules", "vibeking-memory.mdc")],
  },
};

/**
 * The client this copy serves: the argument, the install manifest, or the
 * directory an installed copy sits in, which is named after its client.
 */
function resolveClient(argv) {
  const named = argv.find((arg) => CLIENTS[arg]);
  if (named) return named;
  const installed = tryJson(join(PLUGIN_ROOT, "integration.json"))?.client;
  if (CLIENTS[installed]) return installed;
  return CLIENTS[basename(PLUGIN_ROOT)] ? basename(PLUGIN_ROOT) : "cursor";
}

// The host with a doctor of its own, under the names a user may pass.
const OWN_DOCTORS = { "claude-code": "claude-code", claude: "claude-code" };

/**
 * Claude Code, when nothing names one of the clients above: the argument, else
 * where this copy sits, else what the host puts in the environment of the
 * commands it runs.
 */
function ownDoctorHost(argv) {
  const named = argv.find((arg) => OWN_DOCTORS[arg] || CLIENTS[arg]);
  if (named) return OWN_DOCTORS[named] || "";
  if (CLIENTS[tryJson(join(PLUGIN_ROOT, "integration.json"))?.client] || CLIENTS[basename(PLUGIN_ROOT)]) return "";
  const under = (dir) => Boolean(dir) && `${PLUGIN_ROOT}${sep}`.startsWith(`${resolvePath(dir)}${sep}`);
  const env = process.env;
  if (under(env.CLAUDE_CONFIG_DIR) || PLUGIN_ROOT.includes(`${sep}.claude${sep}`)) return "claude-code";
  if (env.CLAUDECODE || env.CLAUDE_PLUGIN_ROOT) return "claude-code";
  return "";
}

const CLIENT = resolveClient(process.argv.slice(2));
const SPEC = CLIENTS[CLIENT];

function hookStateDir() {
  const root = process.env.VIBEKING_HOOK_STATE_DIR || join(homedir(), ".vibeking", "hook-state");
  return join(root, CLIENT);
}

/**
 * The command that installs this client again: `install.mjs` in the checkout
 * an installed copy was made from, or beside this script in a checkout.
 */
function reinstallHint() {
  const source = tryJson(join(PLUGIN_ROOT, "integration.json"))?.source;
  const beside = join(PLUGIN_ROOT, "scripts", "install.mjs");
  const script = source
    ? homeShort(join(source, "scripts", "install.mjs"))
    : existsPath(beside) ? homeShort(beside) : "<vibe-king checkout>/examples/agent-hook-plugin/scripts/install.mjs";
  return `node ${script} ${CLIENT}`;
}

function checkInstall(report) {
  report.section("Plugin install");
  const reinstall = reinstallHint();
  const manifest = tryJson(join(PLUGIN_ROOT, "plugin.json"));
  const installed = tryJson(join(PLUGIN_ROOT, "integration.json"));
  report.info(`running from ${homeShort(PLUGIN_ROOT)} (version ${manifest?.version || "?"}, client ${CLIENT})`);
  if (installed?.client && installed.client !== CLIENT) {
    report.warn(`this copy was installed for ${installed.client}, not ${CLIENT}`, "", `run the ${installed.client} copy, or pass the client name as an argument`);
  }

  const missing = [...REQUIRED_PLUGIN_FILES, `hosts/${CLIENT}/host.mjs`].filter((rel) => !existsPath(join(PLUGIN_ROOT, rel)));
  if (!manifest) missing.unshift("plugin.json");
  if (missing.length) report.fail("plugin files missing", missing.join(", "), reinstall);
  else report.ok("plugin files present (hook entry, URI guard, MCP proxy, host module)");

  // An absent runtime is ERR_MODULE_NOT_FOUND on the first hook, which the host
  // reports as nothing at all.
  const shared = join(PLUGIN_ROOT, "lib");
  const modules = existsPath(shared) ? readdirSync(shared).filter((name) => name.endsWith(".mjs")) : [];
  if (!modules.length) report.fail("the shared runtime is missing from this integration", homeShort(shared), reinstall);
  else report.ok(`shared runtime: ${modules.length} modules in ${homeShort(shared)}`);
  if (!existsPath(join(PLUGIN_ROOT, "hosts", CLIENT, "hooks.json"))) {
    report.fail(`no hooks template for ${CLIENT}`, "", reinstall);
  }

  const hooksPath = SPEC.hooks();
  const hooks = inspectJsonFile(hooksPath);
  if (!hooks.exists) report.fail(`${homeShort(hooksPath)} not found`, `${SPEC.launcherHint} has no hook configuration on this machine`, reinstall);
  else if (!hooks.ok) report.fail(`${homeShort(hooksPath)} cannot be parsed`, hooks.error, `fix the JSON, then ${reinstall} (it refuses to overwrite a file it cannot read)`);
  else {
    const text = JSON.stringify(hooks.data);
    const events = Object.keys(hooks.data.hooks || {});
    // The file is shared with the user's own hooks; the tag on each command
    // tells ours apart.
    if (!text.includes("VIBEKING_INTEGRATION_ID")) report.fail(`${homeShort(hooksPath)} has no VibeKing hooks`, `events present: ${events.join(", ") || "(none)"}`, reinstall);
    else {
      report.ok(`hooks in ${homeShort(hooksPath)}: ${events.join(", ")}`);
      if (!text.includes("scripts/hook.mjs")) report.warn("the installed hook commands do not name scripts/hook.mjs", "they were written by an older install", reinstall);
    }
    for (const command of String(text).match(/'([^']*\.mjs)'/gu) || []) {
      const script = command.slice(1, -1);
      if (!existsPath(script)) report.fail("an installed hook names a script that is not on disk", script, reinstall);
    }
  }

  const mcpPath = SPEC.mcp();
  const mcp = inspectJsonFile(mcpPath);
  const server = mcp.ok ? mcp.data.mcpServers?.vibeking : null;
  if (installed?.capabilities && !installed.capabilities.includes("mcp")) {
    report.info("the install wrote no MCP server: the 'vibeking' server registered before it is the only one");
  } else if (!mcp.exists) report.warn(`${homeShort(mcpPath)} not found`, "the VibeKing MCP tools are not wired up", reinstall);
  else if (!mcp.ok) report.fail(`${homeShort(mcpPath)} cannot be parsed`, mcp.error, "fix the JSON");
  else if (!server) report.fail(`no 'vibeking' MCP server in ${homeShort(mcpPath)}`, "", reinstall);
  else {
    report.ok(`MCP server 'vibeking' in ${homeShort(mcpPath)}`);
    const proxy = Array.isArray(server.args) ? server.args.find((arg) => String(arg).endsWith("mcp-proxy.mjs")) : "";
    if (proxy && isAbsolute(proxy) && !existsPath(proxy)) report.fail("the MCP server points at a proxy that is not on disk", proxy, reinstall);
    if (server.env?.VIBEKING_HOOK_SOURCE && server.env.VIBEKING_HOOK_SOURCE !== CLIENT) {
      report.warn(`the MCP server is tagged for ${server.env.VIBEKING_HOOK_SOURCE}`, `this copy serves ${CLIENT}; the proxy reads its configuration under the tagged client`, reinstall);
    }
  }

  const skillsDir = SPEC.skills();
  const absent = SKILLS.filter((skill) => !existsPath(join(skillsDir, skill, "SKILL.md")));
  if (absent.length) report.warn(`skills missing from ${homeShort(skillsDir)}`, absent.join(", "), reinstall);
  else report.ok(`${SKILLS.length} skills in ${homeShort(skillsDir)}`);
  for (const extra of SPEC.extras?.() || []) {
    if (!existsPath(extra)) report.warn(`${homeShort(extra)} is missing`, "", reinstall);
  }
}

function checkConfig(report, cfg, host) {
  report.section("Configuration");
  const { cliConf, ovConf } = inspectConfigFiles(report, host);
  if (!cliConf.ok && !ovConf.ok && !(process.env.VIBEKING_URL || process.env.VIBEKING_BASE_URL)) {
    report.fail("no usable config — the plugin falls back to http://127.0.0.1:1933 with no key", "", 'create ~/.vibeking/ovcli.conf (chmod 600) with the server url, e.g. {"url": "http://127.0.0.1:1933"} for a local server, plus api_key when the server asks for one');
  }
  const keyInfo = reportCredentials(report, cfg, credentialSources(cfg, cliConf, ovConf), { account: cfg.account, user: cfg.user });
  report.info(`auth mode ${cfg.authMode} (identity headers ${cfg.sendIdentityHeaders ? "sent" : "not sent"})`);
  const peer = reportPeer(report, cfg);
  reportTimeouts(report, cfg, host);

  const toggles = [
    `auto-recall ${cfg.autoRecall ? "on" : "OFF"}`,
    `auto-capture ${cfg.autoCapture ? "on" : "OFF"}`,
    `write path ${cfg.writePathAsync ? "async" : "sync"}`,
  ];
  reportToggles(report, cfg, host, toggles);

  sweepEnv(report, cfg, host);
  return { keyInfo, peer, ovConf };
}

function checkActivity(report, cfg, connection) {
  report.section("Recent activity");
  const dir = hookStateDir();
  let states = [];
  try {
    states = readdirSync(dir).filter((name) => name.endsWith(".json")).map((name) => {
      const path = join(dir, name);
      return { name, mtimeMs: statSync(path).mtimeMs, data: tryJson(path) };
    }).sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    report.info(`no hook state in ${homeShort(dir)} yet — no ${SPEC.launcherHint} hook has run (or VIBEKING_HOOK_STATE_DIR points elsewhere)`);
  }
  if (states.length) {
    const newest = states[0];
    report.info(`${states.length} session state file(s) in ${homeShort(dir)}; newest ${fmtAge(newest.mtimeMs)}`);
    const captured = states.filter((state) => (state.data?.capturedHashes?.length || state.data?.capturedTurnIds?.length || 0) > 0);
    if (states.length > 3 && !captured.length) {
      report.warn("no session has ever captured a turn", "the Stop hook runs but never appends messages", "check the Connection section; set VIBEKING_DEBUG=1 and read the hook log");
    }
    if (newest.data?.recallBlock === null) report.info("the last prompt recalled nothing — an empty context space, or a failed request the log will name");
  }

  const log = scanDebugLog(cfg.debugLogPath);
  if (!log.exists) {
    report.info(`no hook log at ${homeShort(cfg.debugLogPath)}${cfg.debug ? ` — debug is on but no hook has run since; if a ${SPEC.launcherHint} turn ran, hooks are not being spawned` : ""}`);
  } else {
    report.info(`hook log ${homeShort(log.path)} — ${fmtBytes(log.size)}, last write ${fmtAge(log.mtimeMs)}, hooks seen: ${log.hooks.join(", ") || "(none)"}`);
    if (log.recentErrors.length) report.warn(`hook errors in the last day of logging (${log.recentErrors.length} shown)`, log.recentErrors.map((e) => `${e.ts} ${e.hook}/${e.stage}: ${e.message}`).join("\n"));
  }
  if (connection?.summary?.reachable === false) report.info("captures that fail are queued on disk and replayed at the next session start");
}

const HOST = {
  harness: CLIENT,
  pluginRoot: PLUGIN_ROOT,
  cliName: SPEC.cliName,
  launcherHint: SPEC.launcherHint,
  loadConfig: () => loadAgentHookConfig(CLIENT),
  checkInstall,
  checkConfig,
  checkActivity,
  resolveIdentity: (cfg) => ({ account: cfg.account, user: cfg.user }),
  extraResolved: (cfg) => ({ client: CLIENT, credentialSource: cfg.credentialSource, authMode: cfg.authMode }),
};

function isDirectRun() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolvePath(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

const handover = isDirectRun() ? ownDoctorHost(process.argv.slice(2)) : "";
if (handover) {
  const args = process.argv.slice(2).filter((arg) => !OWN_DOCTORS[arg]);
  const run = spawnSync(process.execPath, [join(PLUGIN_ROOT, "hosts", handover, "ov-memory-doctor.mjs"), ...args], { stdio: "inherit" });
  if (run.error) console.error("ov-memory-doctor failed:", run.error.message);
  process.exit(run.status ?? 2);
} else if (isDirectRun()) {
  runDoctor(HOST).catch((err) => {
    console.error("ov-memory-doctor failed:", err?.stack || err?.message || err);
    process.exit(2);
  });
}
