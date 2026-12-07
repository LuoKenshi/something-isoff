import { isT1, isT3 } from '@devvit/shared-types/tid.js';
import { context, reddit } from '@devvit/web/server';
import {
  ensureDailyMysteryPost,
  type RedditPostGateway,
  type StoredDailyPostRecord,
} from './dailyPosts.ts';
import {
  createDevvitRedisAdapter,
  loadRuntimeDailySettings,
} from './dailySettings.ts';

export function createLiveRedditPostGateway(): RedditPostGateway {
  return {
    async submitCustomPost({ title, postData }) {
      const created = await reddit.submitCustomPost({
        title,
        entry: 'default',
        postData,
        ...(context.subredditName
          ? { subredditName: context.subredditName }
          : {}),
      });
      return { id: created.id };
    },
    async submitComment({ parentId, text, runAs }) {
      if (!isT1(parentId) && !isT3(parentId)) {
        throw new Error(`Invalid Reddit parent ID for comment: ${parentId}`);
      }
      const comment = await reddit.submitComment({
        id: parentId,
        text,
        runAs,
      });
      return {
        id: comment.id,
        ...(typeof comment.permalink === 'string'
          ? { permalink: comment.permalink }
          : {}),
      };
    },
    async distinguishComment(commentId) {
      if (!isT1(commentId)) {
        throw new Error(`Invalid comment ID for distinguish: ${commentId}`);
      }
      const comment = await reddit.getCommentById(commentId);
      await comment.distinguish(true);
    },
  };
}

export async function createDailyPostOrRecover(creatorType: string): Promise<{
  readonly record: StoredDailyPostRecord;
  readonly createdPost: boolean;
  readonly createdComment: boolean;
}> {
  const [settings, store] = await Promise.all([
    loadRuntimeDailySettings(),
    Promise.resolve(createDevvitRedisAdapter()),
  ]);
  return ensureDailyMysteryPost({
    store,
    redditGateway: createLiveRedditPostGateway(),
    settings,
    creatorType,
  });
}

export async function createPost(): Promise<{ readonly id: string }> {
  const result = await createDailyPostOrRecover('manual');
  return { id: result.record.postId };
}
