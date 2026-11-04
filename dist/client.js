/**
 * Thin client for the Wazoo worlds REST API (data.wazoo.dev).
 *
 * Endpoint shapes verified live against https://data.wazoo.dev/openapi.json
 * (2026-11-03). All paths are root-level: POST /worlds/{worldId}/search,
 * POST /worlds/{worldId}/sparql, POST /worlds/{worldId}/import,
 * POST /worlds/{worldId}/reindex.
 */
export class WazooError extends Error {
    status;
    code;
    constructor(message, status, code) {
        super(message);
        this.status = status;
        this.code = code;
        this.name = 'WazooError';
    }
}
export class WazooClient {
    options;
    fetchImpl;
    constructor(options) {
        this.options = options;
        this.fetchImpl = options.fetchImpl ?? fetch;
    }
    /** The vocabulary the remember tool writes with. */
    static VOCAB = 'https://wazoo.dev/vocab#';
    /** Memory kinds the remember tool accepts. */
    static MEMORY_KINDS = ['decision', 'preference', 'person', 'project', 'finding', 'correction'];
    /** Escape a literal for Turtle output. */
    static escapeTurtle(text) {
        return text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '').replace(/\t/g, ' ');
    }
    /**
     * Render one typed memory as a Turtle document. Corrections carry what they
     * supersede so readers can trace the retraction.
     */
    static memoryTurtle(kind, statement, supersedes) {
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
    async request(path, body) {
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
            let code;
            let message = `${res.status} ${res.statusText}`;
            try {
                const payload = (await res.json());
                code = payload?.error?.code;
                if (payload?.error?.message)
                    message = payload.error.message;
            }
            catch {
                // non-JSON error body; keep the status line
            }
            throw new WazooError(message, res.status, code);
        }
        return res.json();
    }
    /** Hybrid keyword/vector search over the world's memory. */
    async search(query, topK = 5) {
        const data = await this.request(`/worlds/${this.options.worldId}/search`, { query, topK });
        const results = data?.results;
        return Array.isArray(results) ? results : [];
    }
    /** Run a SPARQL 1.1 SELECT query against the world's graph. */
    async sparql(query) {
        const data = await this.request(`/worlds/${this.options.worldId}/sparql`, { query });
        return (data ?? {});
    }
    /** Import RDF (or ndjson/text chunks) into the world. Payload posted as JSON {data, contentType}. */
    async importTurtle(turtle, contentType = 'text/turtle') {
        const data = await this.request(`/worlds/${this.options.worldId}/import`, { data: turtle, contentType });
        const payload = (data?.imported ?? data ?? {});
        return { quads: payload.quads ?? 0, chunks: payload.chunks ?? 0 };
    }
    /**
     * Rebuild the search index. Keyword search returns nothing after an import
     * until this runs (verified product quirk, 2026-10-28).
     */
    async reindex() {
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
