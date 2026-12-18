/**
 * One key per save (rule #67/#85): the screen hands the key to a saving Server Action as one extra last value,
 * { "sf-save-key": "<key>" }. keyedAction() on the server (src/lib/save-key.ts) takes it off again before the
 * action runs. Shared by the browser (src/lib/send.ts) and the server.
 */
export const SAVE_KEY_MARK = "sf-save-key";
