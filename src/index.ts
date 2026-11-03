/**
 * Wazoo memory plugin for OpenBot.
 *
 * Gives any OpenBot agent three tools backed by a hosted Wazoo world:
 * search_world (hybrid keyword/vector search), run_sparql (SPARQL 1.1 SELECT
 * against the world's graph), and import_turtle (ingest RDF, then reindex).
 *
 * Configuration comes from the agent's AGENT.md plugin ref:
 *
 *   plugins:
 *     - id: wazoo
 *       config:
 *         worldToken: wzw_...
 *         worldId: w_...
 *         baseUrl: https://data.wazoo.dev   # optional
 */
import { definePlugin, type PluginModule, type ToolExecuteContext, type ToolExecuteResult } from '@meetopenbot/plugin-sdk';
import { WazooClient, WazooError, type SparqlResult } from './client.js';

function clientFrom(ctx: ToolExecuteContext): WazooClient {
  const config = ctx.config ?? {};
  const token = (config.worldToken as string | undefined) ?? '';
  const worldId = (config.worldId as string | undefined) ?? '';
  const baseUrl = (config.baseUrl as string | undefined) ?? 'https://data.wazoo.dev';
  if (!token || !worldId) {
    throw new WazooError(
      "Missing plugin config: set 'worldToken' and 'worldId' in this agent's AGENT.md plugin config.",
      401,
      'CONFIG_MISSING',
    );
  }
  return new WazooClient({ baseUrl, token, worldId });
}

function fail(error: unknown): ToolExecuteResult {
  const message = error instanceof WazooError ? `Wazoo ${error.status}${error.code ? ` ${error.code}` : ''}: ${error.message}` : String(error);
  return { output: message, success: false };
}

function renderSparql(result: SparqlResult): string {
  const bindings = result?.results?.bindings ?? [];
  const vars = result?.head?.vars ?? [];
  if (bindings.length === 0) return 'No rows.';
  const lines = bindings.map((b) =>
    `{ ${vars
      .filter((v) => b[v])
      .map((v) => `${v}: ${b[v]!.value}`)
      .join(', ')} }`,
  );
  return lines.join('\n');
}

export default definePlugin({
  id: 'wazoo',
  name: 'Wazoo',
  description:
    'Persistent world-model memory for your agent: hybrid search, SPARQL queries, and RDF import against a hosted Wazoo world (wazoo.dev).',
  configSchema: {
    type: 'object',
    properties: {
      worldToken: {
        type: 'string',
        description: 'A wzw_ world token minted from the Wazoo control plane.',
        format: 'password',
      },
      worldId: {
        type: 'string',
        description: 'The target world id (wz_...).',
      },
      baseUrl: {
        type: 'string',
        description: 'Hosted worlds endpoint. Defaults to https://data.wazoo.dev.',
        default: 'https://data.wazoo.dev',
      },
    },
    required: ['worldToken', 'worldId'],
  },
  tools: {
    search_world: {
      description:
        'Search the agent’s Wazoo world memory (hybrid keyword + vector where embeddings are configured). Use for facts, preferences, and past events.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Natural-language search query.' },
          topK: { type: 'integer', description: 'Max results to return (default 5, max 25).', minimum: 1, maximum: 25 },
        },
        required: ['query'],
      },
      async execute(args, ctx) {
        try {
          const { query, topK } = args as { query: string; topK?: number };
          const results = await clientFrom(ctx).search(query, topK ?? 5);
          if (results.length === 0) return { output: 'No matches.', success: true };
          return {
            output: results
              .map((r, i) => `${i + 1}. ${r.content ?? JSON.stringify(r)}${r.subject ? ` [${r.subject}]` : ''}${typeof r.score === 'number' ? ` (score ${r.score.toFixed(3)})` : ''}`)
              .join('\n'),
            success: true,
          };
        } catch (error) {
          return fail(error);
        }
      },
    },
    run_sparql: {
      description:
        'Run a SPARQL 1.1 SELECT query against the agent’s Wazoo world graph. Use for structured questions: lists, relations, counts.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'A SPARQL SELECT query.' },
        },
        required: ['query'],
      },
      async execute(args, ctx) {
        try {
          const { query } = args as { query: string };
          const result = await clientFrom(ctx).sparql(query);
          return { output: renderSparql(result), success: true };
        } catch (error) {
          return fail(error);
        }
      },
    },
    import_turtle: {
      description:
        'Import RDF/Turtle into the agent’s Wazoo world, then rebuild the search index. Use to save new facts the agent learns.',
      inputSchema: {
        type: 'object',
        properties: {
          turtle: { type: 'string', description: 'Turtle document content.' },
        },
        required: ['turtle'],
      },
      async execute(args, ctx) {
        try {
          const { turtle } = args as { turtle: string };
          const client = clientFrom(ctx);
          const imported = await client.importTurtle(turtle);
          await client.reindex();
          return {
            output: `Imported ${imported.quads} quads (${imported.chunks} chunks); index rebuilt.`,
            success: true,
          };
        } catch (error) {
          return fail(error);
        }
      },
    },
    reindex_world: {
      description: 'Rebuild the Wazoo world search index. Rarely needed; import_turtle already reindexes.',
      inputSchema: { type: 'object', properties: {} },
      async execute(_args, ctx) {
        try {
          await clientFrom(ctx).reindex();
          return { output: 'Index rebuilt.', success: true };
        } catch (error) {
          return fail(error);
        }
      },
    },
  },
}) satisfies PluginModule;
