import * as readline from 'node:readline';
import { generateDemoDataset } from '../core/demoData.js';
import { handleMcpPayload } from './handler.js';

export interface StdioMcpOptions {
  demo?: boolean;
  endpoint?: string;
  token?: string;
  fetchFn?: typeof fetch;
}

/**
 * Runs a newline-delimited JSON-RPC 2.0 MCP server over stdin/stdout.
 * - In `--demo` mode: executes locally against the seeded 40-seat Acme Demo org.
 * - In remote mode: bridges each JSON-RPC message to `POST <endpoint>/mcp`.
 */
export async function runStdioMcpServer(options: StdioMcpOptions): Promise<void> {
  const fetchFn = options.fetchFn ?? fetch;
  const demoDataset = options.demo ? await generateDemoDataset() : null;

  if (!options.demo && (!options.endpoint || !options.token)) {
    throw new Error('MCP stdio mode requires either --demo OR both --endpoint and --token');
  }

  const targetUrl = options.endpoint
    ? `${options.endpoint.replace(/\/+$/, '')}/mcp`
    : '';

  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      process.stdout.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error: invalid JSON' },
        })}\n`,
      );
      continue;
    }

    if (demoDataset) {
      const response = handleMcpPayload(parsed, {
        team: demoDataset.team,
        seats: demoDataset.seats,
        usage: demoDataset.usage,
        now: demoDataset.now,
      });
      if (response !== null) {
        process.stdout.write(`${JSON.stringify(response)}\n`);
      }
      continue;
    }

    try {
      const res = await fetchFn(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${options.token}`,
        },
        body: JSON.stringify(parsed),
      });

      if (res.status === 202 || res.status === 204) {
        continue;
      }

      const text = await res.text();
      if (!res.ok) {
        const id =
          parsed !== null && typeof parsed === 'object' && 'id' in parsed
            ? (parsed as { id?: string | number | null }).id ?? null
            : null;
        process.stdout.write(
          `${JSON.stringify({
            jsonrpc: '2.0',
            id,
            error: {
              code: -32000,
              message: `Remote MCP HTTP ${res.status}: ${text.slice(0, 200)}`,
            },
          })}\n`,
        );
        continue;
      }

      if (text.trim().length > 0) {
        process.stdout.write(`${text.trim()}\n`);
      }
    } catch (err) {
      const id =
        parsed !== null && typeof parsed === 'object' && 'id' in parsed
          ? (parsed as { id?: string | number | null }).id ?? null
          : null;
      process.stdout.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32000,
            message: err instanceof Error ? err.message : String(err),
          },
        })}\n`,
      );
    }
  }
}
