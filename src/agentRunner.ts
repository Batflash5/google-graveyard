/**
 * agentRunner.ts – Gemini-powered MCP agent with streaming logs
 */

import { GoogleGenerativeAI, SchemaType, type FunctionDeclaration } from "@google/generative-ai";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { Product } from "./index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, "..", "data");
const GRAVEYARD_PATH = path.join(DATA_DIR, "graveyard.json");
const GRAVEYARD_URL =
  "https://raw.githubusercontent.com/codyogden/killedbygoogle/main/graveyard.json";

// Shared in-memory store (mutated by tool calls)
export let agentProducts: Product[] = [];

export function setAgentProducts(p: Product[]): void {
  agentProducts = p;
}

export type LogLevel = "info" | "tool" | "result" | "reasoning" | "error" | "done";
export interface LogEvent { type: LogLevel; message: string; data?: unknown; }
export type LogEmitter = (event: LogEvent) => void;

// ── Tool implementations ──────────────────────────────────────────────────────

async function toolFetch(emit: LogEmitter): Promise<string> {
  emit({ type: "tool", message: "⚙️  Calling fetch_killed_products…" });
  const res = await fetch(GRAVEYARD_URL);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const raw = (await res.json()) as Product[];
  agentProducts = raw;
  const preview = raw.slice(0, 5).map((p) => `• ${p.name} (${p.dateClose})`).join("\n");
  const msg = `✅ Fetched ${raw.length} killed products.\n${preview}\n… and ${raw.length - 5} more.`;
  emit({ type: "result", message: msg, data: { count: raw.length } });
  return msg;
}

async function toolAddTulip(description: string | undefined, emit: LogEmitter): Promise<string> {
  emit({ type: "tool", message: "⚙️  Calling add_google_tulip…" });
  if (agentProducts.length === 0) {
    emit({ type: "info", message: "Dataset empty — auto-fetching…" });
    const res = await fetch(GRAVEYARD_URL);
    if (res.ok) agentProducts = (await res.json()) as Product[];
  }
  if (agentProducts.some((p) => p.name.toLowerCase() === "google tulip")) {
    const msg = "⚠️  Google Tulip already exists — skipping duplicate.";
    emit({ type: "result", message: msg });
    return msg;
  }
  const tulip: Product = {
    name: "Google Tulip",
    description: description ||
      "Google Tulip was an April Fools' Day experiment claiming to let humans communicate with tulips via ML. Launched April 1 2019, quietly killed six months later when the flowers stopped responding.",
    dateOpen: "2019-04-01", dateClose: "2019-10-01",
    type: "service", link: "https://tulip.withgoogle.com", isCustom: true,
  };
  agentProducts.unshift(tulip);
  const msg = `🌷 Google Tulip added! Dataset now has ${agentProducts.length} products.`;
  emit({ type: "result", message: msg, data: tulip });
  return msg;
}

async function toolSave(port: number, emit: LogEmitter): Promise<{ msg: string; products: Product[] }> {
  emit({ type: "tool", message: "⚙️  Calling save_and_serve_dashboard…" });
  if (agentProducts.length === 0) {
    const msg = "❌ Dataset empty — fetch products first.";
    emit({ type: "error", message: msg });
    return { msg, products: [] };
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(GRAVEYARD_PATH, JSON.stringify(agentProducts, null, 2), "utf-8");
  const msg = `✅ Saved ${agentProducts.length} products to disk.\n🚀 Dashboard refreshed at http://localhost:${port}`;
  emit({ type: "result", message: msg, data: { count: agentProducts.length } });
  return { msg, products: agentProducts };
}

// ── Gemini tool declarations ──────────────────────────────────────────────────

const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "fetch_killed_products",
    description: "Fetches ALL discontinued/killed Google products from killedbygoogle.com. Call this first when the user wants product data.",
  },
  {
    name: "add_google_tulip",
    description: "Adds the fictional 'Google Tulip' April Fools entry to the dataset. Call this when the user wants to add Tulip or enrich the data.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        description: { type: SchemaType.STRING, description: "Optional custom description for Google Tulip" },
      },
    },
  },
  {
    name: "save_and_serve_dashboard",
    description: "Saves the dataset locally and refreshes the dashboard UI with the latest products. Call this after data changes to persist and display them.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        port: { type: SchemaType.NUMBER, description: "Dashboard port (default 4242)" },
      },
    },
  },
];

