/**
 * One-click setup: resolve a world token from the plugin connection.
 *
 * Priority:
 *  1. Explicit AGENT.md config (worldToken + worldId) — bring your own world.
 *  2. A previously provisioned world, cached in workspace storage variables.
 *  3. Self-provision: create a world and a world token through the control
 *     plane using the plugin connection's platform key (wzp_), then cache both.
 */
import type { ToolExecuteContext } from "@meetopenbot/plugin-sdk";
import { WazooClient } from "./client.js";
import { provisionWorld } from "./control-plane.js";

export { provisionWorld } from "./control-plane.js";

/**
 * HostExtras are fields some hosts add to the tool context beyond the SDK's
 * ToolExecuteContext type.
 */
interface HostExtras {
  /** The plugin connection, when the host passes it to tools. */
  connection?: { kind?: string; apiKey?: string };
  /** Environment variables the host exposes to tools. */
  env?: Record<string, string>;
}

/**
 * resolveClient builds a client from config, cached provisioning, or one-click
 * provisioning. Returns null (never throws) when there is genuinely nothing to
 * go on, so the tool can render a friendly setup message.
 */
export async function resolveClient(
  ctx: ToolExecuteContext,
): Promise<WazooClient | null> {
  const config = ctx.config ?? {};
  const baseUrl =
    (config.baseUrl as string | undefined) ?? "https://data.wazoo.dev";

  if (config.worldToken && config.worldId) {
    return new WazooClient({
      baseUrl,
      token: config.worldToken as string,
      worldId: config.worldId as string,
    });
  }

  const extras = ctx as ToolExecuteContext & HostExtras;
  const key =
    extras.connection?.apiKey || extras.env?.WAZOO_PLATFORM_TOKEN || undefined;
  if (!key) return null;

  const provisioned = await provisionWorld(ctx, key);
  return new WazooClient({
    baseUrl,
    token: provisioned.worldToken,
    worldId: provisioned.worldId,
  });
}

/** setupMessage tells the user how to connect Wazoo when nothing is set up. */
export function setupMessage(): string {
  return (
    "Wazoo is not set up for this agent yet. Two options: (1) one-click — connect a Wazoo platform token " +
    "(wzp_) through this agent's connection prompt, or set WAZOO_PLATFORM_TOKEN; a world and token are " +
    "provisioned automatically on first use. (2) bring your own world — set worldToken (wzw_) and worldId " +
    "in this agent's AGENT.md plugin config."
  );
}
