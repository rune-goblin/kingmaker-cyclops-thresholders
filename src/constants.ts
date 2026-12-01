export const MODULE_ID = 'kingmaker-cyclops-thresholders';
export const LEARNED_FLAG = 'codexLearned';
export const MASTER_FLAG = 'codexMaster';
export const TRIES_FLAG = 'codexLearnTries';

export const OUTCOMES = ['criticalFailure', 'failure', 'success', 'criticalSuccess'] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** The Watcher's Warp Mind save, met by anyone who touches or opens the Codex. */
export const WATCHER_DC = 37;
export const WATCHER_MACRO = `Compendium.${MODULE_ID}.macros.Macro.kmcycWatcher0001`;
