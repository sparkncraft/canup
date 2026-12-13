import { Command } from 'commander';
import type { Command as CommandType } from 'commander';
import { registerActionsNewAction } from './new.js';
import { registerActionsDeployAction } from './deploy.js';
import { registerActionsListAction } from './list.js';
import { registerActionsTestAction } from './test.js';
import { registerActionsRunAction } from './run.js';
import { registerActionsInvocationsAction } from './invocations.js';
import { registerActionsRemoveAction } from './remove.js';

export function registerActionsCommand(program: CommandType): void {
  const actions = new Command('actions').description('Manage actions');

  registerActionsNewAction(actions);
  registerActionsTestAction(actions);
  registerActionsDeployAction(actions);
  registerActionsRunAction(actions);
  registerActionsListAction(actions);
  registerActionsInvocationsAction(actions);
  registerActionsRemoveAction(actions);

  program.addCommand(actions);
}
