import { describe, expect, test } from "bun:test";
import type { ToolExecuteResult } from "@meetopenbot/plugin-sdk";
import plugin from "../src/index.js";

/** FakeCtx is a tool context that serves canned responses and records the last URL. */
type FakeCtx = ReturnType<typeof ctxWith>;

/** out narrows a tool result to the object form. */
function out(result: ToolExecuteResult | string): ToolExecuteResult {
  return typeof result === "string" ? { output: result } : result;
}

function ctxWith(
  config: Record<string, unknown>,
  responses: Array<{ status: number; body: unknown }>,
) {
  let call = 0;
  return {
    lastUrl: "",
    agentId: "agent-1",
    channelId: "ch",
    threadId: "th",
    runId: "run",
    toolCallId: "tc",
    abortSignal: undefined,
    storage: {} as never,
    host: {} as never,
    publicBaseUrl: "",
    config,
    state: {} as never,
    emit: (async () => {}) as never,
    fetches: () => responses,
    next: async () => {
      const r = responses[Math.min(call++, responses.length - 1)]!;
      return new Response(
        typeof r.body === "string" ? r.body : JSON.stringify(r.body),
        {
          status: r.status,
          headers: { "Content-Type": "application/json" },
        },
      );
    },
  };
}

// Route every client fetch through the canned responses.
const withFetch = (ctx: FakeCtx) => {
  const orig = globalThis.fetch;
  globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
    ctx.lastUrl = `${init?.method} ${String(url)}`;
    return ctx.next();
  }) as typeof fetch;
  return () => (globalThis.fetch = orig);
};

describe("wazoo plugin", () => {
  test("exposes the five tools with schemas", () => {
    expect(Object.keys(plugin.tools ?? {}).sort()).toEqual([
      "import_turtle",
      "reindex_world",
      "remember",
      "run_sparql",
      "search_world",
    ]);
    // worldToken/worldId are optional: the connection path provisions instead.
    expect("required" in (plugin.configSchema ?? {})).toBe(false);
    expect(plugin.connection).toMatchObject({
      id: "wazoo",
      kind: "apiKey",
      scope: "workspace",
    });
    expect(plugin.configSchema?.properties.worldToken?.format).toBe("password");
    // The host assigns the id from the npm package name.
    expect("id" in plugin).toBe(false);
  });

  test("search_world renders ranked text results", async () => {
    const ctx = ctxWith({ worldToken: "wzw_t", worldId: "w_1" }, [
      {
        status: 200,
        body: {
          results: [
            {
              score: 0.91,
              content: "Ethan manages Wazoo",
              subject: "https://demo.wazoo.dev/ethan",
            },
            { score: 0.42, content: "Jeff likes plugins" },
          ],
        },
      },
    ]);
    const restore = withFetch(ctx);
    const result = await plugin.tools!.search_world.execute!(
      { query: "managers" },
      ctx,
    );
    restore();
    expect(result).toMatchObject({ success: true });
    expect(out(result).output).toContain(
      "1. Ethan manages Wazoo [https://demo.wazoo.dev/ethan] (score 0.910)",
    );
  });

  test("search_world reports empty results gracefully", async () => {
    const ctx = ctxWith({ worldToken: "wzw_t", worldId: "w_1" }, [
      { status: 200, body: { results: [] } },
    ]);
    const restore = withFetch(ctx);
    const result = await plugin.tools!.search_world.execute!(
      { query: "nothing" },
      ctx,
    );
    restore();
    expect(out(result).output).toBe("No matches.");
  });

  test("run_sparql renders bindings as rows", async () => {
    const ctx = ctxWith({ worldToken: "wzw_t", worldId: "w_1" }, [
      {
        status: 200,
        body: {
          head: { vars: ["project", "manager"] },
          results: {
            bindings: [
              {
                project: { type: "uri", value: "wz:wazoo" },
                manager: { type: "literal", value: "Ethan" },
              },
            ],
          },
        },
      },
    ]);
    const restore = withFetch(ctx);
    const result = await plugin.tools!.run_sparql.execute!(
      {
        query:
          "SELECT ?project ?manager WHERE { ?project wz:managedBy ?manager }",
      },
      ctx,
    );
    restore();
    expect(out(result).output).toBe("{ project: wz:wazoo, manager: Ethan }");
  });

  test("run_sparql surfaces engine errors as failures", async () => {
    const ctx = ctxWith({ worldToken: "wzw_t", worldId: "w_1" }, [
      {
        status: 400,
        body: { error: { code: "SPARQL_PARSE", message: "Parse error" } },
      },
    ]);
    const restore = withFetch(ctx);
    const result = await plugin.tools!.run_sparql.execute!(
      { query: "NOT VALID" },
      ctx,
    );
    restore();
    expect(out(result).success).toBe(false);
    expect(out(result).output).toContain("SPARQL_PARSE");
  });

  test("import_turtle imports and reindexes in order", async () => {
    const ctx = ctxWith({ worldToken: "wzw_t", worldId: "w_1" }, [
      { status: 200, body: { quads: 12, chunks: 4 } },
      { status: 200, body: null },
    ]);
    const restore = withFetch(ctx);
    const result = await plugin.tools!.import_turtle.execute!(
      { turtle: '<wz:a> <wz:b> "c" .' },
      ctx,
    );
    restore();
    expect(ctx.lastUrl).toContain("/reindex");
    expect(out(result).output).toContain("Imported 12 quads (4 chunks)");
  });

  test("missing config produces a friendly failure", async () => {
    const ctx = ctxWith({}, []);
    const restore = withFetch(ctx);
    const result = await plugin.tools!.search_world.execute!(
      { query: "x" },
      ctx,
    );
    restore();
    expect(out(result).success).toBe(false);
    expect(out(result).output).toContain("AGENT.md");
  });
});

