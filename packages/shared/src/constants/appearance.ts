/**
 * Appearance (Round 4, Phase K). Each choice becomes an attribute on <html>
 * — `data-bg`, `data-accent`, `data-glass`, `data-motion` — plus the `.dark`
 * class for the mode; the colours themselves live in the web app's
 * globals.css. Stored per user in `user_settings.appearance`.
 */
export const APPEARANCE_BACKGROUNDS = ['aurora', 'ocean', 'ember', 'forest', 'graphite', 'black'] as const;
export const APPEARANCE_ACCENTS = ['indigo', 'blue', 'teal', 'green', 'amber', 'orange', 'pink', 'red', 'match'] as const;
export const APPEARANCE_GLASS = ['clear', 'frosted', 'solid'] as const;
export const APPEARANCE_MOTION = ['off', 'subtle'] as const;
export const APPEARANCE_MODES = ['dark', 'light', 'system'] as const;

export type AppearanceBackground = (typeof APPEARANCE_BACKGROUNDS)[number];
export type AppearanceAccent = (typeof APPEARANCE_ACCENTS)[number];
export type AppearanceGlass = (typeof APPEARANCE_GLASS)[number];
export type AppearanceMotion = (typeof APPEARANCE_MOTION)[number];
export type AppearanceMode = (typeof APPEARANCE_MODES)[number];

export interface Appearance {
  bg: AppearanceBackground;
  accent: AppearanceAccent;
  glass: AppearanceGlass;
  motion: AppearanceMotion;
  mode: AppearanceMode;
}

export const DEFAULT_APPEARANCE: Appearance = {
  bg: 'aurora',
  accent: 'indigo',
  glass: 'frosted',
  motion: 'off',
  // Today's behaviour before Phase K: follow the system until chosen.
  mode: 'system',
};
