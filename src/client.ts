/**
 * Thin client for the Wazoo worlds REST API (data.wazoo.dev).
 *
 * Endpoint shapes verified live against https://data.wazoo.dev/openapi.json
 * (2026-11-03). All paths are root-level: POST /worlds/{worldId}/search,
 * POST /worlds/{worldId}/sparql, POST /worlds/{worldId}/import,
 * POST /worlds/{worldId}/reindex.
 */
import { WazooError } from "./errors.js";
import type {
  ImportCounts,
  SearchResult,
  SparqlResult,
  WazooClientOptions,
} from "./types.js";

// Kept for callers that import these from the client module.
export { WazooError } from "./errors.js";
export type {
  ImportCounts,
  SearchResult,
  SparqlBinding,
  SparqlResult,
  WazooClientOptions,
} from "./types.js";

/** ErrorPayload is the JSON body the worlds API sends with a failure. */
interface ErrorPayload {
  error?: { code?: string; message?: string };
}

/** WazooClient calls one world's search, SPARQL, import and reindex routes. */
export class WazooClient {
  private readonly fetchImpl: typeof fetch;
  constructor(readonly options: WazooClientOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private url(route: string): string {
    const base = this.options.baseUrl.replace(/\/+$/, "");
    return `${base}/worlds/${this.options.worldId}/${route}`;
  }

  private async request(route: string, body: unknown): Promise<unknown> {
    const res = await this.fetchImpl(this.url(route), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.options.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      let code: string | undefined;
      let message = `${res.status} ${res.statusText}`;
      try {
        const payload = (await res.json()) as ErrorPayload;
        code = payload?.error?.code;
        if (payload?.error?.message) message = payload.error.message;
      } catch {
        // non-JSON error body; keep the status line
      }
      throw new WazooError(message, res.status, code);
    }
    return res.json();
  }

  /** search runs a hybrid keyword/vector search over the world's memory. */
  async search(query: string, topK = 5): Promise<SearchResult[]> {
    const data = await this.request("search", { query, topK });
    const results = (data as { results?: SearchResult[] })?.results;
    return Array.isArray(results) ? results : [];
  }

  /** sparql runs a SPARQL 1.1 SELECT query against the world's graph. */
  async sparql(query: string): Promise<SparqlResult> {
    const data = await this.request("sparql", { query });
    return (data ?? {}) as SparqlResult;
  }

  /** importTurtle imports RDF into the world, posted as JSON {data, contentType}. */
  async importTurtle(
    turtle: string,
    contentType = "text/turtle",
  ): Promise<ImportCounts> {
    const data = await this.request("import", { data: turtle, contentType });
    const wrapped = data as { imported?: Partial<ImportCounts> } | null;
    const payload = (wrapped?.imported ?? data ?? {}) as Partial<ImportCounts>;
    return { quads: payload.quads ?? 0, chunks: payload.chunks ?? 0 };
  }

  /**
   * reindex rebuilds the search index. Keyword search returns nothing after
   * an import until this runs (verified product quirk, 2026-10-28).
   */
  async reindex(): Promise<void> {
    const res = await this.fetchImpl(this.url("reindex"), {
      method: "POST",
      headers: { Authorization: `Bearer ${this.options.token}` },
    });
    if (!res.ok) {
      throw new WazooError(`${res.status} ${res.statusText}`, res.status);
    }
  }
}
