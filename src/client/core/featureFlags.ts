/**
 * Central build-time feature flags.
 *
 * NOTE: Client-side flags control UI visibility and convenience shortcuts only;
 * they do NOT provide authoritative anti-cheat security (to be handled server-side in Phase 5).
 * Set `DEV_CONTROLS_ENABLED` to `false` when preparing a submission build.
 */
export const DEV_CONTROLS_ENABLED = true;
