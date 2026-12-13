import { ZodError } from 'zod';
import {
  MCP_TOOLS,
  UnknownMcpToolError,
  executeMcpTool,
  type McpToolContext,
} from './tools.js';

export const MCP_PROTOCOL_VERSION = '2025-03-26';
export const MCP_SERVER_INFO = {
  name: 'agentspend-ledger',
  version: '0.1.0',
};

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcSuccessResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result: unknown;
}

export interface JsonRpcErrorResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  error: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export type JsonRpcResponse = JsonRpcSuccessResponse | JsonRpcErrorResponse;

function makeError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcErrorResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: data !== undefined ? { code, message, data } : { code, message },
  };
}

function isObjectRecord(val: unknown): val is Record<string, unknown> {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

/**
 * Handles a single JSON-RPC 2.0 MCP message (read-only AgentSpend Ledger tools).
 * Returns `null` for JSON-RPC notifications (messages without an `id`).
 */
export function handleSingleMcpRequest(
  rawMessage: unknown,
  ctx: McpToolContext,
): JsonRpcResponse | null {
  if (!isObjectRecord(rawMessage)) {
    return makeError(null, -32600, 'Invalid Request: expected JSON-RPC object');
  }

  const jsonrpc = rawMessage['jsonrpc'];
  const method = rawMessage['method'];
  const hasId = Object.prototype.hasOwnProperty.call(rawMessage, 'id');
  const rawId = rawMessage['id'];
  const id: string | number | null =
    typeof rawId === 'string' || typeof rawId === 'number' || rawId === null ? rawId : null;

  if (jsonrpc !== '2.0' || typeof method !== 'string' || method.length === 0) {
    return makeError(id, -32600, 'Invalid Request: jsonrpc="2.0" and non-empty method required');
  }

  const params = isObjectRecord(rawMessage['params']) ? rawMessage['params'] : {};

  // JSON-RPC Notifications (no id) require no response
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return null;
  }

  if (method === 'initialize') {
    const requestedVersion =
      typeof params['protocolVersion'] === 'string' && params['protocolVersion'].length > 0
        ? params['protocolVersion']
        : MCP_PROTOCOL_VERSION;
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: requestedVersion,
        capabilities: {
          tools: {
            listChanged: false,
          },
        },
        serverInfo: MCP_SERVER_INFO,
      },
    };
  }

  if (method === 'ping') {
    return {
      jsonrpc: '2.0',
      id,
      result: {},
    };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        tools: MCP_TOOLS,
      },
    };
  }

  if (method === 'tools/call') {
    const toolName = params['name'];
    if (typeof toolName !== 'string' || toolName.length === 0) {
      return makeError(id, -32602, 'Invalid params: "name" must be a non-empty string');
    }
    const toolArgs = params['arguments'];

    try {
      const output = executeMcpTool(toolName, toolArgs, ctx);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(output, null, 2),
            },
          ],
          structuredContent: output,
          isError: false,
        },
      };
    } catch (err) {
      if (err instanceof UnknownMcpToolError) {
        return makeError(id, -32602, err.message);
      }
      if (err instanceof ZodError) {
        return makeError(id, -32602, 'Invalid tool arguments', err.issues);
      }
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: err instanceof Error ? err.message : String(err),
            },
          ],
          isError: true,
        },
      };
    }
  }

  if (!hasId) {
    return null;
  }
  return makeError(id, -32601, `Method not found: ${method}`);
}

/**
 * Handles either a single JSON-RPC 2.0 MCP message or a JSON-RPC batch array.
 */
export function handleMcpPayload(
  payload: unknown,
  ctx: McpToolContext,
): JsonRpcResponse | JsonRpcResponse[] | null {
  if (Array.isArray(payload)) {
    if (payload.length === 0) {
      return makeError(null, -32600, 'Invalid Request: empty JSON-RPC batch');
    }
    const responses: JsonRpcResponse[] = [];
    for (const item of payload) {
      const res = handleSingleMcpRequest(item, ctx);
      if (res !== null) {
        responses.push(res);
      }
    }
    return responses.length > 0 ? responses : null;
  }
  return handleSingleMcpRequest(payload, ctx);
}
