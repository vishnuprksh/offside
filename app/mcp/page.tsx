/*
## Objective
Explain how to connect to the Vercel-hosted MCP endpoint and the optional local server.

## Changelog
| # | date | details | reasoning | reference |
|---|---|---|---|---|
| 1 | 2026-10-31 | Added a user-facing guide for setup, supported tools, and data requirements. | Help users configure MCP clients without exposing database credentials or implying a hosted endpoint exists. | MCP MVP |
| 2 | 2026-10-31 | Reframed the guide around the intended Vercel-hosted deployment while distinguishing the working local transport from the endpoint still to be implemented. | Avoid giving users a nonfunctional hosted URL or asking them to place database credentials in their client. | Vercel hosting plan |
| 3 | 2026-10-31 | Added hosted Streamable HTTP endpoint setup and bearer-token guidance. | Provide an actionable ChatGPT connection path while retaining server-side database credentials. | Vercel MCP endpoint |
| 4 | 2026-10-31 | Clarified ChatGPT custom MCP availability and read-only tool permissions. | Set expectations for account/workspace access and the capabilities exposed by this server. | OpenAI Help Center |
| 5 | 2026-10-31 | Updated hosted setup for public, unauthenticated MCP access. | Remove obsolete token setup instructions and warn that anyone with the URL can invoke tools. | User request |

## Results/Takeaways
The hosted endpoint is public at `/api/mcp` and requires no token. The database URL remains server-side.
*/

const tools = [
  {
    name: "get_manager",
    detail: "Get public manager details, gameweek squad, captaincy, bank, team value, transfer history, and chips already played. Defaults to the current gameweek. Remaining chips and free transfers are unavailable from public endpoints.",
    source: "Fantasy Premier League API",
  },
  {
    name: "search_player_market",
    detail: "Search available or doubtful players by name, position, or maximum price, then rank by a chosen gameweek's forecast or the next upcoming one. Optionally filter by the minimum probability of scoring more than 5 points (requires a gameweek).",
    source: "Offside PostgreSQL database",
  },
  {
    name: "get_player_profile",
    detail: "Look up a player by FPL player ID or name, including current stats, availability/news, and model predictions.",
    source: "Offside PostgreSQL database",
  },
  {
    name: "compare_players",
    detail: "Compare two to five players by ID across current stats and model predictions.",
    source: "Offside PostgreSQL database",
  },
  {
    name: "get_fixture_difficulty",
    detail: "Get latest-season fixture matchups with kickoff, win probabilities, expected goals, scores, and completion status. Optionally filter by team ID or gameweek.",
    source: "Offside PostgreSQL database",
  },
  {
    name: "get_training_data",
    detail: "Fetch a paginated subset of fpl.training_data. Filter by player ID, gameweek, season (for example 2026/27), and whether rows are future fixtures. Filters combine with AND. Rows contain historical outcomes/statistics, rolling and all-time features, expected goals, position indicators, and player/team/kickoff metadata. Page size defaults to 100 and is capped at 500; use offset to paginate.",
    source: "Offside PostgreSQL database",
  },
  {
    name: "get_feature_importance",
    detail: "Fetch a paginated subset of the model feature-importance table for inspecting which training features contribute most to predictions.",
    source: "Offside PostgreSQL database",
  },
  {
    name: "get_best_eleven",
    detail: "Fetch a paginated subset of the saved weekly best-eleven selections in fpl.best_eleven, ordered by season and gameweek (newest first). Page size defaults to 100 and is capped at 500; use offset to paginate.",
    source: "Offside PostgreSQL database",
  },
  {
    name: "get_oracle_best_eleven",
    detail: "Fetch a paginated subset of the fpl.oracle_best_eleven table with its raw columns. Page size defaults to 100 and is capped at 500; use offset to paginate.",
    source: "Offside PostgreSQL database",
  },
  {
    name: "get_player_fixtures",
    detail: "Review played match history and remaining scheduled fixtures for a positive FPL player ID, including opponent/team details, actual stats where available, win probability, expected goals, scores, and completion status.",
    source: "Offside PostgreSQL database",
  },
];

