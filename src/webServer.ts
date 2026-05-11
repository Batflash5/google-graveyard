/**
 * webServer.ts
 * Express server that serves the Prefab-UI dashboard for the Google Graveyard.
 */

import express, { type Request, type Response } from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import type { Product } from "./index.js";
import { runAgent, setAgentProducts } from "./agentRunner.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let serverStarted = false;
let liveProducts: Product[] = [];
let _dashboardPort = 4242;

export async function createServer(products: Product[], port: number): Promise<void> {
  liveProducts = products;
  _dashboardPort = port;

  if (serverStarted) return;
  serverStarted = true;

  const app = express();
  app.use(cors());
  app.use(express.json());

  // ── Products API ──────────────────────────────────────────────────────────
  app.get("/api/products", (_req: Request, res: Response) => {
    res.json(liveProducts);
  });

  app.get("/api/stats", (_req: Request, res: Response) => {
    const byType = liveProducts.reduce<Record<string, number>>((acc, p) => {
      acc[p.type] = (acc[p.type] || 0) + 1;
      return acc;
    }, {});
    const byDecade: Record<string, number> = {};
    for (const p of liveProducts) {
      const year = parseInt(p.dateClose.split("-")[0], 10);
      const decade = `${Math.floor(year / 10) * 10}s`;
      byDecade[decade] = (byDecade[decade] || 0) + 1;
    }
    const customCount = liveProducts.filter((p) => p.isCustom).length;
    res.json({ total: liveProducts.length, byType, byDecade, customCount });
  });

  // ── Agent SSE endpoint ────────────────────────────────────────────────────
  app.post("/api/agent/run", async (req: Request, res: Response) => {
    const { prompt, apiKey } = req.body as { prompt: string; apiKey: string };
    if (!prompt?.trim()) { res.status(400).json({ error: "prompt required" }); return; }
    if (!apiKey?.trim()) { res.status(400).json({ error: "apiKey required" }); return; }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const send = (event: object) => {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    try {
      // Sync agent's shared store with current liveProducts before running
      setAgentProducts([...liveProducts]);

      await runAgent(
        prompt,
        apiKey,
        (logEvent) => send(logEvent),
        _dashboardPort,
        (updated) => { liveProducts = updated; }
      );
    } catch (err) {
      send({ type: "error", message: `Agent failed: ${(err as Error).message}` });
      send({ type: "done", message: "Agent terminated with error." });
    }

    res.end();
  });

  // ── Static HTML ───────────────────────────────────────────────────────────
  app.get("/", (_req: Request, res: Response) => {
    res.send(buildDashboardHTML());
  });

  return new Promise((resolve) => {
    app.listen(port, () => {
      console.error(`Dashboard server listening on http://localhost:${port}`);
      resolve();
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// HTML generator – uses @profabric/web-components (Prefab UI)
// ─────────────────────────────────────────────────────────────────────────────
function buildDashboardHTML(): string {
  return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Google Graveyard Dashboard | Killed by Google</title>
  <meta name="description" content="An interactive dashboard of every product discontinued by Google, powered by the Prefab UI web-component library." />

  <!-- Google Fonts -->
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet" />

  <!-- Prefab UI Web Components (profabric) -->
  <script type="module" src="https://esm.run/@profabric/web-components@0.0.14/dist/profabric-components/profabric-components.esm.js"></script>

  <style>
    :root {
      --color-bg: #0d0f14;
      --color-surface: #161a22;
      --color-surface-2: #1e2330;
      --color-border: rgba(255,255,255,0.07);
      --color-accent: #e8453c;
      --color-accent-2: #f4a261;
      --color-text: #e8eaf0;
      --color-muted: #6b7280;
      --color-custom: #a78bfa;
      --radius: 14px;
      --shadow: 0 4px 32px rgba(0,0,0,0.5);
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      background: var(--color-bg);
      color: var(--color-text);
      font-family: 'Inter', sans-serif;
      min-height: 100vh;
    }

    /* ── Header ────────────────────────────────────────────────────────── */
    header {
      background: linear-gradient(135deg, #1a0a0a 0%, #0d0f14 60%);
      border-bottom: 1px solid var(--color-border);
      padding: 32px 48px 28px;
      display: flex;
      align-items: center;
      gap: 20px;
    }
    .header-tombstone { font-size: 3rem; line-height: 1; }
    .header-text h1 {
      font-size: 2rem;
      font-weight: 800;
      background: linear-gradient(90deg, #e8453c 0%, #f4a261 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
    }
    .header-text p { color: var(--color-muted); font-size: 0.9rem; margin-top: 4px; }

    /* ── Agent panel ────────────────────────────────────────────────────── */
    .agent-panel {
      margin: 28px 48px 0;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius);
      overflow: hidden;
    }
    .agent-header {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 18px 24px;
      border-bottom: 1px solid var(--color-border);
      background: linear-gradient(135deg, rgba(167,139,250,0.08), transparent);
    }
    .agent-header h2 { font-size: 1rem; font-weight: 700; color: var(--color-text); }
    .agent-header p  { font-size: 0.8rem; color: var(--color-muted); margin-top: 2px; }
    .agent-icon { font-size: 1.8rem; }
    .prompt-row {
      display: flex;
      gap: 10px;
      padding: 16px 24px;
      border-bottom: 1px solid var(--color-border);
    }
    #agent-key-input {
      width: 260px;
      flex-shrink: 0;
    }
    #agent-prompt-input {
      flex: 1;
    }
    #agent-key-input, #agent-prompt-input {
      padding: 10px 14px;
      background: var(--color-bg);
      border: 1px solid var(--color-border);
      border-radius: 8px;
      color: var(--color-text);
      font-family: 'Inter', sans-serif;
      font-size: 0.9rem;
      outline: none;
      transition: border-color 0.2s;
    }
    #agent-key-input:focus, #agent-prompt-input:focus { border-color: #a78bfa; }
    #agent-run-btn {
      padding: 10px 22px;
      background: linear-gradient(135deg, #7c3aed, #a78bfa);
      border: none;
      border-radius: 8px;
      color: #fff;
      font-family: 'Inter', sans-serif;
      font-weight: 700;
      font-size: 0.9rem;
      cursor: pointer;
      transition: opacity 0.2s, transform 0.1s;
      white-space: nowrap;
    }
    #agent-run-btn:hover:not(:disabled) { opacity: 0.85; transform: translateY(-1px); }
    #agent-run-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .log-panel {
      min-height: 200px;
      max-height: 420px;
      overflow-y: auto;
      padding: 16px 24px;
      font-family: 'Fira Code', 'Courier New', monospace;
      font-size: 0.8rem;
      line-height: 1.8;
      display: none;
    }
    .log-panel.visible { display: block; }
    .log-line { display: flex; gap: 10px; align-items: flex-start; }
    .log-tag {
      font-size: 0.65rem;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 4px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      flex-shrink: 0;
      margin-top: 2px;
    }
    .tag-info      { background: rgba(96,165,250,0.15); color: #60a5fa; }
    .tag-tool      { background: rgba(167,139,250,0.15); color: #c4b5fd; }
    .tag-result    { background: rgba(52,211,153,0.15);  color: #6ee7b7; }
    .tag-reasoning { background: rgba(251,191,36,0.15);  color: #fcd34d; }
    .tag-error     { background: rgba(239,68,68,0.15);   color: #fca5a5; }
    .tag-done      { background: rgba(52,211,153,0.25);  color: #34d399; }
    .log-msg { color: var(--color-text); white-space: pre-wrap; word-break: break-word; }
    .log-spinner {
      display: inline-block;
      width: 12px; height: 12px;
      border: 2px solid rgba(167,139,250,0.3);
      border-top-color: #a78bfa;
      border-radius: 50%;
      animation: spin 0.7s linear infinite;
      margin-right: 8px;
      vertical-align: middle;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .agent-status {
      padding: 8px 24px 12px;
      font-size: 0.8rem;
      color: var(--color-muted);
      display: none;
    }
    .agent-status.visible { display: block; }

    /* ── Stats row ─────────────────────────────────────────────────────── */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 16px;
      padding: 28px 48px 0;
    }
    .stat-card {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius);
      padding: 20px 24px;
      position: relative;
      overflow: hidden;
      transition: transform 0.2s;
    }
    .stat-card:hover { transform: translateY(-3px); }
    .stat-card::before {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(135deg, rgba(232,69,60,0.08), transparent 60%);
      pointer-events: none;
    }
    .stat-card .label { font-size: 0.75rem; font-weight: 600; color: var(--color-muted); text-transform: uppercase; letter-spacing: 0.08em; }
    .stat-card .value { font-size: 2.4rem; font-weight: 800; color: var(--color-accent); margin-top: 4px; line-height: 1; }
    .stat-card .sub { font-size: 0.8rem; color: var(--color-muted); margin-top: 6px; }

    /* ── Toolbar ───────────────────────────────────────────────────────── */
    .toolbar {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      padding: 24px 48px 0;
      align-items: center;
    }
    .search-wrap {
      flex: 1;
      min-width: 200px;
      position: relative;
    }
    .search-wrap input {
      width: 100%;
      padding: 10px 16px 10px 42px;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: 8px;
      color: var(--color-text);
      font-family: 'Inter', sans-serif;
      font-size: 0.9rem;
      outline: none;
      transition: border-color 0.2s;
    }
    .search-wrap input:focus { border-color: var(--color-accent); }
    .search-icon {
      position: absolute;
      left: 14px;
      top: 50%;
      transform: translateY(-50%);
      color: var(--color-muted);
      font-size: 1rem;
      pointer-events: none;
    }
    select {
      padding: 10px 14px;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: 8px;
      color: var(--color-text);
      font-family: 'Inter', sans-serif;
      font-size: 0.9rem;
      outline: none;
      cursor: pointer;
      transition: border-color 0.2s;
    }
    select:focus { border-color: var(--color-accent); }
    .sort-toggle {
      padding: 10px 18px;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: 8px;
      color: var(--color-text);
      font-family: 'Inter', sans-serif;
      font-size: 0.85rem;
      cursor: pointer;
      transition: all 0.2s;
    }
    .sort-toggle:hover { background: var(--color-surface-2); border-color: var(--color-accent); }

    /* ── Product grid ──────────────────────────────────────────────────── */
    .grid-container {
      padding: 24px 48px 48px;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
      gap: 20px;
    }
    .product-card {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius);
      padding: 22px 24px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      transition: transform 0.2s, box-shadow 0.2s, border-color 0.2s;
      position: relative;
      overflow: hidden;
    }
    .product-card:hover {
      transform: translateY(-4px);
      box-shadow: var(--shadow);
      border-color: rgba(232,69,60,0.3);
    }
    .product-card.is-custom {
      border-color: rgba(167,139,250,0.4);
      background: linear-gradient(145deg, rgba(167,139,250,0.06), var(--color-surface) 60%);
    }
    .product-card.is-custom:hover { border-color: rgba(167,139,250,0.6); }

    .card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
    .card-name {
      font-size: 1.05rem;
      font-weight: 700;
      color: var(--color-text);
      line-height: 1.3;
    }
    .badge {
      font-size: 0.65rem;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 20px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      flex-shrink: 0;
    }
    .badge-service { background: rgba(232,69,60,0.15); color: #f87171; }
    .badge-app { background: rgba(59,130,246,0.15); color: #60a5fa; }
    .badge-hardware { background: rgba(245,158,11,0.15); color: #fbbf24; }
    .badge-custom { background: rgba(167,139,250,0.2); color: #c4b5fd; }

    .card-desc {
      font-size: 0.82rem;
      color: var(--color-muted);
      line-height: 1.6;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .card-dates {
      display: flex;
      gap: 16px;
      font-size: 0.75rem;
      color: var(--color-muted);
    }
    .card-dates span strong { color: var(--color-text); }
    .card-link {
      font-size: 0.8rem;
      color: var(--color-accent);
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-top: auto;
      opacity: 0.8;
      transition: opacity 0.2s;
    }
    .card-link:hover { opacity: 1; }

    /* RIP bar */
    .rip-bar {
      height: 3px;
      background: linear-gradient(90deg, var(--color-accent), var(--color-accent-2));
      border-radius: 2px;
      opacity: 0.5;
    }

    /* Empty state */
    .empty-state {
      grid-column: 1 / -1;
      text-align: center;
      padding: 80px 20px;
      color: var(--color-muted);
    }
    .empty-state .emoji { font-size: 4rem; }
    .empty-state p { margin-top: 16px; font-size: 1rem; }

    /* Footer */
    footer {
      text-align: center;
      padding: 24px;
      color: var(--color-muted);
      font-size: 0.8rem;
      border-top: 1px solid var(--color-border);
    }

    /* Custom badge on card */
    .custom-star {
      position: absolute;
      top: 14px;
      right: 14px;
      font-size: 1.1rem;
    }

    /* Responsive */
    @media (max-width: 640px) {
      header, .stats-grid, .toolbar, .grid-container { padding-left: 20px; padding-right: 20px; }
      .header-text h1 { font-size: 1.4rem; }
    }

    /* Skeleton loader */
    .skeleton {
      background: linear-gradient(90deg, var(--color-surface) 25%, var(--color-surface-2) 50%, var(--color-surface) 75%);
      background-size: 200% 100%;
      animation: shimmer 1.4s infinite;
      border-radius: 8px;
    }
    @keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }

    /* Count bubble */
    #product-count {
      padding: 10px 18px;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: 8px;
      font-size: 0.85rem;
      color: var(--color-muted);
      white-space: nowrap;
    }
    #product-count strong { color: var(--color-accent); }
  </style>
</head>
<body>

  <!-- ── Header ─────────────────────────────────────────────────────────── -->
  <header>
    <div class="header-tombstone">🪦</div>
    <div class="header-text">
      <h1>Google Graveyard</h1>
      <p>Every product Google has killed — rest in peace.</p>
    </div>
  </header>

  <!-- ── Agent Chat Panel ───────────────────────────────────────────────── -->
  <section class="agent-panel" id="agent-panel">
    <div class="agent-header">
      <div class="agent-icon">🤖</div>
      <div>
        <h2>AI Agent</h2>
        <p>Describe what you want — the agent decides which tools to run and updates the dashboard live.</p>
      </div>
    </div>
    <div class="prompt-row">
      <input id="agent-key-input" type="password" placeholder="Gemini API key (GEMINI_API_KEY)" autocomplete="off" />
      <input id="agent-prompt-input" type="text"
             placeholder="e.g. Fetch all killed Google products, add Tulip, and save to dashboard"
             id="agent-prompt-input" />
      <button id="agent-run-btn">▶ Run Agent</button>
    </div>
    <div class="agent-status" id="agent-status"></div>
    <div class="log-panel" id="log-panel"></div>
  </section>

  <!-- ── Stats (populated by JS) ────────────────────────────────────────── -->
  <div class="stats-grid" id="stats-grid">
    <div class="stat-card skeleton" style="height:100px;"></div>
    <div class="stat-card skeleton" style="height:100px;"></div>
    <div class="stat-card skeleton" style="height:100px;"></div>
    <div class="stat-card skeleton" style="height:100px;"></div>
  </div>

  <!-- ── Toolbar ────────────────────────────────────────────────────────── -->
  <div class="toolbar">
    <div class="search-wrap">
      <span class="search-icon">🔍</span>
      <input id="search-input" type="search" placeholder="Search products…" />
    </div>
    <select id="type-filter">
      <option value="">All Types</option>
      <option value="service">Service</option>
      <option value="app">App</option>
      <option value="hardware">Hardware</option>
    </select>
    <button id="sort-btn" class="sort-toggle">Sort: Newest ↕</button>
    <div id="product-count">Loading…</div>
  </div>

  <!-- ── Product Grid ───────────────────────────────────────────────────── -->
  <div class="grid-container" id="product-grid">
    ${[...Array(9)].map(() => `<div class="product-card skeleton" style="min-height:180px;"></div>`).join("")}
  </div>

  <!-- ── Footer ─────────────────────────────────────────────────────────── -->
  <footer>
    Powered by <strong style="color:var(--color-accent)">Prefab-UI Web Components</strong> &amp;
    <a href="https://killedbygoogle.com" style="color:var(--color-accent);text-decoration:none" target="_blank">killedbygoogle.com</a>
    · Dashboard served by Google Graveyard MCP Server
  </footer>

  <script type="module">
    // ── Data layer ──────────────────────────────────────────────────────────
    let allProducts = [];
    let sortAsc = false;

    async function boot() {
      const [products, stats] = await Promise.all([
        fetch('/api/products').then(r => r.json()),
        fetch('/api/stats').then(r => r.json()),
      ]);
      allProducts = products;
      renderStats(stats);
      renderGrid(products);
    }

    // ── Stats ───────────────────────────────────────────────────────────────
    function renderStats(stats) {
      const grid = document.getElementById('stats-grid');
      const topDecade = Object.entries(stats.byDecade).sort((a,b) => b[1]-a[1])[0];
      grid.innerHTML = \`
        <div class="stat-card">
          <div class="label">Total Killed</div>
          <div class="value">\${stats.total}</div>
          <div class="sub">products & services</div>
        </div>
        <div class="stat-card">
          <div class="label">Services</div>
          <div class="value" style="color:#f87171">\${stats.byType.service||0}</div>
          <div class="sub">web services & APIs</div>
        </div>
        <div class="stat-card">
          <div class="label">Apps</div>
          <div class="value" style="color:#60a5fa">\${stats.byType.app||0}</div>
          <div class="sub">mobile & desktop apps</div>
        </div>
        <div class="stat-card">
          <div class="label">Hardware</div>
          <div class="value" style="color:#fbbf24">\${stats.byType.hardware||0}</div>
          <div class="sub">devices & gadgets</div>
        </div>
        <div class="stat-card">
          <div class="label">Most Deadly Decade</div>
          <div class="value" style="color:#a78bfa;font-size:1.6rem">\${topDecade?topDecade[0]:'—'}</div>
          <div class="sub">\${topDecade?topDecade[1]:0} products killed</div>
        </div>
        \${stats.customCount ? \`
        <div class="stat-card" style="border-color:rgba(167,139,250,0.4)">
          <div class="label">Fictional Entries</div>
          <div class="value" style="color:#c4b5fd">\${stats.customCount}</div>
          <div class="sub">🌷 incl. Google Tulip</div>
        </div>\` : ''}
      \`;
    }

    // ── Grid ────────────────────────────────────────────────────────────────
    function renderGrid(products) {
      const grid = document.getElementById('product-grid');
      const count = document.getElementById('product-count');
      count.innerHTML = \`Showing <strong>\${products.length}</strong> products\`;

      if (products.length === 0) {
        grid.innerHTML = \`
          <div class="empty-state">
            <div class="emoji">😶</div>
            <p>No products match your filter.</p>
          </div>\`;
        return;
      }

      grid.innerHTML = products.map(p => {
        const isCustom = p.isCustom;
        const badgeClass = isCustom ? 'badge-custom' : \`badge-\${p.type}\`;
        const badgeLabel = isCustom ? '🌷 fictional' : p.type;
        const lifespan = p.dateOpen
          ? Math.round((new Date(p.dateClose) - new Date(p.dateOpen)) / (1000*60*60*24*365.25) * 10) / 10
          : null;
        return \`
          <div class="product-card\${isCustom?' is-custom':''}">
            \${isCustom ? '<span class="custom-star">🌷</span>' : ''}
            <div class="rip-bar"></div>
            <div class="card-top">
              <div class="card-name">\${escHtml(p.name)}</div>
              <span class="badge \${badgeClass}">\${badgeLabel}</span>
            </div>
            <div class="card-desc">\${escHtml(p.description)}</div>
            <div class="card-dates">
              <span><strong>Born:</strong> \${p.dateOpen||'?'}</span>
              <span><strong>Died:</strong> \${p.dateClose}</span>
              \${lifespan !== null ? \`<span><strong>Age:</strong> \${lifespan}y</span>\` : ''}
            </div>
            \${p.link ? \`<a class="card-link" href="\${escHtml(p.link)}" target="_blank" rel="noopener">More info ↗</a>\` : ''}
          </div>\`;
      }).join('');
    }

    function escHtml(s) {
      return s
        ? s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
        : '';
    }

    // ── Filters ─────────────────────────────────────────────────────────────
    function getFiltered() {
      const q = document.getElementById('search-input').value.toLowerCase();
      const type = document.getElementById('type-filter').value;
      let list = allProducts.filter(p => {
        const matchQ = !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
        const matchT = !type || p.type === type;
        return matchQ && matchT;
      });
      list = list.sort((a,b) => {
        const da = new Date(a.dateClose).getTime();
        const db = new Date(b.dateClose).getTime();
        return sortAsc ? da - db : db - da;
      });
      return list;
    }

    document.getElementById('search-input').addEventListener('input', () => renderGrid(getFiltered()));
    document.getElementById('type-filter').addEventListener('change', () => renderGrid(getFiltered()));
    document.getElementById('sort-btn').addEventListener('click', () => {
      sortAsc = !sortAsc;
      document.getElementById('sort-btn').textContent = sortAsc ? 'Sort: Oldest ↕' : 'Sort: Newest ↕';
      renderGrid(getFiltered());
    });

    // ── Agent panel ──────────────────────────────────────────────────────────
    const runBtn    = document.getElementById('agent-run-btn');
    const promptIn  = document.getElementById('agent-prompt-input');
    const keyIn     = document.getElementById('agent-key-input');
    const logPanel  = document.getElementById('log-panel');
    const agentStatus = document.getElementById('agent-status');

    const LOG_COLORS = {
      info: 'tag-info', tool: 'tag-tool', result: 'tag-result',
      reasoning: 'tag-reasoning', error: 'tag-error', done: 'tag-done'
    };

    function appendLog(ev) {
      const line = document.createElement('div');
      line.className = 'log-line';
      const tag  = document.createElement('span');
      tag.className = \`log-tag \${LOG_COLORS[ev.type] || 'tag-info'}\`;
      tag.textContent = ev.type;
      const msg = document.createElement('span');
      msg.className = 'log-msg';
      msg.textContent = ev.message;
      line.append(tag, msg);
      logPanel.appendChild(line);
      logPanel.scrollTop = logPanel.scrollHeight;
    }

    runBtn.addEventListener('click', async () => {
      const prompt = promptIn.value.trim();
      const apiKey = keyIn.value.trim();
      if (!prompt) { promptIn.focus(); return; }
      if (!apiKey)  { keyIn.focus();    return; }

      // Reset UI
      logPanel.innerHTML = '';
      logPanel.classList.add('visible');
      agentStatus.classList.add('visible');
      agentStatus.innerHTML = '\`<span class="log-spinner"></span>Agent running…\`';
      runBtn.disabled = true;

      try {
        const res = await fetch('/api/agent/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt, apiKey }),
        });

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\\n');
          buffer = lines.pop();
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            try {
              const ev = JSON.parse(line.slice(6));
              appendLog(ev);
              if (ev.type === 'done') {
                agentStatus.innerHTML = '✅ Done — refreshing dashboard…';
                // Reload products & stats after agent updates data
                const [products, stats] = await Promise.all([
                  fetch('/api/products').then(r => r.json()),
                  fetch('/api/stats').then(r => r.json()),
                ]);
                allProducts = products;
                renderStats(stats);
                renderGrid(products);
                agentStatus.innerHTML = '✅ Dashboard updated with latest data.';
              }
            } catch(_) {}
          }
        }
      } catch(err) {
        appendLog({ type: 'error', message: err.message });
      } finally {
        runBtn.disabled = false;
      }
    });

    // Allow Enter key on prompt input
    promptIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') runBtn.click(); });

    boot();
  </script>
</body>
</html>`;
}
