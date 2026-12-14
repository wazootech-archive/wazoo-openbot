/**
 * Wazoo memory plugin for OpenBot.
 *
 * Gives any OpenBot agent five tools backed by a hosted Wazoo world:
 * search_world (hybrid keyword/vector search), run_sparql (SPARQL 1.1 SELECT
 * against the world's graph), import_turtle (ingest RDF, then reindex),
 * remember (one typed memory) and reindex_world.
 *
 * Configuration comes from the agent's AGENT.md plugin ref:
 *
 *   plugins:
 *     - id: "@wazootech/openbot"
 *       config:
 *         worldToken: wzw_...
 *         worldId: w_...
 *         baseUrl: https://data.wazoo.dev   # optional
 */
import { definePlugin, type PluginModule } from "@meetopenbot/plugin-sdk";
import { reindexWorld, runSparql, searchWorld } from "./tools/read.js";
import { importTurtle, remember } from "./tools/write.js";

export { looksLikeSecret } from "./secrets.js";

/**
 * plugin is the Wazoo plugin: a workspace connection, config schema and five
 * tools. It sets no `id`: the host names it after the npm package,
 * `@wazootech/openbot`.
 */
export const plugin = definePlugin({
  name: "Wazoo",
  description:
    "Persistent world-model memory for your agent: hybrid search, SPARQL queries, and RDF import against a hosted Wazoo world (wazoo.dev).",
  connection: {
    id: "wazoo",
    kind: "apiKey",
    scope: "workspace",
    label: "Wazoo platform token (wzp_)",
    docsUrl: "https://docs.wazoo.dev/console/tokens",
  },
  configSchema: {
    type: "object",
    properties: {
      worldToken: {
        type: "string",
        description: "A wzw_ world token minted from the Wazoo control plane.",
        format: "password",
      },
      worldId: {
        type: "string",
        description: "The target world id (wz_...).",
      },
      baseUrl: {
        type: "string",
        description:
          "Hosted worlds endpoint. Defaults to https://data.wazoo.dev.",
        default: "https://data.wazoo.dev",
      },
    },
  },
  tools: {
    search_world: searchWorld,
    run_sparql: runSparql,
    import_turtle: importTurtle,
    remember,
    reindex_world: reindexWorld,
  },
}) satisfies PluginModule;

export default plugin;
