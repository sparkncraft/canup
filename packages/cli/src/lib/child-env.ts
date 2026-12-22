/**
 * What `npx --package=... canup` or `npx -c` leaves in the environment. An
 * `npx` or `npm` run from here would take it for its own and do the wrong thing.
 */
const OUTER_NPX_VARIABLES = ['npm_config_package', 'npm_config_call'];

/** This process's environment without what the `npx` that started it left there. */
export function envForChildNpm(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !OUTER_NPX_VARIABLES.includes(name)),
  );
}
