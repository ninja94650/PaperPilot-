/**
 * Fail-safe UI gate. This is not a substitute for Supabase RLS or server authorization.
 * Re-enable only after quarantine, malware scanning, and immutable clean promotion pass.
 */
export const CLOUD_DOCUMENTS_ENABLED = false;

export const CLOUD_DOCUMENTS_DISABLED_MESSAGE =
  "Cloud document saving and downloads are temporarily paused while PaperPilot completes server-side quarantine, malware scanning, and trusted clean promotion. Your browser workspace and local exports remain available.";
