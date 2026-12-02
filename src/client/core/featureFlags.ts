/// <reference types="vite/client" />

/**
 * Central build-time feature flags.
 *
 * NOTE: Client-side flags control UI visibility and convenience shortcuts only;
 * they do NOT provide authoritative anti-cheat security (to be handled server-side in Phase 5).
 * Vite removes public debug shortcuts in production builds. Local browser
 * harnesses retain the controls without adding a public Practice route.
 */
export const DEV_CONTROLS_ENABLED = import.meta.env?.DEV === true;
