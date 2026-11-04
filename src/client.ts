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

  /** The vocabulary the remember tool writes with. */
  static readonly VOCAB = 'https://wazoo.dev/vocab#';

  /** Memory kinds the remember tool accepts. */
  static readonly MEMORY_KINDS = ['decision', 'preference', 'person', 'project', 'finding', 'correction'] as const;

  /** Escape a literal for Turtle output. */
  static escapeTurtle(text: string): string {
    return text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '').replace(/\t/g, ' ');
  }

  /**
   * Render one typed memory as a Turtle document. Corrections carry what they
   * supersede so readers can trace the retraction.
   */
  static memoryTurtle(kind: string, statement: string, supersedes?: string): string {
    const v = WazooClient.VOCAB;
    const now = new Date().toISOString();
    const lines = [
      `@prefix wz: <${v}> .`,
      `@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .`,
      `[] a wz:${kind} ;`,
      `  wz:statement "${WazooClient.escapeTurtle(statement)}" ;`,
      `  wz:recordedAt "${now}"^^xsd:dateTime .`,
    ];
    if (supersedes) {
      lines.splice(3, 0, `  wz:supersedesStatement "${WazooClient.escapeTurtle(supersedes)}" ;`);
    }
    return lines.join('\n') + '\n';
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

  /** Import RDF (or ndjson/text chunks) into the world. Payload posted as JSON {data, contentType}. */
  async importTurtle(turtle: string, contentType = 'text/turtle'): Promise<{ quads: number; chunks: number }> {
    const data = await this.request(`/worlds/${this.options.worldId}/import`, { data: turtle, contentType });
    const payload = ((data as { imported?: { quads?: number; chunks?: number } })?.imported ?? data ?? {}) as {
      quads?: number;
      chunks?: number;
    };
    return { quads: payload.quads ?? 0, chunks: payload.chunks ?? 0 };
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
