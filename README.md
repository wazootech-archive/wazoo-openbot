# @wazootech/openbot

A [Wazoo](https://wazoo.dev) memory plugin for [OpenBot](https://docs.getopenbot.com). Gives any OpenBot agent a persistent world-model memory: hybrid search, SPARQL queries, and RDF import against a hosted Wazoo world.

## Tools

| Tool | What it does |
| --- | --- |
| `search_world` | Hybrid keyword + vector search over the world's memory (vector arm active when embeddings are configured on the world). |
| `run_sparql` | SPARQL 1.1 SELECT against the world's graph. Structured questions: lists, relations, counts. |
| `import_turtle` | Import RDF/Turtle, then rebuild the search index automatically. |
| `remember` | Save one typed memory (decision, preference, person, project, finding, correction) with automatic reindexing, secret rejection, and correction support. |
| `reindex_world` | Rebuild the search index on demand. |

Beyond the passive tools, the plugin supports **memory teammate mode**: one
standing rule in each agent's instructions makes every agent in the workspace
read from and write to the same world proactively. See
[examples/memory-teammate.md](examples/memory-teammate.md).

## Install

Drop the compiled plugin into the agent's plugins folder, then reference it in the agent's `AGENT.md`:

```yaml
plugins:
  - id: wazoo
    config:
      worldToken: wzw_...   # minted from the Wazoo control plane
      worldId: w_...        # the target world
      baseUrl: https://data.wazoo.dev   # optional; this is the default
```

Or depend on it as a package once published:

```
npm install @wazootech/openbot
```

## Building from source

```
bun install
bun run build   # tsc -> dist/
bun test
```

The plugin's only runtime network dependency is the [worlds REST API](https://docs.wazoo.dev) (hosted at `data.wazoo.dev`); there are no runtime npm dependencies beyond the OpenBot plugin SDK types.

## A note on search behavior

Keyword search matches literal values, not predicate names: searching `manages` finds nothing while `Ethan` finds triples whose object is "Ethan". For structural questions ("who manages X", list everything of a type), prefer `run_sparql`. Forgetting to reindex after an import is a classic empty-search trap; `import_turtle` reindexes for you.

## License

Apache-2.0
