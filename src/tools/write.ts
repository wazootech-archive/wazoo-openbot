import type { ToolDefinition } from "@meetopenbot/plugin-sdk";
import { MEMORY_KINDS, isMemoryKind, memoryTurtle } from "../memory.js";
import { looksLikeSecret } from "../secrets.js";
import { clientFrom, fail } from "./shared.js";

/** ImportArgs are the import_turtle tool's arguments. */
interface ImportArgs {
  turtle: string;
}

/** RememberArgs are the remember tool's arguments. */
interface RememberArgs {
  kind: string;
  statement: string;
  /** For corrections: the outdated statement this one replaces. */
  supersedes?: string;
}

/** importTurtle is the import_turtle tool. */
export const importTurtle: ToolDefinition = {
  description:
    "Import RDF/Turtle into the agent’s Wazoo world, then rebuild the search index. Use to save new facts the agent learns.",
  inputSchema: {
    type: "object",
    properties: {
      turtle: { type: "string", description: "Turtle document content." },
    },
    required: ["turtle"],
  },
  async execute(args, ctx) {
    try {
      const { turtle } = args as ImportArgs;
      const client = await clientFrom(ctx);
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
};

/** remember is the remember tool: one typed memory, reindexed. */
export const remember: ToolDefinition = {
  description:
    "Save one memory to the agent’s Wazoo world, filed by kind: decision, preference, person, project, finding, or correction. " +
    "Save only what was stated (never an inferred preference); never save secrets. For a correction, pass supersedes with the statement it replaces.",
  inputSchema: {
    type: "object",
    properties: {
      kind: {
        type: "string",
        description: "What kind of memory this is.",
        enum: [...MEMORY_KINDS],
      },
      statement: {
        type: "string",
        description: "The fact to keep, one sentence.",
      },
      supersedes: {
        type: "string",
        description: "For corrections: the outdated statement this replaces.",
      },
    },
    required: ["kind", "statement"],
  },
  async execute(args, ctx) {
    try {
      const { kind, statement, supersedes } = args as RememberArgs;
      if (!isMemoryKind(kind)) {
        return {
          output: `Unknown memory kind '${kind}'. Use one of: ${MEMORY_KINDS.join(", ")}.`,
          success: false,
        };
      }
      if (
        looksLikeSecret(statement) ||
        (supersedes && looksLikeSecret(supersedes))
      ) {
        return {
          output:
            "Refused: this looks like a secret (token, key, or credential). Secrets are never stored in the world.",
          success: false,
        };
      }
      const client = await clientFrom(ctx);
      const turtle = memoryTurtle(kind, statement, supersedes);
      const imported = await client.importTurtle(turtle);
      await client.reindex();
      const note = supersedes ? " (supersedes the earlier statement)" : "";
      return {
        output: `Kept as ${kind}${note}: ${imported.quads} quad(s) imported, index rebuilt.`,
        success: true,
      };
    } catch (error) {
      return fail(error);
    }
  },
};
