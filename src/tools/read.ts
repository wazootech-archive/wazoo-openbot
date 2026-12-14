import type { ToolDefinition } from "@meetopenbot/plugin-sdk";
import { clientFrom, fail, renderSearch, renderSparql } from "./shared.js";

/** SearchArgs are the search_world tool's arguments. */
interface SearchArgs {
  query: string;
  topK?: number;
}

/** QueryArgs are the run_sparql tool's arguments. */
interface QueryArgs {
  query: string;
}

/** searchWorld is the search_world tool. */
export const searchWorld: ToolDefinition = {
  description:
    "Search the agent’s Wazoo world memory (hybrid keyword + vector where embeddings are configured). Use for facts, preferences, and past events.",
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string", description: "Natural-language search query." },
      topK: {
        type: "integer",
        description: "Max results to return (default 5, max 25).",
        minimum: 1,
        maximum: 25,
      },
    },
    required: ["query"],
  },
  async execute(args, ctx) {
    try {
      const { query, topK } = args as SearchArgs;
      const results = await (await clientFrom(ctx)).search(query, topK ?? 5);
      if (results.length === 0) return { output: "No matches.", success: true };
      return { output: renderSearch(results), success: true };
    } catch (error) {
      return fail(error);
    }
  },
};

/** runSparql is the run_sparql tool. */
export const runSparql: ToolDefinition = {
  description:
    "Run a SPARQL 1.1 SELECT query against the agent’s Wazoo world graph. Use for structured questions: lists, relations, counts.",
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string", description: "A SPARQL SELECT query." },
    },
    required: ["query"],
  },
  async execute(args, ctx) {
    try {
      const { query } = args as QueryArgs;
      const result = await (await clientFrom(ctx)).sparql(query);
      return { output: renderSparql(result), success: true };
    } catch (error) {
      return fail(error);
    }
  },
};

/** reindexWorld is the reindex_world tool. */
export const reindexWorld: ToolDefinition = {
  description:
    "Rebuild the Wazoo world search index. Rarely needed; import_turtle and remember already reindex.",
  inputSchema: { type: "object", properties: {} },
  async execute(_args, ctx) {
    try {
      await (await clientFrom(ctx)).reindex();
      return { output: "Index rebuilt.", success: true };
    } catch (error) {
      return fail(error);
    }
  },
};
