# 🪦 Google Graveyard MCP Server & Agent Dashboard

An interactive [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server and web application that tracks products and services discontinued by Google. 

This project goes beyond a simple data fetcher. It features an integrated **Gemini-powered AI Agent** built directly into a beautiful, interactive web dashboard. The agent is capable of reasoning through your natural language prompts and automatically executing the necessary MCP tools to fulfill your requests.

## ✨ Features

- **Model Context Protocol (MCP) Tools**:
  - `fetch_killed_products`: Pulls the latest live dataset of discontinued Google products from the [killedbygoogle](https://killedbygoogle.com/) repository.
  - `add_google_tulip`: Demonstrates data enrichment by injecting a custom/fictional entry (the famous "Google Tulip" April Fools' joke).
  - `save_and_serve_dashboard`: Persists the data locally and serves the web UI.

- **Embedded AI Agent Chat**: 
  - Provide your Gemini API key and prompt the agent directly from the dashboard.
  - Uses **Gemini 2.5 Flash** with function calling to dynamically chain MCP tools together.
  - Live, real-time streaming logs (via Server-Sent Events) let you watch the agent's thought process.

- **Prefab-UI Dashboard**:
  - Built using custom Web Components for a sleek, modern aesthetic.
  - Live search, filtering by type (service, app, hardware), and sorting.
  - Starts out completely empty until the AI agent is prompted to populate it!

## 🚀 Getting Started

### 1. Installation
Make sure you have [Node.js](https://nodejs.org/) installed, then install the dependencies:
```bash
npm install
```

### 2. Running the Server
You can start the server in development mode (which skips the build step):
```bash
npm run dev
```

Or, build the TypeScript files and run the compiled output:
```bash
npm run build
npm start
```

### 3. Using the Agent
1. Open your browser and navigate to **http://localhost:4242**.
2. You will see an empty state dashboard with an **AI Agent Panel** at the top.
3. Enter your **Gemini API Key**.
4. Give the agent a command. For example:
   > *"Fetch all killed Google products, add Google Tulip, and save them to the dashboard."*
5. Click **Run Agent** and watch it orchestrate the backend tools and populate your dashboard!

## 📂 Project Structure

- `src/index.ts` - The core MCP Server definition and tool implementations.
- `src/agentRunner.ts` - The Gemini API logic that processes prompts, selects tools, executes them, and emits live SSE logs.
- `src/webServer.ts` - The Express server serving the `/api/agent/run` endpoint and the raw HTML/CSS/JS for the dashboard.
- `demo-agent.mjs` - A CLI demo script to run the agent headlessly.

## 🛠️ Built With
- [Node.js](https://nodejs.org/) & [TypeScript](https://www.typescriptlang.org/)
- [@modelcontextprotocol/sdk](https://www.npmjs.com/package/@modelcontextprotocol/sdk)
- [@google/generative-ai](https://www.npmjs.com/package/@google/generative-ai) (Gemini SDK)
- [Express.js](https://expressjs.com/)
- [@profabric/web-components](https://www.npmjs.com/package/@profabric/web-components)
