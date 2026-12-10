import { DurableObject } from "cloudflare:workers";
import { getMcpTool, MCP_INSTRUCTIONS, MCP_TOOLS } from "./tools";

export const MCP_PROTOCOL_VERSION = "2025-03-26";
const TOOL_CALL_TIMEOUT_MS = 30_000;

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

interface PendingCall {
  resolve: (value: { ok: boolean; result?: unknown; error?: string }) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface RelayCallResultMessage {
  type?: unknown;
  id?: unknown;
  ok?: unknown;
  result?: unknown;
  error?: unknown;
}

export interface SessionStatus {
  connected: boolean;
  connectedAt: number | null;
}

function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcResponse {
  return {
    jsonrpc: "2.0",
    id,
    error: data === undefined ? { code, message } : { code, message, data },
  };
}

function formatToolOutput(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2);
}

export class McpRelayRoom extends DurableObject<Env> {
  private pending = new Map<string, PendingCall>();
  private connectedAt: number | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private getActiveBrowserSocket(): WebSocket | null {
    const sockets = this.ctx.getWebSockets("browser");
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        return ws;
      }
    }
    return null;
  }

  private rejectAllPending(reason: string): void {
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.resolve({ ok: false, error: reason });
      this.pending.delete(id);
    }
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];

    for (const existing of this.ctx.getWebSockets("browser")) {
      try {
        existing.close(4000, "Replaced by newer Studio tab");
      } catch {
        // Ignore already-closed sockets.
      }
    }
    this.rejectAllPending("Studio WebSocket session replaced by a newer tab.");

    this.ctx.acceptWebSocket(server, ["browser"]);
    this.connectedAt = Date.now();
    server.serializeAttachment({ connectedAt: this.connectedAt });

    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(_ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return;
    if (message === "ping") return;

    let parsed: RelayCallResultMessage;
    try {
      parsed = JSON.parse(message) as RelayCallResultMessage;
    } catch {
      return;
    }

    if (parsed.type !== "mcp_result" || typeof parsed.id !== "string") return;

    const pending = this.pending.get(parsed.id);
    if (!pending) return;

    clearTimeout(pending.timer);
    this.pending.delete(parsed.id);
    pending.resolve({
      ok: Boolean(parsed.ok),
      result: parsed.result,
      error: typeof parsed.error === "string" ? parsed.error : undefined,
    });
  }

  override async webSocketClose(_ws: WebSocket, _code: number, reason: string): Promise<void> {
    if (this.ctx.getWebSockets("browser").length === 0) {
      this.connectedAt = null;
    }
    this.rejectAllPending(reason ? `Studio tab disconnected: ${reason}` : "Studio tab disconnected.");
  }

  override async webSocketError(_ws: WebSocket): Promise<void> {
    if (this.ctx.getWebSockets("browser").length === 0) {
      this.connectedAt = null;
    }
    this.rejectAllPending("Studio WebSocket connection encountered an error.");
  }

  async getSessionStatus(): Promise<SessionStatus> {
    const active = this.getActiveBrowserSocket();
    if (!active) {
      return { connected: false, connectedAt: null };
    }
    const attachment = active.deserializeAttachment() as { connectedAt?: number } | null;
    return {
      connected: true,
      connectedAt: this.connectedAt ?? attachment?.connectedAt ?? null,
    };
  }

  async handleMcpRequest(req: JsonRpcRequest): Promise<JsonRpcResponse | null> {
    const id = req.id === undefined ? null : req.id;

    // JSON-RPC notifications have no id (or are explicit notifications/*)
    if (req.method === "notifications/initialized" || (req.id === undefined && req.method.startsWith("notifications/"))) {
      return null;
    }

    if (req.method === "initialize") {
      const requestedVersion =
        typeof req.params?.protocolVersion === "string" ? req.params.protocolVersion : MCP_PROTOCOL_VERSION;
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: requestedVersion,
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: "ep133-studio-remote-mcp",
            version: "0.1.0",
          },
          instructions: MCP_INSTRUCTIONS,
        },
      };
    }

    if (req.method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }

    if (req.method === "tools/list") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: MCP_TOOLS,
        },
      };
    }

    if (req.method === "tools/call") {
      const toolName = typeof req.params?.name === "string" ? req.params.name : "";
      if (!toolName) {
        return jsonRpcError(id, -32602, "Missing required parameter: params.name");
      }

      if (!getMcpTool(toolName)) {
        return jsonRpcError(id, -32602, `Unknown tool: ${toolName}`);
      }

      const rawArgs = req.params?.arguments;
      const args =
        rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
          ? (rawArgs as Record<string, unknown>)
          : {};

      const ws = this.getActiveBrowserSocket();
      if (!ws) {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: "koko.133studio browser tab is not connected to this Remote MCP session. Open Studio in Chrome and enable Remote MCP in the MCP drawer.",
              },
            ],
            isError: true,
          },
        };
      }

      const callId = crypto.randomUUID();
      const callResponse = await new Promise<{ ok: boolean; result?: unknown; error?: string }>((resolve) => {
        const timer = setTimeout(() => {
          this.pending.delete(callId);
          resolve({
            ok: false,
            error: `Tool '${toolName}' timed out after ${TOOL_CALL_TIMEOUT_MS / 1000}s waiting for the browser Studio tab.`,
          });
        }, TOOL_CALL_TIMEOUT_MS);

        this.pending.set(callId, { resolve, timer });
        try {
          ws.send(JSON.stringify({ type: "mcp_call", id: callId, tool: toolName, args }));
        } catch (err) {
          clearTimeout(timer);
          this.pending.delete(callId);
          resolve({
            ok: false,
            error: err instanceof Error ? err.message : "Failed to send command to browser Studio tab.",
          });
        }
      });

      if (!callResponse.ok) {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: callResponse.error || `Tool '${toolName}' failed in browser Studio.`,
              },
            ],
            isError: true,
          },
        };
      }

      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: formatToolOutput(callResponse.result),
            },
          ],
        },
      };
    }

    return jsonRpcError(id, -32601, `Method not found: ${req.method}`);
  }
}
