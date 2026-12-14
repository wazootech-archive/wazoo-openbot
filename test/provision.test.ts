import { describe, expect, test } from "bun:test";
import type { ToolExecuteContext } from "@meetopenbot/plugin-sdk";
import type { WazooClient as Client } from "../src/client.js";

/** TestCtx is a tool context with the host extras tests set, and the stored variables. */
type TestCtx = ToolExecuteContext & {
  connection?: { kind: string; apiKey: string };
  env?: Record<string, string>;
  vars: () => Record<string, string>;
};

// Route all global fetches through a scripted queue.
function makeWorld(
  fetches: Array<{ url: RegExp; status: number; body: unknown }>,
) {
  let call = 0;
  const log: string[] = [];
  const orig = globalThis.fetch;
  globalThis.fetch = (async (
    url: string | URL | Request,
    init?: RequestInit,
  ) => {
    const f = fetches[Math.min(call, fetches.length - 1)];
    call++;
    log.push(`${init?.method} ${String(url)}`);
    if (f && f.url.test(String(url))) {
      return new Response(
        typeof f.body === "string" ? f.body : JSON.stringify(f.body),
        {
          status: f.status,
          headers: { "Content-Type": "application/json" },
        },
      );
    }
    return new Response(
      JSON.stringify({
        error: { code: "UNEXPECTED", message: `unexpected ${url}` },
      }),
      { status: 500 },
    );
  }) as typeof fetch;
  return {
    log,
    restore: () => (globalThis.fetch = orig),
    remaining: () => fetches.length - call,
  };
}

function storageCtx(
  config: Record<string, unknown>,
  existing: Record<string, string> = {},
): TestCtx {
  const vars: Record<string, string> = { ...existing };
  return {
    agentId: "agent-1",
    config,
    env: {},
    connection: undefined,
    storage: {
      getVariables: async () => {
        const out: Record<string, string | { value: string; secret: boolean }> =
          {};
        for (const [k, v] of Object.entries(vars)) out[k] = v;
        return out;
      },
      createVariable: async (args: {
        key: string;
        value: string;
        secret?: boolean;
      }) => {
        vars[args.key] = args.value;
      },
    },
    vars: () => vars,
  } as unknown as TestCtx;
}

const { resolveClient, setupMessage } = await import("../src/provision.js");
const { WazooClient } = await import("../src/client.js");

describe("one-click provisioning", () => {
  test("explicit config wins over everything", async () => {
    const world = makeWorld([]);
    const ctx = storageCtx({ worldToken: "wzw_own", worldId: "w_own" });
    const client = await resolveClient(ctx);
    world.restore();
    expect(client).toBeInstanceOf(WazooClient);
    expect((client as Client).options).toMatchObject({
      token: "wzw_own",
      worldId: "w_own",
    });
    expect(world.remaining()).toBe(0);
  });

  test("provisions a world and token when a platform key is present", async () => {
    const world = makeWorld([
      {
        url: /\/v1\/worlds$/,
        status: 200,
        body: { world: { id: "w_new", displayName: "OpenBot agent-1" } },
      },
      {
        url: /\/auth\/tokens$/,
        status: 200,
        body: { token: { token: "wzw_minted", name: "openbot-agent-1" } },
      },
    ]);
    const ctx = storageCtx({});
    ctx.connection = { kind: "apiKey", apiKey: "wzp_platform" };
    const client = await resolveClient(ctx);
    world.restore();
    expect(world.log).toEqual([
      "POST https://api.wazoo.dev/v1/worlds",
      "POST https://api.wazoo.dev/v1/worlds/w_new/auth/tokens",
    ]);
    expect((client as Client).options).toMatchObject({
      token: "wzw_minted",
      worldId: "w_new",
    });
    expect(ctx.vars()).toMatchObject({
      wazoo_world_id: "w_new",
      wazoo_world_token: "wzw_minted",
    });
  });

  test("reuses the cached provisioned world on later calls", async () => {
    const world = makeWorld([]);
    const ctx = storageCtx(
      {},
      { wazoo_world_id: "w_cached", wazoo_world_token: "wzw_cached" },
    );
    ctx.connection = { kind: "apiKey", apiKey: "wzp_platform" };
    const client = await resolveClient(ctx);
    world.restore();
    expect((client as Client).options).toMatchObject({
      token: "wzw_cached",
      worldId: "w_cached",
    });
    expect(world.remaining()).toBe(0);
  });

  test("falls back to WAZOO_PLATFORM_TOKEN env var", async () => {
    const world = makeWorld([
      { url: /\/v1\/worlds$/, status: 200, body: { world: { id: "w_env" } } },
      {
        url: /\/auth\/tokens$/,
        status: 200,
        body: { token: { token: "wzw_env" } },
      },
    ]);
    const ctx = storageCtx({});
    ctx.env = { WAZOO_PLATFORM_TOKEN: "wzp_env" };
    const client = await resolveClient(ctx);
    world.restore();
    expect((client as Client).options).toMatchObject({
      token: "wzw_env",
      worldId: "w_env",
    });
  });

  test("returns null with a friendly message when nothing is configured", async () => {
    const ctx = storageCtx({});
    const client = await resolveClient(ctx);
    expect(client).toBeNull();
    expect(setupMessage()).toContain("one-click");
    expect(setupMessage()).toContain("wzw_");
  });

  test("provisioning failure surfaces as an error, not a silent world", async () => {
    const world = makeWorld([
      {
        url: /\/v1\/worlds$/,
        status: 403,
        body: { error: { code: "FORBIDDEN", message: "no" } },
      },
    ]);
    const ctx = storageCtx({});
    ctx.connection = { kind: "apiKey", apiKey: "wzp_bad" };
    try {
      await resolveClient(ctx);
      throw new Error("should have thrown");
    } catch (e) {
      expect(String(e)).toContain("403");
    } finally {
      world.restore();
    }
  });
});
