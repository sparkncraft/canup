import { describe, expect, test } from 'vitest';
import { jsProjectImports, projectImportMessage, pythonProjectImports } from './project-imports.js';

describe('jsProjectImports', () => {
  test.for([
    ["import { shout } from './helpers.js';", ['./helpers.js']],
    ["import shout from '../lib/shout';", ['../lib/shout']],
    ["export { shout } from './helpers';", ['./helpers']],
    ["export * from './all.js';", ['./all.js']],
    ["import './setup.js';", ['./setup.js']],
    ["import sharp from 'sharp';\nimport { readFile } from 'node:fs/promises';", []],
    ["// import { shout } from './helpers.js';\n/* import './old.js'; */", []],
    ["const prompt = `Write: import x from './y'`;\nconst note = \"import z from './w'\";", []],
    ["const helpers = await import('./helpers.js');", []],
  ] as const)('%s', async ([code, expected]) => {
    expect(await jsProjectImports(code, 'caption.js')).toEqual(expected);
  });

  // What Node's type removal leaves, which is what runs on CanUp.
  test.for([
    ["import type { Params } from './types';", []],
    ['import type Params from "./types";', []],
    ["export type { Params } from './types';", []],
    ["type T = import('./types').Params;\nexport const handler = (p: T) => p;", []],
    ["import { type Params } from './types';", ['./types']],
    ["export { type Params } from './types';", ['./types']],
    ["import { type Params, shout } from './types';", ['./types']],
  ] as const)('TypeScript: %s', async ([code, expected]) => {
    expect(await jsProjectImports(code, 'caption.ts')).toEqual(expected);
  });

  test('code the parser cannot read is let through', async () => {
    expect(await jsProjectImports("import { from './helpers.js'", 'caption.js')).toEqual([]);
  });
});

describe('pythonProjectImports', () => {
  const NEXT_FILES = new Set(['helpers', 'uuid', 'shared']);

  test.for([
    ['from helpers import shout', ['helpers']],
    ['import helpers', ['helpers']],
    ['import os, helpers as h', ['helpers']],
    ['from helpers.text import shout', ['helpers.text']],
    ['from . import helpers', ['.helpers']],
    ['from .helpers import shout', ['.helpers']],
    ['def handler(params, context):\n    import shared\n    return {}', ['shared']],
    ['import uuid', []],
    ['import requests\nfrom PIL import Image', []],
    ['# import helpers', []],
    ['PROMPT = """\nimport helpers\nfrom .helpers import shout\n"""', []],
    ['from typing import TYPE_CHECKING\nif TYPE_CHECKING:\n    from helpers import Shout', []],
    [
      'import typing\nif typing.TYPE_CHECKING:\n    import helpers\nelse:\n    import shared',
      ['shared'],
    ],
    ['try:\n    import helpers\nexcept ImportError:\n    helpers = None', []],
    ['try:\n    import helpers\nexcept ValueError:\n    pass', ['helpers']],
    ['def handler(:', []],
  ] as const)('%s', ([code, expected]) => {
    expect(pythonProjectImports(code, NEXT_FILES)).toEqual(expected);
  });
});

describe('pythonProjectImports with the packages the app installs', () => {
  // `openai.py` and `pillow_tools.py` are other actions; the app also installs
  // the `openai` and `Pillow-Tools` packages, which those imports get on CanUp.
  const NEXT_FILES = new Set(['openai', 'pillow_tools', 'helpers']);
  const PACKAGES = new Set(['openai', 'Pillow-Tools']);

  test.for([
    ['import openai', []],
    ['import pillow_tools', []],
    ['from .openai import Client', ['.openai']],
    ['import helpers', ['helpers']],
  ] as const)('%s', ([code, expected]) => {
    expect(pythonProjectImports(code, NEXT_FILES, PACKAGES)).toEqual(expected);
  });
});

describe('projectImportMessage', () => {
  test('a TypeScript file is told how to import types alone', () => {
    expect(projectImportMessage('caption.ts', './types')).toBe(
      "caption.ts imports './types', another file of your project. On CanUp each action is deployed on its own, so move that code into caption.ts. If it imports only types, write `import type`, which is removed before the code runs.",
    );
  });
});
