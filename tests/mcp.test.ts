import { describe, expect, it } from 'vitest';
import { generateDemoDataset } from '../src/core/demoData.js';
import {
  handleMcpPayload,
  handleSingleMcpRequest,
  type JsonRpcSuccessResponse,
} from '../src/mcp/handler.js';

describe('MCP read-only JSON-RPC 2.0 server', () => {
  it('handles initialize, notifications/initialized, ping, and tools/list with 5 read-only tools', async () => {
    const demo = await generateDemoDataset(new Date('2026-12-13T12:00:00Z'));
    const ctx = { team: demo.team, seats: demo.seats, usage: demo.usage, now: demo.now };

    const initRes = handleSingleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-03-26' },
      },
      ctx,
    ) as JsonRpcSuccessResponse;
    expect(initRes.id).toBe(1);
    expect((initRes.result as { serverInfo: { name: string } }).serverInfo.name).toBe(
      'agentspend-ledger',
    );

    const notifRes = handleSingleMcpRequest(
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      ctx,
    );
    expect(notifRes).toBeNull();

    const listRes = handleSingleMcpRequest(
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      ctx,
    ) as JsonRpcSuccessResponse;
    const tools = (
      listRes.result as {
        tools: Array<{ name: string; annotations: { readOnlyHint: boolean; destructiveHint: boolean } }>;
      }
    ).tools;
    expect(tools.map((t) => t.name)).toEqual([
      'top_users',
      'spend_by_model',
      'spend_by_project',
      'idle_seats',
      'seat_rightsizing',
    ]);
    for (const tool of tools) {
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.annotations.destructiveHint).toBe(false);
    }
  });

  it('executes all 5 read-only tools via tools/call and rejects unknown tools/methods cleanly', async () => {
    const demo = await generateDemoDataset(new Date('2026-12-13T12:00:00Z'));
    const ctx = { team: demo.team, seats: demo.seats, usage: demo.usage, now: demo.now };

    const toolCalls = [
      { id: 10, name: 'top_users', arguments: { days: 30, limit: 5 } },
      { id: 11, name: 'spend_by_model', arguments: { days: 30 } },
      { id: 12, name: 'spend_by_project', arguments: { days: 30 } },
      { id: 13, name: 'idle_seats', arguments: { idle_days: 14 } },
      { id: 14, name: 'seat_rightsizing', arguments: { days: 30, downgrade_threshold_usd: 35, idle_days: 14 } },
    ];

    const batchResponses = handleMcpPayload(
      toolCalls.map((tc) => ({
        jsonrpc: '2.0',
        id: tc.id,
        method: 'tools/call',
        params: { name: tc.name, arguments: tc.arguments },
      })),
      ctx,
    ) as JsonRpcSuccessResponse[];

    expect(batchResponses).toHaveLength(5);

    const topUsersOut = (
      batchResponses[0]!.result as { structuredContent: { users: unknown[]; basis: string } }
    ).structuredContent;
    expect(topUsersOut.basis).toBe('api_equivalent_estimate');
    expect(topUsersOut.users).toHaveLength(5);

    const modelsOut = (
      batchResponses[1]!.result as { structuredContent: { models: unknown[] } }
    ).structuredContent;
    expect(modelsOut.models.length).toBeGreaterThan(0);

    const projectsOut = (
      batchResponses[2]!.result as { structuredContent: { projects: unknown[] } }
    ).structuredContent;
    expect(projectsOut.projects.length).toBeGreaterThan(0);

    const idleOut = (
      batchResponses[3]!.result as { structuredContent: { idleSeats: unknown[] } }
    ).structuredContent;
    expect(idleOut.idleSeats).toHaveLength(5);

    const rsOut = (
      batchResponses[4]!.result as {
        structuredContent: {
          totalProjectedMonthlySavingsUsd: number;
          totalProjectedAnnualSavingsUsd: number;
        };
      }
    ).structuredContent;
    expect(rsOut.totalProjectedMonthlySavingsUsd).toBeGreaterThan(0);
    expect(rsOut.totalProjectedAnnualSavingsUsd).toBe(rsOut.totalProjectedMonthlySavingsUsd * 12);

    // Unknown tool returns JSON-RPC -32602
    const badTool = handleSingleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 99,
        method: 'tools/call',
        params: { name: 'delete_database', arguments: {} },
      },
      ctx,
    );
    expect(badTool && 'error' in badTool && badTool.error.code).toBe(-32602);

    // Unknown method returns JSON-RPC -32601
    const badMethod = handleSingleMcpRequest(
      { jsonrpc: '2.0', id: 100, method: 'resources/write' },
      ctx,
    );
    expect(badMethod && 'error' in badMethod && badMethod.error.code).toBe(-32601);
  });
});