describe("wazoo remember tool", () => {
  test("saves a typed memory as turtle and reindexes", async () => {
    const ctx = ctxWith({ worldToken: "wzw_t", worldId: "w_1" }, [
      { status: 200, body: { quads: 2, chunks: 1 } },
      { status: 200, body: null },
    ]);
    let sentTurtle = "";
    const orig = globalThis.fetch;
    globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes("/import"))
        sentTurtle = JSON.parse(String(init?.body)).data;
      ctx.lastUrl = `${init?.method} ${String(url)}`;
      return ctx.next();
    }) as typeof fetch;
    const result = await plugin.tools!.remember.execute!(
      { kind: "decision", statement: "Ethan ships wazoo on Tuesdays" },
      ctx,
    );
    globalThis.fetch = orig;
    expect(result).toMatchObject({ success: true });
    expect(sentTurtle).toContain("a wz:decision");
    expect(sentTurtle).toContain(
      'wz:statement "Ethan ships wazoo on Tuesdays"',
    );
    expect(sentTurtle).toContain("wz:recordedAt");
    expect(ctx.lastUrl).toContain("/reindex");
  });

  test("correction carries the superseded statement", async () => {
    const ctx = ctxWith({ worldToken: "wzw_t", worldId: "w_1" }, [
      { status: 200, body: { quads: 3, chunks: 0 } },
      { status: 200, body: null },
    ]);
    let sentTurtle = "";
    const orig = globalThis.fetch;
    globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes("/import"))
        sentTurtle = JSON.parse(String(init?.body)).data;
      return ctx.next();
    }) as typeof fetch;
    const result = await plugin.tools!.remember.execute!(
      {
        kind: "correction",
        statement: "The demo world lives on data.wazoo.dev",
        supersedes: "The demo world lives on localhost",
      },
      ctx,
    );
    globalThis.fetch = orig;
    expect(out(result).output).toContain("supersedes");
    expect(sentTurtle).toContain(
      'wz:supersedesStatement "The demo world lives on localhost"',
    );
  });

  test("rejects unknown kinds", async () => {
    const ctx = ctxWith({ worldToken: "wzw_t", worldId: "w_1" }, []);
    const result = await plugin.tools!.remember.execute!(
      { kind: "vibe", statement: "x" },
      ctx,
    );
    expect(out(result).success).toBe(false);
    expect(out(result).output).toContain("Unknown memory kind");
  });

  test("refuses statements that look like secrets", async () => {
    const ctx = ctxWith({ worldToken: "wzw_t", worldId: "w_1" }, []);
    const result = await plugin.tools!.remember.execute!(
      { kind: "finding", statement: "the platform token is wzp_abc123def456" },
      ctx,
    );
    expect(out(result).success).toBe(false);
    expect(out(result).output).toContain("Refused");
  });

  test("escapes quotes and newlines in statements", async () => {
    const ctx = ctxWith({ worldToken: "wzw_t", worldId: "w_1" }, [
      { status: 200, body: { quads: 2, chunks: 0 } },
      { status: 200, body: null },
    ]);
    let sentTurtle = "";
    const orig = globalThis.fetch;
    globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes("/import"))
        sentTurtle = JSON.parse(String(init?.body)).data;
      return ctx.next();
    }) as typeof fetch;
    await plugin.tools!.remember.execute!(
      { kind: "preference", statement: 'say "ship it" then\ncontinue' },
      ctx,
    );
    globalThis.fetch = orig;
    expect(sentTurtle).toContain('\\"ship it\\"');
    expect(sentTurtle).toContain("\\ncontinue");
  });
});
