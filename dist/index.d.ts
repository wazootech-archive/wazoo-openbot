/**
 * Wazoo memory plugin for OpenBot.
 *
 * Gives any OpenBot agent three tools backed by a hosted Wazoo world:
 * search_world (hybrid keyword/vector search), run_sparql (SPARQL 1.1 SELECT
 * against the world's graph), and import_turtle (ingest RDF, then reindex).
 *
 * Configuration comes from the agent's AGENT.md plugin ref:
 *
 *   plugins:
 *     - id: wazoo
 *       config:
 *         worldToken: wzw_...
 *         worldId: w_...
 *         baseUrl: https://data.wazoo.dev   # optional
 */
import { type ToolExecuteContext, type ToolExecuteResult } from '@meetopenbot/plugin-sdk';
export declare function looksLikeSecret(text: string): boolean;
declare const _default: {
    id: string;
    name: string;
    description: string;
    connection: {
        id: string;
        kind: "apiKey";
        scope: "workspace";
        label: string;
        docsUrl: string;
    };
    configSchema: {
        type: "object";
        properties: {
            worldToken: {
                type: "string";
                description: string;
                format: "password";
            };
            worldId: {
                type: "string";
                description: string;
            };
            baseUrl: {
                type: "string";
                description: string;
                default: string;
            };
        };
    };
    tools: {
        search_world: {
            description: string;
            inputSchema: {
                type: string;
                properties: {
                    query: {
                        type: string;
                        description: string;
                    };
                    topK: {
                        type: string;
                        description: string;
                        minimum: number;
                        maximum: number;
                    };
                };
                required: string[];
            };
            execute(args: unknown, ctx: ToolExecuteContext): Promise<ToolExecuteResult>;
        };
        run_sparql: {
            description: string;
            inputSchema: {
                type: string;
                properties: {
                    query: {
                        type: string;
                        description: string;
                    };
                };
                required: string[];
            };
            execute(args: unknown, ctx: ToolExecuteContext): Promise<ToolExecuteResult>;
        };
        import_turtle: {
            description: string;
            inputSchema: {
                type: string;
                properties: {
                    turtle: {
                        type: string;
                        description: string;
                    };
                };
                required: string[];
            };
            execute(args: unknown, ctx: ToolExecuteContext): Promise<ToolExecuteResult>;
        };
        remember: {
            description: string;
            inputSchema: {
                type: string;
                properties: {
                    kind: {
                        type: string;
                        description: string;
                        enum: string[];
                    };
                    statement: {
                        type: string;
                        description: string;
                    };
                    supersedes: {
                        type: string;
                        description: string;
                    };
                };
                required: string[];
            };
            execute(args: unknown, ctx: ToolExecuteContext): Promise<ToolExecuteResult>;
        };
        reindex_world: {
            description: string;
            inputSchema: {
                type: string;
                properties: {};
            };
            execute(_args: unknown, ctx: ToolExecuteContext): Promise<ToolExecuteResult>;
        };
    };
};
export default _default;
