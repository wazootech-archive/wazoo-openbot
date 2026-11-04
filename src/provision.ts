/**
 * One-click setup: resolve a world token from the plugin connection.
 *
 * Priority:
 *  1. Explicit AGENT.md config (worldToken + worldId) — bring your own world.
 *  2. A previously provisioned world, cached in workspace storage variables.
 *  3. Self-provision: create a world and a world token through the control
 *     plane using the plugin connection's platform key (wzp_), then cache both.
 */
import type { ToolExecuteContext, ToolExecuteResult } from '@meetopenbot/plugin-sdk';
import { WazooClient, WazooError } from './client.js';

const VAR_WORLD_ID = 'wazoo_world_id';
const VAR_WORLD_TOKEN = 'wazoo_world_token';

const CONTROL_PLANE = 'https://api.wazoo.dev';

interface ProvisionedWorld {
  worldId: string;
  worldToken: string;
}

/** In-flight provisioning memo, keyed by agent, so parallel tool calls share one world. */
const inFlight = new Map<string, Promise<ProvisionedWorld>>();

async function controlFetch(key: string, path: string, init: RequestInit): Promise<Response> {
  const res = await fetch(`${CONTROL_PLANE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  return res;
}

async function readStorageVars(ctx: ToolExecuteContext): Promise<Record<string, string>> {
  const vars = (await ctx.storage.getVariables()) as Record<string, string | { value: string; secret: boolean }>;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) {
    out[k] = typeof v === 'string' ? v : v?.value;
  }
  return out;
}

export async function provisionWorld(ctx: ToolExecuteContext, platformKey: string): Promise<ProvisionedWorld> {
  const safeAgent = ctx.agentId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || 'agent';

  // Another call may be provisioning right now; share its promise.
  const existing = inFlight.get(ctx.agentId);
  if (existing) return existing;

  const task = (async (): Promise<ProvisionedWorld> => {
    // Re-check storage: a parallel call may have finished while we were queued.
    const cached = await readStorageVars(ctx);
    if (cached[VAR_WORLD_ID] && cached[VAR_WORLD_TOKEN]) {
      return { worldId: cached[VAR_WORLD_ID], worldToken: cached[VAR_WORLD_TOKEN] };
    }

    const createRes = await controlFetch(platformKey, '/v1/worlds', {
      method: 'POST',
      body: JSON.stringify({ world: { displayName: `OpenBot ${ctx.agentId}`, region: 'auto' } }),
    });
    if (!createRes.ok) {
      throw new WazooError(`World provisioning failed: ${createRes.status} ${createRes.statusText}`, createRes.status);
    }
    const created = (await createRes.json()) as { world?: { id?: string } };
    const worldId = created?.world?.id;
    if (!worldId) throw new WazooError('World provisioning returned no world id.', 500);

    const tokenRes = await controlFetch(platformKey, `/v1/worlds/${worldId}/auth/tokens`, {
      method: 'POST',
      body: JSON.stringify({ name: `openbot-${safeAgent}` }),
    });
    if (!tokenRes.ok) {
      throw new WazooError(`World token minting failed: ${tokenRes.status} ${tokenRes.statusText}`, tokenRes.status);
    }
    const minted = (await tokenRes.json()) as { token?: { token?: string } };
    const worldToken = minted?.token?.token;
    if (!worldToken) throw new WazooError('World token minting returned no secret.', 500);

    await ctx.storage.createVariable({ key: VAR_WORLD_ID, value: worldId });
    await ctx.storage.createVariable({ key: VAR_WORLD_TOKEN, value: worldToken, secret: true });
    return { worldId, worldToken };
  })();

  inFlight.set(ctx.agentId, task);
  try {
    return await task;
  } finally {
    inFlight.delete(ctx.agentId);
  }
}

/**
 * Resolve a client from config, cached provisioning, or one-click provisioning.
 * Returns null (never throws) when there is genuinely nothing to go on, so the
 * tool can render a friendly setup message.
 */
export async function resolveClient(ctx: ToolExecuteContext): Promise<WazooClient | null> {
  const config = ctx.config ?? {};
  const baseUrl = (config.baseUrl as string | undefined) ?? 'https://data.wazoo.dev';

  if (config.worldToken && config.worldId) {
    return new WazooClient({ baseUrl, token: config.worldToken as string, worldId: config.worldId as string });
  }

  const platformKey = (ctx as { connection?: { kind?: string; apiKey?: string } }).connection?.apiKey;
  const env = (ctx as { env?: Record<string, string> }).env ?? {};
  const key = platformKey || env.WAZOO_PLATFORM_TOKEN || undefined;

  if (key) {
    const provisioned = await provisionWorld(ctx, key);
    return new WazooClient({ baseUrl, token: provisioned.worldToken, worldId: provisioned.worldId });
  }

  return null;
}

export function setupMessage(): string {
  return (
    'Wazoo is not set up for this agent yet. Two options: (1) one-click — connect a Wazoo platform token ' +
    '(wzp_) through this agent\'s connection prompt, or set WAZOO_PLATFORM_TOKEN; a world and token are ' +
    'provisioned automatically on first use. (2) bring your own world — set worldToken (wzw_) and worldId ' +
    'in this agent\'s AGENT.md plugin config.'
  );
}

export function toSetupFailure(): ToolExecuteResult {
  return { output: setupMessage(), success: false };
}
