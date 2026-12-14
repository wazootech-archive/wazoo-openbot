# @wazootech/openbot

A [Wazoo](https://wazoo.dev) memory plugin for [OpenBot](https://docs.getopenbot.com). Gives any OpenBot agent a persistent world-model memory: hybrid search, SPARQL queries, and RDF import against a hosted Wazoo world.

## Tools

| Tool            | What it does                                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `search_world`  | Hybrid keyword + vector search over the world's memory (vector arm active when embeddings are configured on the world).                                 |
| `run_sparql`    | SPARQL 1.1 SELECT against the world's graph. Structured questions: lists, relations, counts.                                                            |
| `import_turtle` | Import RDF/Turtle, then rebuild the search index automatically.                                                                                         |
| `remember`      | Save one typed memory (decision, preference, person, project, finding, correction) with automatic reindexing, secret rejection, and correction support. |
| `reindex_world` | Rebuild the search index on demand.                                                                                                                     |

Beyond the passive tools, the plugin supports **memory teammate mode**: one
standing rule in each agent's instructions makes every agent in the workspace
read from and write to the same world proactively. See
[examples/memory-teammate.md](examples/memory-teammate.md).

## Install

> [!WARNING]
> Untested in OpenBot itself. The OpenBot runtime this plugin targets (0.11) is
> not public, and the only host on npm (`openbot` 0.6.1) predates the plugin
> SDK it uses. See [#3](https://github.com/wazootech/wazoo-openbot/issues/3).

Install the package with OpenBot's plugin installer, by its npm name,
`@wazootech/openbot`. The host names the plugin after the package, as with
OpenBot's own plugins such as `@meetopenbot/cloudflare`. Then reference it in
the agent's `AGENT.md`:

```yaml
plugins:
  - id: "@wazootech/openbot"
    config:
      worldToken: wzw_... # minted from the Wazoo control plane
      worldId: w_... # the target world
      baseUrl: https://data.wazoo.dev # optional; this is the default
```

The OpenBot plugin SDK needs `zod` as a peer dependency, which npm installs
unless your npm config sets `legacy-peer-deps`.

## Setup: bring a world, or one click

The config above, a world token and a world id, is the setup that works with
any host.

The plugin also declares a `wazoo` connection (a Wazoo platform token, `wzp_`).
Given that token, on first use it creates a world named after the agent, mints
a scoped `wzw_` token, and caches both in workspace storage. In the plugin SDK
(2.12), though, the host hands the connection and the `env` that would carry
`WAZOO_PLATFORM_TOKEN` only to an agent's `run`, not to tools. So on OpenBot
this one-click path may never see the token; use the config above.

Explicit config always wins over provisioning.

## Why this is cheap to run

Memory lives in the world, not in the context window. What rides along with
every turn is one standing rule (a few dozen tokens); everything else is
pulled on demand, as top-K search results or narrow SPARQL rows. Harnesses
that bundle a growing memory file into every prompt pay for the whole file on
every turn; here you pay for what you actually use.

## Building from source

Owner: EthanThatOneKid (see `.github/CODEOWNERS`).

```sh
bun install
bun run ci      # format check, lint, type check, tests
bun run build   # tsc -> dist/
```

The plugin's only runtime network dependency is the [worlds REST API](https://docs.wazoo.dev) (hosted at `data.wazoo.dev`); its only npm dependency is the OpenBot plugin SDK.

## A note on search behavior

Keyword search matches literal values, not predicate names: searching `manages` finds nothing while `Ethan` finds triples whose object is "Ethan". For structural questions ("who manages X", list everything of a type), prefer `run_sparql`. Forgetting to reindex after an import is a classic empty-search trap; `import_turtle` reindexes for you.

## License

Apache-2.0
