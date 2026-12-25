import "server-only";

export const SETTING_NAMES = [
  "SUPABASE_URL",
  "SUPABASE_SECRET_KEY",
  "ANTHROPIC_API_KEY",
] as const;

export type SettingName = (typeof SETTING_NAMES)[number];

/** Says which settings have a value. Never returns the values themselves. */
export function settingsPresent(
  env: Record<string, string | undefined> = process.env,
): Record<SettingName, boolean> {
  return Object.fromEntries(
    SETTING_NAMES.map((name) => [name, Boolean(env[name]?.trim())]),
  ) as Record<SettingName, boolean>;
}
