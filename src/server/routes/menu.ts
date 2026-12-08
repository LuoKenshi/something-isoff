import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createDailyPostOrRecover } from '../core/post.ts';
import {
  createDevvitRedisAdapter,
  loadRuntimeDailySettings,
  resolveRuntimeCallerIdentity,
} from '../core/dailySettings.ts';
import { resetDeveloperTestAttempt } from '../core/dailyService.ts';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const outcome = await createDailyPostOrRecover('menu:post-create');
    const cleanPostId = outcome.record.postId.replace(/^t3_/, '');

    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${cleanPostId}`,
      },
      200
    );
  } catch (error) {
    console.error('Error creating Daily Mystery post from menu:', error);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to create or recover Daily Mystery post.',
      },
      400
    );
  }
});

menu.post('/reset-test-attempt', async (c) => {
  try {
    const [caller, settings] = await Promise.all([
      resolveRuntimeCallerIdentity(),
      loadRuntimeDailySettings(),
    ]);
    await resetDeveloperTestAttempt({
      store: createDevvitRedisAdapter(),
      caller,
      settings,
    });
    return c.json<UiResponse>(
      {
        showToast:
          'Reset your development replay. Your official result is unchanged.',
      },
      200
    );
  } catch (error) {
    console.error('Error resetting dev test attempt:', error);
    return c.json<UiResponse>(
      {
        showToast: 'Unable to reset test attempt.',
      },
      400
    );
  }
});

menu.post('/example-form', async (c) => {
  return c.json<UiResponse>(
    {
      showForm: {
        name: 'exampleForm',
        form: {
          title: 'Example form',
          fields: [{ name: 'message', label: 'Message', type: 'string' }],
        },
      },
    },
    200
  );
});
