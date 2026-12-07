import { Hono } from 'hono';
import type { OnAppInstallRequest, TriggerResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createDailyPostOrRecover } from '../core/post.ts';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const input = await c.req.json<OnAppInstallRequest>();
    const outcome = await createDailyPostOrRecover(`trigger:${input.type}`);

    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: `Daily Mystery #${outcome.record.displayNumber} ready in r/${context.subredditName ?? 'unknown'} (${outcome.record.postId}, createdPost=${String(outcome.createdPost)})`,
      },
      200
    );
  } catch (error) {
    console.error('Error handling on-app-install trigger:', error);
    return c.json<TriggerResponse>(
      {
        status: 'error',
        message: 'Failed to prepare Daily Mystery post on app install.',
      },
      400
    );
  }
});
