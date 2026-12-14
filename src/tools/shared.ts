import type {
  ToolExecuteContext,
  ToolExecuteResult,
} from "@meetopenbot/plugin-sdk";
import type { WazooClient } from "../client.js";
import { WazooError } from "../errors.js";
import { resolveClient, setupMessage } from "../provision.js";
import type { SearchResult, SparqlResult } from "../types.js";

/** clientFrom resolves the tool's client, or throws a setup error. */
export async function clientFrom(
  ctx: ToolExecuteContext,
): Promise<WazooClient> {
  const client = await resolveClient(ctx);
  if (!client) {
    throw new WazooError(setupMessage(), 401, "CONFIG_MISSING");
  }
  return client;
}

/** fail turns an error into a failed tool result. */
export function fail(error: unknown): ToolExecuteResult {
  const message =
    error instanceof WazooError
      ? `Wazoo ${error.status}${error.code ? ` ${error.code}` : ""}: ${error.message}`
      : String(error);
  return { output: message, success: false };
}

/** renderSearch renders search hits as a numbered list. */
export function renderSearch(results: SearchResult[]): string {
  return results
    .map((r, i) => {
      const text = r.content ?? JSON.stringify(r);
      const subject = r.subject ? ` [${r.subject}]` : "";
      const score =
        typeof r.score === "number" ? ` (score ${r.score.toFixed(3)})` : "";
      return `${i + 1}. ${text}${subject}${score}`;
    })
    .join("\n");
}

/** renderSparql renders SPARQL rows one per line. */
export function renderSparql(result: SparqlResult): string {
  const bindings = result?.results?.bindings ?? [];
  const vars = result?.head?.vars ?? [];
  if (bindings.length === 0) return "No rows.";
  const lines = bindings.map((b) => {
    const cells = vars.flatMap((v) => {
      const term = b[v];
      return term ? [`${v}: ${term.value}`] : [];
    });
    return `{ ${cells.join(", ")} }`;
  });
  return lines.join("\n");
}
