/** WazooClientOptions says which world a WazooClient talks to, and how. */
export interface WazooClientOptions {
  /** Hosted worlds endpoint, e.g. https://data.wazoo.dev */
  baseUrl: string;
  /** A wzw_ world token (minted from the wazoo control plane). */
  token: string;
  /** Target world id (wz_...). */
  worldId: string;
  /** Replaces the global fetch, for tests. */
  fetchImpl?: typeof fetch;
}

/** SearchResult is one hit from a world's hybrid search. */
export interface SearchResult {
  score: number;
  id?: string;
  /** Literal text of the matched triple (the field keyword search matches). */
  content?: string;
  /** Subject IRI of the source triple. */
  subject?: string;
  predicate?: string;
  object?: unknown;
  /** Which search arm produced the score, such as keyword or vector. */
  scoreType?: string;
  [key: string]: unknown;
}

/** SparqlTerm is one bound value in a SPARQL JSON result row. */
export interface SparqlTerm {
  type: string;
  value: string;
  [key: string]: unknown;
}

/** SparqlBinding is one SPARQL JSON result row, keyed by variable name. */
export interface SparqlBinding {
  [variable: string]: SparqlTerm | undefined;
}

/** SparqlResult is raw SPARQL JSON results, as returned by the worlds API. */
export interface SparqlResult {
  head?: { vars?: string[]; [key: string]: unknown };
  results?: { bindings?: SparqlBinding[] };
}

/** ImportCounts says how much an import added to a world. */
export interface ImportCounts {
  quads: number;
  chunks: number;
}
