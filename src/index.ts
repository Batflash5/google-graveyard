#!/usr/bin/env node
/**
 * Google Graveyard MCP Server
 *
 * Three tools:
 *   1. fetch_killed_products    – Pulls the live graveyard.json from killedbygoogle GitHub
 *   2. add_google_tulip         – Injects the (fictional) "Google Tulip" entry into the dataset
 *   3. save_and_serve_dashboard – Persists the full list locally + spins up a Prefab-UI web app
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createServer } from "./webServer.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, "..", "data");
const GRAVEYARD_PATH = path.join(DATA_DIR, "graveyard.json");
const GRAVEYARD_URL =
  "https://raw.githubusercontent.com/codyogden/killedbygoogle/main/graveyard.json";

// ─────────────────────────────────────────────────────────────────────────────
// Shared in-memory dataset (persists across tool calls in one server session)
// ─────────────────────────────────────────────────────────────────────────────
let cachedProducts: Product[] = [];

export interface Product {
  name: string;
  description: string;
  dateOpen: string;
  dateClose: string;
  type: "app" | "service" | "hardware";
  link?: string;
  isCustom?: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// MCP Server
// ─────────────────────────────────────────────────────────────────────────────
const server = new McpServer({
  name: "google-graveyard",
  version: "1.0.0",
});

// ══════════════════════════════════════════════════════════════════════════════
// TOOL 1 – fetch_killed_products
// ══════════════════════════════════════════════════════════════════════════════
server.tool(
  "fetch_killed_products",
  "Fetches the full list of discontinued Google products from killedbygoogle.com (via GitHub). Returns a summary with total count and the first few entries.",
  {},
  async () => {
    try {
      const res = await fetch(GRAVEYARD_URL);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      }
      const raw = (await res.json()) as Product[];
      cachedProducts = raw;

      const preview = raw.slice(0, 5).map((p) => `• ${p.name} (closed ${p.dateClose})`);
      const summary = [
        `✅ Fetched ${raw.length} killed Google products.`,
        "",
        "Recent victims:",
        ...preview,
        `… and ${raw.length - 5} more.`,
      ].join("\n");

      return { content: [{ type: "text", text: summary }] };
    } catch (err) {
      return {
        content: [
          {
            type: "text",
            text: `❌ Failed to fetch products: ${(err as Error).message}`,
          },
        ],
        isError: true,
      };
    }
  }
);

// ══════════════════════════════════════════════════════════════════════════════
// TOOL 2 – add_google_tulip
// ══════════════════════════════════════════════════════════════════════════════
server.tool(
  "add_google_tulip",
  'Adds the fictional "Google Tulip" product to the in-memory dataset. Google Tulip was an April Fools\' plant-communication service. If fetch_killed_products has not been called yet, it auto-fetches first.',
  {
    description: z
      .string()
      .optional()
      .describe("Optional custom description for Google Tulip"),
  },
  async ({ description }) => {
    // Auto-fetch if cache is empty
    if (cachedProducts.length === 0) {
      const res = await fetch(GRAVEYARD_URL);
      if (res.ok) {
        cachedProducts = (await res.json()) as Product[];
      }
    }

    const alreadyExists = cachedProducts.some(
      (p) => p.name.toLowerCase() === "google tulip"
    );
    if (alreadyExists) {
      return {
        content: [
          {
            type: "text",
            text: '⚠️  Google Tulip is already in the dataset. No duplicate added.',
          },
        ],
      };
    }

    const tulip: Product = {
      name: "Google Tulip",
      description:
        description ||
        "Google Tulip was an April Fools' Day experiment that claimed to give humans the ability to communicate with tulips via machine learning. It launched on April 1 2019 and was quietly discontinued six months later when investors realized the flowers weren't listening.",
      dateOpen: "2019-04-01",
      dateClose: "2019-10-01",
      type: "service",
      link: "https://tulip.withgoogle.com",
      isCustom: true,
    };

    // Insert at the top (most recent)
    cachedProducts.unshift(tulip);

    return {
      content: [
        {
          type: "text",
          text: [
            "🌷 Google Tulip has been added to the graveyard!",
            "",
            `Name        : ${tulip.name}`,
            `Type        : ${tulip.type}`,
            `Opened      : ${tulip.dateOpen}`,
            `Closed      : ${tulip.dateClose}`,
            `Description : ${tulip.description}`,
            "",
            `Total products in dataset: ${cachedProducts.length}`,
          ].join("\n"),
        },
      ],
    };
  }
);

// ══════════════════════════════════════════════════════════════════════════════
// TOOL 3 – save_and_serve_dashboard
// ══════════════════════════════════════════════════════════════════════════════
server.tool(
  "save_and_serve_dashboard",
  "Saves the current product list to graveyard.json locally, then starts an Express web server serving a beautiful Prefab-UI dashboard. Returns the local URL.",
  {
    port: z
      .number()
      .int()
      .min(1024)
      .max(65535)
      .optional()
      .default(4242)
      .describe("Port for the dashboard server (default 4242)"),
  },
  async ({ port = 4242 }) => {
    if (cachedProducts.length === 0) {
      return {
        content: [
          {
            type: "text",
            text: "❌ Dataset is empty. Run fetch_killed_products (and optionally add_google_tulip) first.",
          },
        ],
        isError: true,
      };
    }

    // Save JSON
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(GRAVEYARD_PATH, JSON.stringify(cachedProducts, null, 2), "utf-8");

    // Start Express server
    try {
      await createServer(cachedProducts, port);
    } catch {
      // Port already in use — skip
    }

    const url = `http://localhost:${port}`;
    return {
      content: [
        {
          type: "text",
          text: [
            `✅ Saved ${cachedProducts.length} products to:`,
            `   ${GRAVEYARD_PATH}`,
            "",
            `🚀 Dashboard running at: ${url}`,
            "",
            "Open the URL in your browser to explore the Prefab-UI powered graveyard.",
          ].join("\n"),
        },
      ],
    };
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// Bootstrap
// ─────────────────────────────────────────────────────────────────────────────
async function main() {
  // Start the UI server immediately so the user can interact with the Agent
  try {
    await createServer(cachedProducts, 4242);
  } catch (err) {
    // Port might be in use
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("🪦  Google Graveyard MCP Server is running on stdio");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
