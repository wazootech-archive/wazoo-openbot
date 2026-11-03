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
    /** Import Turtle (or any RDF serialization the API accepts) into the world. */
    async importTurtle(turtle, contentType = 'text/turtle') {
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
        const data = (await res.json());
        return { quads: data.quads ?? 0, chunks: data.chunks ?? 0 };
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
