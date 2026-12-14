/**
 * Self-provisioning: create a world and a world token through the Wazoo
 * control plane with a platform key (wzp_), then cache both in workspace
 * storage variables.
 */
import type { ToolExecuteContext } from "@meetopenbot/plugin-sdk";
import { WazooError } from "./errors.js";

/** VAR_WORLD_ID is the storage variable that caches the provisioned world id. */
export const VAR_WORLD_ID = "wazoo_world_id";
/** VAR_WORLD_TOKEN is the storage variable that caches the provisioned token. */
export const VAR_WORLD_TOKEN = "wazoo_world_token";

const CONTROL_PLANE = "https://api.wazoo.dev";

/** ProvisionedWorld is a world the plugin created, with its token. */
export interface ProvisionedWorld {
  worldId: string;
  worldToken: string;
}

/** StoredVariable is a storage variable, as a bare value or with its secret flag. */
type StoredVariable = string | { value: string; secret: boolean };

/** In-flight provisioning memo, keyed by agent, so parallel tool calls share one world. */
const inFlight = new Map<string, Promise<ProvisionedWorld>>();

async function controlPost(
  key: string,
  path: string,
  body: unknown,
): Promise<unknown> {
  const res = await fetch(`${CONTROL_PLANE}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const step = path.endsWith("/auth/tokens")
      ? "World token minting"
      : "World provisioning";
    throw new WazooError(
      `${step} failed: ${res.status} ${res.statusText}`,
      res.status,
    );
  }
  return res.json();
}

/** readStorageVars reads workspace storage variables as plain strings. */
export async function readStorageVars(
  ctx: ToolExecuteContext,
): Promise<Record<string, string>> {
  const vars = (await ctx.storage.getVariables()) as Record<
    string,
    StoredVariable
  >;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) {
    out[k] = typeof v === "string" ? v : v?.value;
  }
  return out;
}

async function createWorld(
  ctx: ToolExecuteContext,
  platformKey: string,
): Promise<ProvisionedWorld> {
  // Re-check storage: a parallel call may have finished while we were queued.
  const cached = await readStorageVars(ctx);
  if (cached[VAR_WORLD_ID] && cached[VAR_WORLD_TOKEN]) {
    return {
      worldId: cached[VAR_WORLD_ID],
      worldToken: cached[VAR_WORLD_TOKEN],
    };
  }
  const created = (await controlPost(platformKey, "/v1/worlds", {
    world: { displayName: `OpenBot ${ctx.agentId}`, region: "auto" },
  })) as { world?: { id?: string } };
  const worldId = created?.world?.id;
  if (!worldId) {
    throw new WazooError("World provisioning returned no world id.", 500);
  }
  const safeAgent =
    ctx.agentId.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 40) || "agent";
  const minted = (await controlPost(
    platformKey,
    `/v1/worlds/${worldId}/auth/tokens`,
    { name: `openbot-${safeAgent}` },
  )) as { token?: { token?: string } };
  const worldToken = minted?.token?.token;
  if (!worldToken) {
    throw new WazooError("World token minting returned no secret.", 500);
  }
  await ctx.storage.createVariable({ key: VAR_WORLD_ID, value: worldId });
  await ctx.storage.createVariable({
    key: VAR_WORLD_TOKEN,
    value: worldToken,
    secret: true,
  });
  return { worldId, worldToken };
}

/** provisionWorld creates (or reuses) this agent's world and world token. */
export async function provisionWorld(
  ctx: ToolExecuteContext,
  platformKey: string,
): Promise<ProvisionedWorld> {
  // Another call may be provisioning right now; share its promise.
  const existing = inFlight.get(ctx.agentId);
  if (existing) return existing;
  const task = createWorld(ctx, platformKey);
  inFlight.set(ctx.agentId, task);
  try {
    return await task;
  } finally {
    inFlight.delete(ctx.agentId);
  }
}
