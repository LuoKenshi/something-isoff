import { Hono } from 'hono';
import { loadRuntimeDailySettings } from '../core/dailySettings.ts';
import { createDailyPostOrRecover } from '../core/post.ts';

export const scheduler = new Hono();

scheduler.post('/daily-post', async (c) => {
  try {
    const settings = await loadRuntimeDailySettings();
    if (!settings.enableDailyScheduler) {
      return c.json(
        {
          status: 'skipped',
          reason: 'Daily scheduler is disabled via app settings.',
        },
        200
      );
    }

    const outcome = await createDailyPostOrRecover('scheduler:daily-post');
    return c.json(
      {
        status: 'success',
        challengeId: outcome.record.challengeId,
        displayNumber: outcome.record.displayNumber,
        postId: outcome.record.postId,
        pinnedCommentId: outcome.record.pinnedCommentId,
        createdPost: outcome.createdPost,
        createdComment: outcome.createdComment,
      },
      200
    );
  } catch (error) {
    console.error('Error executing daily scheduler task:', error);
    return c.json(
      {
        status: 'error',
        message: 'Failed to ensure Daily Mystery post from scheduler.',
      },
      500
    );
  }
});
