/** An app's API key for machines with no login, such as CI: commands that use the app take it over a stored one. */
export const API_KEY_ENV = 'CANUP_API_KEY';

/** Where a person creates an API key for {@link API_KEY_ENV}. */
export const APP_KEYS_PAGE = "your app's Config, API keys in the dashboard";

/** The key in {@link API_KEY_ENV}, or null when it is unset or empty, as a CI secret that isn't set expands to. */
export function apiKeyFromEnv(): string | null {
  const key = process.env[API_KEY_ENV];
  return key === undefined || key === '' ? null : key;
}