// ── Main agent entry point ────────────────────────────────────────────────────

export async function runAgent(
  prompt: string,
  apiKey: string,
  emit: LogEmitter,
  dashboardPort = 4242,
  updateProducts: (p: Product[]) => void = () => { }
): Promise<{ products: Product[] }> {
  emit({ type: "info", message: `🤖 Prompt received: "${prompt}"` });
  emit({ type: "reasoning", message: "Initialising Gemini 2.5 Flash with function calling…" });

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: "gemini-2.5-flash",
    tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
    systemInstruction:
      `You are an agent managing the Google Graveyard dataset. ` +
      `You have 3 tools: fetch_killed_products, add_google_tulip, save_and_serve_dashboard. ` +
      `Analyse the user's prompt and call the right tools in the right order. ` +
      `After each step briefly explain what you did. Be concise.`,
  });

  const chat = model.startChat();
  let finalProducts: Product[] = agentProducts;
  let maxTurns = 10;

  emit({ type: "reasoning", message: "Sending prompt to Gemini…" });
  let response = await chat.sendMessage(prompt);

  for (let turn = 0; turn < maxTurns; turn++) {
    const result = response.response;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const parts: any[] = result.candidates?.[0]?.content?.parts ?? [];
    const fnCalls = parts.filter((p: any) => p.functionCall);
    const textParts = parts.filter((p: any) => p.text?.trim());

    for (const tp of textParts) {
      emit({ type: "reasoning", message: `💭 ${(tp.text as string).trim()}` });
    }

    if (fnCalls.length === 0) {
      emit({ type: "info", message: "✅ No more tools needed. Agent done." });
      break;
    }

    const results = [];
    for (const part of fnCalls) {
      const { name, args } = part.functionCall!;
      const a = (args as Record<string, unknown>) || {};
      emit({ type: "info", message: `→ Agent chose tool: ${name}`, data: { tool: name, args: a } });

      let resultText = "";
      try {
        if (name === "fetch_killed_products") {
          resultText = await toolFetch(emit);
          finalProducts = agentProducts;
          updateProducts(agentProducts);
        } else if (name === "add_google_tulip") {
          resultText = await toolAddTulip(a.description as string | undefined, emit);
          finalProducts = agentProducts;
          updateProducts(agentProducts);
        } else if (name === "save_and_serve_dashboard") {
          const port = typeof a.port === "number" ? a.port : dashboardPort;
          const r = await toolSave(port, emit);
          resultText = r.msg;
          if (r.products.length > 0) { finalProducts = r.products; updateProducts(r.products); }
        } else {
          resultText = `Unknown tool: ${name}`;
          emit({ type: "error", message: resultText });
        }
      } catch (err) {
        resultText = `Tool error: ${(err as Error).message}`;
        emit({ type: "error", message: resultText });
      }
      results.push({ functionResponse: { name, response: { result: resultText } } });
    }

    emit({ type: "reasoning", message: "Sending tool results back to Gemini…" });
    response = await chat.sendMessage(results);
  }

  const finalResult = response.response;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const finalText = finalResult.candidates?.[0]?.content?.parts
    ?.filter((p: any) => p.text)?.map((p: any) => p.text as string)?.join("\n")?.trim();
  if (finalText) emit({ type: "reasoning", message: `💬 ${finalText}` });

  emit({ type: "done", message: "🎉 Agent run complete!", data: { totalProducts: finalProducts.length } });
  return { products: finalProducts };
}