export default function McpPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-10 md:py-14">
      <header className="max-w-3xl border-b border-[var(--border)] pb-8">
        <p className="text-sm font-semibold uppercase text-[var(--accent)]">Vercel-hosted integration</p>
        <h1 className="mt-3 text-4xl font-black tracking-tight md:text-5xl">Connect Offside with MCP</h1>
        <p className="mt-4 max-w-2xl text-lg leading-7 text-[var(--muted)]">
          Connect ChatGPT or another compatible client to Offside&apos;s read-only tools over HTTPS. The hosted MCP endpoint runs on Vercel and keeps database access on the server.
        </p>
      </header>

      <section className="grid gap-10 border-b border-[var(--border)] py-8 md:grid-cols-[minmax(0,1fr)_minmax(260px,0.7fr)]">
        <div>
          <h2 className="text-2xl font-bold">Connect ChatGPT</h2>
          <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
            After deploying this branch to Vercel and setting DATABASE_URL if you want database-backed tools, add <code className="text-[var(--text)]">https://YOUR-DOMAIN/api/mcp</code> as a custom MCP server in ChatGPT. Replace <code className="text-[var(--text)]">YOUR-DOMAIN</code> with the production domain assigned to this Offside deployment. A hosted connection does not require cloning this repository or running a local process. Custom MCP availability depends on your ChatGPT plan and workspace permissions; check OpenAI&apos;s current help guidance or ask your workspace admin if you do not see the option.
          </p>
          <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
            Set <code className="text-[var(--text)]">DATABASE_URL</code> in Vercel Project Settings → Environment Variables if you want database-backed tools, then redeploy. No MCP token or client authentication is required. Never put <code className="text-[var(--text)]">DATABASE_URL</code> in ChatGPT; it stays in Vercel.
          </p>
          <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
          </p>
          <ol className="mt-5 list-inside list-decimal space-y-2 text-sm leading-6 text-[var(--muted)]">
            <li>Deploy the branch to a Vercel Preview or Production environment. Configure <code className="text-[var(--text)]">DATABASE_URL</code> in Vercel if you want database-backed tools.</li>
            <li>In ChatGPT on the web, go to Plugins → Add custom MCP server (if this option is available for your plan and workspace).</li>
            <li>Enter a name such as Offside and the HTTPS endpoint above. No authentication is required.</li>
            <li>Review the connection warning, create the plugin, and inspect the available read-only tools.</li>
            <li>Start a new chat, select Offside, and try: <span className="text-[var(--text)]">&quot;Look up FPL manager team 123456 and summarize their current team.&quot;</span></li>
          </ol>
          <h2 className="mt-8 text-xl font-bold">Optional: run locally</h2>
          <ol className="mt-5 space-y-5 text-sm leading-6 text-[var(--muted)]">
            <li>
              <span className="font-semibold text-[var(--text)]">1. Install the project dependencies.</span>
              <pre className="mt-2 overflow-x-auto rounded-md border border-[var(--border)] bg-black/20 p-3 text-[var(--text)]"><code>npm install</code></pre>
            </li>
            <li>
              <span className="font-semibold text-[var(--text)]">2. Configure your MCP client to start the server.</span>
              <p className="mt-1">Set the working directory to this repository and use the following command:</p>
              <pre className="mt-2 overflow-x-auto rounded-md border border-[var(--border)] bg-black/20 p-3 text-[var(--text)]"><code>npm run mcp</code></pre>
              <p className="mt-2">The client launches the process over stdio and discovers its tools automatically. The exact configuration file depends on your MCP client.</p>
            </li>
            <li>
              <span className="font-semibold text-[var(--text)]">3. Provide the database connection when using database tools.</span>
              <p className="mt-1">For this local server only, set <code className="text-[var(--text)]">DATABASE_URL</code> in the MCP server process environment. Use a secret/environment setting, not a committed config file.</p>
            </li>
          </ol>
        </div>

        <aside className="self-start border-l-2 border-[var(--accent2)] pl-5">
          <h2 className="text-lg font-bold">Server configuration</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
            The endpoint is public, unauthenticated, and uses stateless Streamable HTTP at <code className="text-[var(--text)]">/api/mcp</code>. Anyone who knows the URL can call its tools.
          </p>
          <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
            Because there is no authentication, anyone who discovers the endpoint can invoke its read-only tools and trigger upstream FPL/database requests. Keep <code className="text-[var(--text)]">DATABASE_URL</code> configured only as a Vercel secret. Team IDs are supplied by the client; only use IDs whose information you are authorized to access.
          </p>
        </aside>
      </section>

      <section className="border-b border-[var(--border)] py-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-2xl font-bold">Available tools</h2>
          <p className="text-sm text-[var(--muted)]">Read-only · public endpoint</p>
        </div>
        <dl className="mt-5 divide-y divide-[var(--border)]">
          {tools.map((tool) => (
            <div key={tool.name} className="grid gap-1 py-4 sm:grid-cols-[220px_minmax(0,1fr)] sm:gap-6">
              <dt className="font-mono text-sm font-semibold text-[var(--accent)]">{tool.name}</dt>
              <dd>
                <p className="text-sm leading-6">{tool.detail}</p>
                <p className="mt-1 text-xs text-[var(--muted)]">Data source: {tool.source}</p>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="grid gap-6 py-8 md:grid-cols-2">
        <div>
          <h2 className="text-xl font-bold">What MCP does</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
            MCP is a connection standard. Your AI client starts the Offside server, sees the available tools, and can call them to retrieve structured FPL data. The AI uses those results to form its response; MCP does not provide an AI model itself.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold">Hosting model</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
            The website and MCP route can deploy together on Vercel. The route uses stateless Streamable HTTP so requests do not depend on in-memory session affinity. The local stdio command remains available for development. Market and fixture tools need PostgreSQL; manager and picks tools use the public FPL API.
          </p>
        </div>
      </section>
    </main>
  );
}
