import { createWorkerApp, type WorkerEnv } from './app.js';
import { runScheduledDigestAndMaintenance } from './scheduled.js';

const app = createWorkerApp();

export default {
  fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> | Response {
    return app.fetch(request, env, ctx);
  },

  async scheduled(
    _controller: ScheduledController,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<void> {
    if (!env.DB) return;
    ctx.waitUntil(
      runScheduledDigestAndMaintenance({
        db: env.DB,
        publicBaseUrl: env.PUBLIC_BASE_URL,
      }),
    );
  },
};
