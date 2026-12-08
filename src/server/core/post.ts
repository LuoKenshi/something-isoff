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
    async findDailyPost(challengeId) {
      const posts = await reddit
        .getPostsByUser({ username: context.appSlug, limit: 100, sort: 'new' })
        .all();
      for (const post of posts) {
        if (
          post.subredditName.toLowerCase() !==
          context.subredditName.toLowerCase()
        )
          continue;
        const data = await post.getPostData();
        if (data?.['challengeId'] === challengeId) return { id: post.id };
      }
      return null;
    },
    async recoverScoreThread(postId, challengeId, text, storedId) {
      if (!isT3(postId)) throw new Error('Invalid official post ID');
      const post = await reddit.getPostById(postId);
      const data = await post.getPostData();
      if (
        data?.['challengeId'] !== challengeId ||
        post.subredditName.toLowerCase() !== context.subredditName.toLowerCase()
      ) {
        throw new Error('Official post association does not match');
      }
      // A failed Reddit read aborts recovery: never treat network failure as deletion.
      const comments = await reddit
        .getComments({ postId, depth: 1, limit: 1000, sort: 'old' })
        .all();
      const valid = comments.filter(
        (comment) =>
          comment.parentId === postId &&
          comment.authorName.toLowerCase() === context.appSlug.toLowerCase() &&
          !comment.removed &&
          comment.body === text
      );
      const found =
        valid.find((comment) => comment.id === storedId) ?? valid[0];
      if (!found) return null;
      await found
        .distinguish(true)
        .catch((error: unknown) =>
          console.warn('Score thread distinguish unavailable', error)
        );
      return found.id;
    },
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
  console.info('Daily release policy', {
    app: context.appSlug,
    version: context.appVersion,
    subreddit: context.subredditName,
    lockout: settings.enforceDailyLockout,
    scheduler: settings.enableDailyScheduler,
  });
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
