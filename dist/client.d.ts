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
    [variable: string]: {
        type: string;
        value: string;
        [key: string]: unknown;
    } | undefined;
}
/** Raw SPARQL JSON results, as returned by the worlds API. */
export interface SparqlResult {
    head?: {
        vars?: string[];
        [key: string]: unknown;
    };
    results?: {
        bindings?: SparqlBinding[];
    };
}
export declare class WazooError extends Error {
    readonly status: number;
    readonly code?: string | undefined;
    constructor(message: string, status: number, code?: string | undefined);
}
export declare class WazooClient {
    readonly options: WazooClientOptions;
    private readonly fetchImpl;
    constructor(options: WazooClientOptions);
    /** The vocabulary the remember tool writes with. */
    static readonly VOCAB = "https://wazoo.dev/vocab#";
    /** Memory kinds the remember tool accepts. */
    static readonly MEMORY_KINDS: readonly ["decision", "preference", "person", "project", "finding", "correction"];
    /** Escape a literal for Turtle output. */
    static escapeTurtle(text: string): string;
    /**
     * Render one typed memory as a Turtle document. Corrections carry what they
     * supersede so readers can trace the retraction.
     */
    static memoryTurtle(kind: string, statement: string, supersedes?: string): string;
    private request;
    /** Hybrid keyword/vector search over the world's memory. */
    search(query: string, topK?: number): Promise<SearchResult[]>;
    /** Run a SPARQL 1.1 SELECT query against the world's graph. */
    sparql(query: string): Promise<SparqlResult>;
    /** Import RDF (or ndjson/text chunks) into the world. Payload posted as JSON {data, contentType}. */
    importTurtle(turtle: string, contentType?: string): Promise<{
        quads: number;
        chunks: number;
    }>;
    /**
     * Rebuild the search index. Keyword search returns nothing after an import
     * until this runs (verified product quirk, 2026-10-28).
     */
    reindex(): Promise<void>;
}
