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
import { definePlugin } from '@meetopenbot/plugin-sdk';
import { WazooClient, WazooError } from './client.js';
/** Patterns that indicate a statement carries a secret; remember refuses these. */
const SECRET_PATTERNS = [
    /\bwzp_[A-Za-z0-9_]+\b/, /\bwzw_[A-Za-z0-9_]+\b/, /\bsk-[A-Za-z0-9-]{8,}\b/,
    /\bgh[pousr]_[A-Za-z0-9]{20,}\b/, /\bbearer\s+[A-Za-z0-9._-]+\b/i,
    /\b(api[_-]?key|password|passwd|secret)\s*[:=]\s*\S+/i,
];
export function looksLikeSecret(text) {
    return SECRET_PATTERNS.some((re) => re.test(text));
}
function clientFrom(ctx) {
    const config = ctx.config ?? {};
    const token = config.worldToken ?? '';
    const worldId = config.worldId ?? '';
    const baseUrl = config.baseUrl ?? 'https://data.wazoo.dev';
    if (!token || !worldId) {
        throw new WazooError("Missing plugin config: set 'worldToken' and 'worldId' in this agent's AGENT.md plugin config.", 401, 'CONFIG_MISSING');
    }
    return new WazooClient({ baseUrl, token, worldId });
}
function fail(error) {
    const message = error instanceof WazooError ? `Wazoo ${error.status}${error.code ? ` ${error.code}` : ''}: ${error.message}` : String(error);
    return { output: message, success: false };
}
function renderSparql(result) {
    const bindings = result?.results?.bindings ?? [];
    const vars = result?.head?.vars ?? [];
    if (bindings.length === 0)
        return 'No rows.';
    const lines = bindings.map((b) => `{ ${vars
        .filter((v) => b[v])
        .map((v) => `${v}: ${b[v].value}`)
        .join(', ')} }`);
    return lines.join('\n');
}
export default definePlugin({
    id: 'wazoo',
    name: 'Wazoo',
    description: 'Persistent world-model memory for your agent: hybrid search, SPARQL queries, and RDF import against a hosted Wazoo world (wazoo.dev).',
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
            description: 'Search the agent’s Wazoo world memory (hybrid keyword + vector where embeddings are configured). Use for facts, preferences, and past events.',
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
                    const { query, topK } = args;
                    const results = await clientFrom(ctx).search(query, topK ?? 5);
                    if (results.length === 0)
                        return { output: 'No matches.', success: true };
                    return {
                        output: results
                            .map((r, i) => `${i + 1}. ${r.content ?? JSON.stringify(r)}${r.subject ? ` [${r.subject}]` : ''}${typeof r.score === 'number' ? ` (score ${r.score.toFixed(3)})` : ''}`)
                            .join('\n'),
                        success: true,
                    };
                }
                catch (error) {
                    return fail(error);
                }
            },
        },
        run_sparql: {
            description: 'Run a SPARQL 1.1 SELECT query against the agent’s Wazoo world graph. Use for structured questions: lists, relations, counts.',
            inputSchema: {
                type: 'object',
                properties: {
                    query: { type: 'string', description: 'A SPARQL SELECT query.' },
                },
                required: ['query'],
            },
            async execute(args, ctx) {
                try {
                    const { query } = args;
                    const result = await clientFrom(ctx).sparql(query);
                    return { output: renderSparql(result), success: true };
                }
                catch (error) {
                    return fail(error);
                }
            },
        },
        import_turtle: {
            description: 'Import RDF/Turtle into the agent’s Wazoo world, then rebuild the search index. Use to save new facts the agent learns.',
            inputSchema: {
                type: 'object',
                properties: {
                    turtle: { type: 'string', description: 'Turtle document content.' },
                },
                required: ['turtle'],
            },
            async execute(args, ctx) {
                try {
                    const { turtle } = args;
                    const client = clientFrom(ctx);
                    const imported = await client.importTurtle(turtle);
                    await client.reindex();
                    return {
                        output: `Imported ${imported.quads} quads (${imported.chunks} chunks); index rebuilt.`,
                        success: true,
                    };
                }
                catch (error) {
                    return fail(error);
                }
            },
        },
        remember: {
            description: 'Save one memory to the agent’s Wazoo world, filed by kind: decision, preference, person, project, finding, or correction. ' +
                'Save only what was stated (never an inferred preference); never save secrets. For a correction, pass supersedes with the statement it replaces.',
            inputSchema: {
                type: 'object',
                properties: {
                    kind: {
                        type: 'string',
                        description: 'What kind of memory this is.',
                        enum: ['decision', 'preference', 'person', 'project', 'finding', 'correction'],
                    },
                    statement: { type: 'string', description: 'The fact to keep, one sentence.' },
                    supersedes: {
                        type: 'string',
                        description: 'For corrections: the outdated statement this replaces.',
                    },
                },
                required: ['kind', 'statement'],
            },
            async execute(args, ctx) {
                try {
                    const { kind, statement, supersedes } = args;
                    if (!WazooClient.MEMORY_KINDS.includes(kind)) {
                        return { output: `Unknown memory kind '${kind}'. Use one of: ${WazooClient.MEMORY_KINDS.join(', ')}.`, success: false };
                    }
                    if (looksLikeSecret(statement) || (supersedes && looksLikeSecret(supersedes))) {
                        return { output: 'Refused: this looks like a secret (token, key, or credential). Secrets are never stored in the world.', success: false };
                    }
                    const client = clientFrom(ctx);
                    const turtle = WazooClient.memoryTurtle(kind, statement, supersedes);
                    const imported = await client.importTurtle(turtle);
                    await client.reindex();
                    return {
                        output: `Kept as ${kind}${supersedes ? ' (supersedes the earlier statement)' : ''}: ${imported.quads} quad(s) imported, index rebuilt.`,
                        success: true,
                    };
                }
                catch (error) {
                    return fail(error);
                }
            },
        },
        reindex_world: {
            description: 'Rebuild the Wazoo world search index. Rarely needed; import_turtle and remember already reindex.',
            inputSchema: { type: 'object', properties: {} },
            async execute(_args, ctx) {
                try {
                    await clientFrom(ctx).reindex();
                    return { output: 'Index rebuilt.', success: true };
                }
                catch (error) {
                    return fail(error);
                }
            },
        },
    },
});
