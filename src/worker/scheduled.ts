import {
  getSeatRightsizingReport,
  getSpendByModel,
  getSpendByProject,
  getTeamSummary,
  getTopUsers,
} from '../core/analytics.js';
import {
  buildDiscordBudgetAlert,
  buildDiscordWeeklyDigest,
  buildSlackBudgetAlert,
  buildSlackWeeklyDigest,
  sendWebhookPayload,
} from '../core/digest.js';
import { LedgerRepository } from '../store/repository.js';
import type { D1LikeDatabase } from '../store/d1Interface.js';

export interface ScheduledRunSummary {
  teamsProcessed: number;
  digestsSent: number;
  budgetAlertsSent: number;
  prunedRows: number;
  errors: string[];
}

export async function runScheduledDigestAndMaintenance(params: {
  db: D1LikeDatabase;
  publicBaseUrl?: string;
  now?: Date;
  fetchFn?: typeof fetch;
}): Promise<ScheduledRunSummary> {
  const repo = new LedgerRepository(params.db);
  const now = params.now ?? new Date();
  const fetchFn = params.fetchFn ?? fetch;
  const teams = await repo.listAllTeams();

  let digestsSent = 0;
  let budgetAlertsSent = 0;
  let prunedRows = 0;
  const errors: string[] = [];

  for (const team of teams) {
    try {
      prunedRows += await repo.pruneExpiredUsage(team, now);

      if (!team.slackWebhookUrl && !team.discordWebhookUrl) {
        continue;
      }

      const seats = await repo.listSeats(team.id);
      const usage = await repo.getHourlyUsage(team.id);
      const summary = getTeamSummary(usage, seats, team, { days: 7, now });
      const topUsers = getTopUsers(usage, seats, { days: 7, limit: 5, now });
      const byModel = getSpendByModel(usage, { days: 7, now });
      const byProject = getSpendByProject(usage, { days: 7, now });
      const rightsizing = getSeatRightsizingReport(usage, seats, team, {
        days: 30,
        now,
      });

      const digestInput = {
        summary,
        topUsers,
        byModel,
        byProject,
        rightsizing,
        dashboardUrl: params.publicBaseUrl,
      };

      if (team.slackWebhookUrl) {
        const res = await sendWebhookPayload(
          team.slackWebhookUrl,
          buildSlackWeeklyDigest(digestInput),
          fetchFn,
        );
        if (res.ok) digestsSent++;
        else errors.push(`Slack digest failed for ${team.id}: ${res.error ?? res.status}`);

        if (summary.budgetAlert.level !== 'ok') {
          const alertRes = await sendWebhookPayload(
            team.slackWebhookUrl,
            buildSlackBudgetAlert(team.name, summary.budgetAlert),
            fetchFn,
          );
          if (alertRes.ok) budgetAlertsSent++;
          else errors.push(`Slack alert failed for ${team.id}: ${alertRes.error ?? alertRes.status}`);
        }
      }

      if (team.discordWebhookUrl) {
        const res = await sendWebhookPayload(
          team.discordWebhookUrl,
          buildDiscordWeeklyDigest(digestInput),
          fetchFn,
        );
        if (res.ok) digestsSent++;
        else errors.push(`Discord digest failed for ${team.id}: ${res.error ?? res.status}`);

        if (summary.budgetAlert.level !== 'ok') {
          const alertRes = await sendWebhookPayload(
            team.discordWebhookUrl,
            buildDiscordBudgetAlert(team.name, summary.budgetAlert),
            fetchFn,
          );
          if (alertRes.ok) budgetAlertsSent++;
          else errors.push(`Discord alert failed for ${team.id}: ${alertRes.error ?? alertRes.status}`);
        }
      }
    } catch (err) {
      errors.push(
        `Scheduled run error for team ${team.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  return {
    teamsProcessed: teams.length,
    digestsSent,
    budgetAlertsSent,
    prunedRows,
    errors,
  };
}
