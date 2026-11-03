/**
 * Thin client for the Wazoo worlds REST API (data.wazoo.dev).
 *
 * Endpoint shapes verified live against https://data.wazoo.dev/openapi.json
 * (2026-11-03). All paths are root-level: POST /worlds/{worldId}/search,
 * POST /worlds/{worldId}/sparql, POST /worlds/{worldId}/import,
 * POST /worlds/{worldId}/reindex.
 */

export interface WazooClientOptions {
  /** Hosted worlds endpoint, e.g. https://data.wazoo.dev */
  baseUrl: string;
  /** A wzw_ world token (minted from the wazoo control plane). */
  token: string;
  /** Target world id (wz_...). */
  worldId: string;
  fetchImpl?: typeof fetch;
}

export interface SearchResult {
  score: number;
  id?: string;
  /** Literal text of the matched triple (the field keyword search matches). */
  content?: string;
  /** Subject IRI of the source triple. */
  subject?: string;
  predicate?: string;
  object?: unknown;
  scoreType?: string;
  [key: string]: unknown;
}

export interface SparqlBinding {
  [variable: string]: { type: string; value: string; [key: string]: unknown } | undefined;
}

/** Raw SPARQL JSON results, as returned by the worlds API. */
export interface SparqlResult {
  head?: { vars?: string[]; [key: string]: unknown };
  results?: { bindings?: SparqlBinding[] };
}

export class WazooError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'WazooError';
  }
}

export class WazooClient {
  private readonly fetchImpl: typeof fetch;
  constructor(readonly options: WazooClientOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async request(path: string, body: unknown): Promise<unknown> {
    const base = this.options.baseUrl.replace(/\/+$/, '');
    const res = await this.fetchImpl(`${base}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.options.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      let code: string | undefined;
      let message = `${res.status} ${res.statusText}`;
      try {
        const payload = (await res.json()) as { error?: { code?: string; message?: string } };
        code = payload?.error?.code;
        if (payload?.error?.message) message = payload.error.message;
      } catch {
        // non-JSON error body; keep the status line
      }
      throw new WazooError(message, res.status, code);
    }
    return res.json();
  }

  /** Hybrid keyword/vector search over the world's memory. */
  async search(query: string, topK = 5): Promise<SearchResult[]> {
    const data = await this.request(`/worlds/${this.options.worldId}/search`, { query, topK });
    const results = (data as { results?: SearchResult[] })?.results;
    return Array.isArray(results) ? results : [];
  }

  /** Run a SPARQL 1.1 SELECT query against the world's graph. */
  async sparql(query: string): Promise<SparqlResult> {
    const data = await this.request(`/worlds/${this.options.worldId}/sparql`, { query });
    return (data ?? {}) as SparqlResult;
  }

  /** Import Turtle (or any RDF serialization the API accepts) into the world. */
  async importTurtle(turtle: string, contentType = 'text/turtle'): Promise<{ quads: number; chunks: number }> {
    const base = this.options.baseUrl.replace(/\/+$/, '');
    const res = await this.fetchImpl(`${base}/worlds/${this.options.worldId}/import`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.options.token}`,
        'Content-Type': contentType,
      },
      body: turtle,
    });
    if (!res.ok) {
      throw new WazooError(`${res.status} ${res.statusText}`, res.status);
    }
    const data = (await res.json()) as { quads?: number; chunks?: number };
    return { quads: data.quads ?? 0, chunks: data.chunks ?? 0 };
  }

  /**
   * Rebuild the search index. Keyword search returns nothing after an import
   * until this runs (verified product quirk, 2026-10-28).
   */
  async reindex(): Promise<void> {
    const base = this.options.baseUrl.replace(/\/+$/, '');
    const res = await this.fetchImpl(`${base}/worlds/${this.options.worldId}/reindex`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.options.token}` },
    });
    if (!res.ok) {
      throw new WazooError(`${res.status} ${res.statusText}`, res.status);
    }
  }
}
