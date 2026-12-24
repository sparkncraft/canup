import { Command } from 'commander';
import type { Command as CommandType } from 'commander';
import { registerSecretsSetAction } from './set.js';
import { registerSecretsListAction } from './list.js';
import { registerSecretsRemoveAction } from './remove.js';

export function registerSecretsCommand(program: CommandType): void {
  const secrets = new Command('secrets').description('Manage secrets (environment variables)');

  registerSecretsSetAction(secrets);
  registerSecretsListAction(secrets);
  registerSecretsRemoveAction(secrets);

  program.addCommand(secrets);
}
