#!/usr/bin/env node
/**
 * demo-agent.mjs
 *
 * Simulated AI-agent that uses the Google Graveyard MCP Server.
 *
 * USER PROMPT (forces all 3 tools + Prefab UI):
 * ──────────────────────────────────────────────
 * "Research every product Google has ever killed, add Google Tulip to the
 *  list, save the complete dataset locally, and show me a beautiful Prefab-UI
 *  dashboard so I can explore the full graveyard."
 *
 * The agent calls the tools in order:
 *   1. fetch_killed_products   → pull live data from killedbygoogle.com
 *   2. add_google_tulip        → inject the fictional entry
 *   3. save_and_serve_dashboard → persist JSON + open Prefab-UI dashboard
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "url";
import path from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverPath = path.resolve(__dirname, "build", "index.js");

// ─── ANSI colours ────────────────────────────────────────────────────────────
const C = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  magenta: "\x1b[35m",
};
const log = (color, ...args) => console.log(color + args.join(" ") + C.reset);

// ─── Agent run ───────────────────────────────────────────────────────────────
async function runAgent() {
  log(C.bold + C.cyan, "\n╔══════════════════════════════════════════════════════╗");
  log(C.bold + C.cyan,   "║    🤖  Google Graveyard MCP Agent                   ║");
  log(C.bold + C.cyan,   "╚══════════════════════════════════════════════════════╝\n");

  log(C.yellow, "📝 USER PROMPT:");
  log(
    C.dim,
    `  "Research every product Google has ever killed, add Google Tulip to the
   list, save the complete dataset locally, and show me a beautiful
   Prefab-UI dashboard so I can explore the full graveyard."\n`
  );

  // ── Connect to MCP server ─────────────────────────────────────────────────
  log(C.cyan, "🔌 Connecting to Google Graveyard MCP Server…");
  const transport = new StdioClientTransport({
    command: "node",
    args: [serverPath],
  });
  const client = new Client({ name: "demo-agent", version: "1.0.0" });
  await client.connect(transport);

  const { tools } = await client.listTools();
  log(C.green, `✅ Connected. Available tools: ${tools.map((t) => t.name).join(", ")}\n`);

  // ── STEP 1: fetch_killed_products ─────────────────────────────────────────
  log(C.magenta, "═══ STEP 1/3 ─ fetch_killed_products ═══");
  log(C.dim, "Agent reasoning: I need to fetch the full list of discontinued products first.\n");

  const fetchResult = await client.callTool({
    name: "fetch_killed_products",
    arguments: {},
  });
  const fetchText = fetchResult.content[0]?.text ?? "";
  log(C.green, fetchText);
  console.log();

  // ── STEP 2: add_google_tulip ──────────────────────────────────────────────
  log(C.magenta, "═══ STEP 2/3 ─ add_google_tulip ═══");
  log(C.dim, "Agent reasoning: Adding the fictional Google Tulip entry to complete the dataset.\n");

  const tulipResult = await client.callTool({
    name: "add_google_tulip",
    arguments: {},
  });
  const tulipText = tulipResult.content[0]?.text ?? "";
  log(C.green, tulipText);
  console.log();

  // ── STEP 3: save_and_serve_dashboard ─────────────────────────────────────
  log(C.magenta, "═══ STEP 3/3 ─ save_and_serve_dashboard ═══");
  log(C.dim, "Agent reasoning: Saving the enriched dataset and launching the Prefab-UI dashboard.\n");

  const dashResult = await client.callTool({
    name: "save_and_serve_dashboard",
    arguments: { port: 4242 },
  });
  const dashText = dashResult.content[0]?.text ?? "";
  log(C.green, dashText);
  console.log();

  // ── Summary ───────────────────────────────────────────────────────────────
  log(C.bold + C.cyan, "╔══════════════════════════════════════════════════════╗");
  log(C.bold + C.cyan,   "║  🎉  All 3 MCP tools executed successfully!         ║");
  log(C.bold + C.cyan,   "║  🌐  Dashboard → http://localhost:4242              ║");
  log(C.bold + C.cyan,   "╚══════════════════════════════════════════════════════╝\n");

  // ── Open browser (optional) ───────────────────────────────────────────────
  try {
    const { default: open } = await import("open");
    await open("http://localhost:4242");
    log(C.dim, "🌐 Browser opened automatically.\n");
  } catch {
    log(C.dim, "➡  Open http://localhost:4242 in your browser.\n");
  }

  // Keep server alive
  log(C.yellow, "Dashboard is live. Press Ctrl+C to stop.\n");
  process.stdin.resume();
}

runAgent().catch((err) => {
  console.error("Agent error:", err);
  process.exit(1);
});
