# Continuity Graph

**A memory with its history — and the evidence around it.** Continuity Graph stores dated decisions and preferences as a FalkorDB graph. Ask what changed; it follows the timeline. Ask for a fresh check; Bright Data SERP finds current public sources and saves them as evidence connected to that memory thread.

## Run locally

Requirements: Node.js 20+ and Docker.

1. Copy `.env.example` to `.env` and add your Bright Data and OpenAI API keys. Keep `.env` private; it is ignored by Git and Docker.
2. Start FalkorDB and the app:

   ```sh
   docker compose up --build
   ```

3. Open [http://localhost:3000](http://localhost:3000). FalkorDB Browser is available at [http://localhost:3001](http://localhost:3001).

For app hot reload, run `docker compose up -d falkordb`, then `npm install` and `npm run dev` in another terminal.

## Deploy

Deploy the repository as a Docker web service on Render (the included `render.yaml` is a starter blueprint), Railway, or another Docker host. Create a FalkorDB Cloud database and set `FALKORDB_URL` to its connection URL, then set `BRIGHTDATA_API_KEY` and `OPENAI_API_KEY` in the host's secret/environment settings. `OPENAI_MODEL` defaults to `gpt-6-luna`. Keep `FALKORDB_GRAPH=continuity` and `BRIGHTDATA_SERP_ZONE=serp_api1`, unless you use different names. The app serves its UI and JSON API from one service; port is supplied by the host through `PORT`.

The app works without either API key; memory retrieval still works and the UI uses a local summary. With keys configured, each ask can make one OpenAI Responses API call, and a checked live-web option makes one Bright Data SERP request. Both AI answers and live-web searches are capped at 30 per hour; memory writes are capped at 120 per hour per running service. Store keys only in server environment variables, never in browser code or a committed `.env` file. Matched memories and public search results are sent to OpenAI for answer synthesis when configured.

The included Render blueprint uses its free web-service plan. Free services can spin down after 15 minutes idle; a first visit may take about a minute to wake. Memory data remains in FalkorDB Cloud, separate from the app container's temporary filesystem. See [Render's free-instance limits](https://render.com/docs/free).

## Demo flow

1. Ask **“What changed about my remote-work preferences?”** to see the seeded timeline and `SUPERSEDED_BY` links.
2. Add a dated note under the same topic and leave **This updates an earlier view** enabled to connect it to the previous current view.
3. Ask a question again with **Check the live web** enabled. Search results are saved as `Evidence` nodes and connected to the memory thread with `CHECKED_AGAINST` edges.

Every new browser gets a separate demo graph partition identified by a random browser ID. This is a hackathon prototype without login or server-side authorization; do not store sensitive personal information or expose it publicly as a private memory service.

## Data model

- `(:Memory {ownerId, ownerToken, id, topic, topicKey, title, body, kind, occurredAt, current})`
- `(:Memory)-[:SUPERSEDED_BY {createdAt}]->(:Memory)` preserves how a view evolved.
- `(:Evidence {ownerId, id, query, title, url, snippet, capturedAt})`
- `(:Memory)-[:CHECKED_AGAINST {at}]->(:Evidence)` keeps web findings separate from a person's own memories.

The retrieval path is deterministic and source-aware; it does not claim that a web result caused a personal change of mind.

## Retrieval and scale

On first connection, Continuity creates a FalkorDB range index on `Memory.ownerId` and full-text indexes over each memory's workspace token, topic, title, and body. A question is reduced to meaningful terms, and the workspace token scopes the indexed candidate search before the app applies a deterministic term and recency rerank. It then retrieves only the linked `SUPERSEDED_BY` thread for the best topic. It does not load every memory into Node.js to rank it.

For the current personal-memory use case, Bright Data SERP results are the right amount of external data: five current public results on demand, linked to the active thread as `Evidence` nodes. A large Bright Data dataset is not required to make private-memory retrieval work. If the product becomes a career-decision assistant, a narrow, refreshed jobs dataset or company-reviews dataset would be useful as a separate evidence layer; ingest only the fields needed for a decision and keep that data distinct from user memories.
