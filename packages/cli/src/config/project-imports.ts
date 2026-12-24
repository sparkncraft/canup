import { spawnSync } from 'node:child_process';
import { readdirSync, type Dirent } from 'node:fs';
import { extname, parse as parsePath } from 'node:path';
import { init as initLexer, parse as lexModule } from 'es-module-lexer';
import { findPython } from '../lib/python.js';

/**
 * On CanUp each action is deployed on its own, as one file: an import of
 * another file of the project works on your computer and fails once deployed.
 * `deploy` and `actions test` refuse such an import before anything runs.
 *
 * The code is read by parsers, not matched as text, so an import inside a
 * string or a comment doesn't count. Whatever can't be told for sure is let
 * through: a wrong refusal would block a working action, while a missed
 * import still fails with its own error when the action runs.
 */

/**
 * The public modules of Python 3.12's standard library, the Python CanUp runs
 * (`sys.stdlib_module_names`). `import random` gets Python's own module on
 * CanUp even when an action is called `random`.
 */
const PYTHON_STDLIB = new Set([
  'abc',
  'aifc',
  'antigravity',
  'argparse',
  'array',
  'ast',
  'asyncio',
  'atexit',
  'audioop',
  'base64',
  'bdb',
  'binascii',
  'bisect',
  'builtins',
  'bz2',
  'cProfile',
  'calendar',
  'cgi',
  'cgitb',
  'chunk',
  'cmath',
  'cmd',
  'code',
  'codecs',
  'codeop',
  'collections',
  'colorsys',
  'compileall',
  'concurrent',
  'configparser',
  'contextlib',
  'contextvars',
  'copy',
  'copyreg',
  'crypt',
  'csv',
  'ctypes',
  'curses',
  'dataclasses',
  'datetime',
  'dbm',
  'decimal',
  'difflib',
  'dis',
  'doctest',
  'email',
  'encodings',
  'ensurepip',
  'enum',
  'errno',
  'faulthandler',
  'fcntl',
  'filecmp',
  'fileinput',
  'fnmatch',
  'fractions',
  'ftplib',
  'functools',
  'gc',
  'genericpath',
  'getopt',
  'getpass',
  'gettext',
  'glob',
  'graphlib',
  'grp',
  'gzip',
  'hashlib',
  'heapq',
  'hmac',
  'html',
  'http',
  'idlelib',
  'imaplib',
  'imghdr',
  'importlib',
  'inspect',
  'io',
  'ipaddress',
  'itertools',
  'json',
  'keyword',
  'lib2to3',
  'linecache',
  'locale',
  'logging',
  'lzma',
  'mailbox',
  'mailcap',
  'marshal',
  'math',
  'mimetypes',
  'mmap',
  'modulefinder',
  'msilib',
  'msvcrt',
  'multiprocessing',
  'netrc',
  'nis',
  'nntplib',
  'nt',
  'ntpath',
  'nturl2path',
  'numbers',
  'opcode',
  'operator',
  'optparse',
  'os',
  'ossaudiodev',
  'pathlib',
  'pdb',
  'pickle',
  'pickletools',
  'pipes',
  'pkgutil',
  'platform',
  'plistlib',
  'poplib',
  'posix',
  'posixpath',
  'pprint',
  'profile',
  'pstats',
  'pty',
  'pwd',
  'py_compile',
  'pyclbr',
  'pydoc',
  'pydoc_data',
  'pyexpat',
  'queue',
  'quopri',
  'random',
  're',
  'readline',
  'reprlib',
  'resource',
  'rlcompleter',
  'runpy',
  'sched',
  'secrets',
  'select',
  'selectors',
  'shelve',
  'shlex',
  'shutil',
  'signal',
  'site',
  'smtplib',
  'sndhdr',
  'socket',
  'socketserver',
  'spwd',
  'sqlite3',
  'sre_compile',
  'sre_constants',
  'sre_parse',
  'ssl',
  'stat',
  'statistics',
  'string',
  'stringprep',
  'struct',
  'subprocess',
  'sunau',
  'symtable',
  'sys',
  'sysconfig',
  'syslog',
  'tabnanny',
  'tarfile',
  'telnetlib',
  'tempfile',
  'termios',
  'textwrap',
  'this',
  'threading',
  'time',
  'timeit',
  'tkinter',
  'token',
  'tokenize',
  'tomllib',
  'trace',
  'traceback',
  'tracemalloc',
  'tty',
  'turtle',
  'turtledemo',
  'types',
  'typing',
  'unicodedata',
  'unittest',
  'urllib',
  'uu',
  'uuid',
  'venv',
  'warnings',
  'wave',
  'weakref',
  'webbrowser',
  'winreg',
  'winsound',
  'wsgiref',
  'xdrlib',
  'xml',
  'xmlrpc',
  'zipapp',
  'zipfile',
  'zipimport',
  'zlib',
  'zoneinfo',
]);

/** How long Python may take to read an action's imports before the check lets it through. */
const PYTHON_READ_TIMEOUT_MS = 5_000;

/**
 * Prints, as JSON, the imports of the Python code on stdin that run whenever
 * their line runs: `[module, level]`, with `level` the number of leading dots.
 * Left out: imports under `if TYPE_CHECKING:`, which never run, and imports in
 * a `try` that catches their failure.
 */
const PYTHON_IMPORT_READER = `
import ast, json, sys

CATCHES_IMPORT_FAILURE = {"ImportError", "ModuleNotFoundError", "Exception", "BaseException"}

def is_type_checking(test):
    return (isinstance(test, ast.Name) and test.id == "TYPE_CHECKING") or (
        isinstance(test, ast.Attribute) and test.attr == "TYPE_CHECKING")

def catches_import_failure(handler):
    names = handler.type.elts if isinstance(handler.type, ast.Tuple) else [handler.type]
    return any(
        name is None or getattr(name, "id", getattr(name, "attr", None)) in CATCHES_IMPORT_FAILURE
        for name in names)

found = []

def visit(node):
    if isinstance(node, ast.Import):
        found.extend([alias.name, 0] for alias in node.names)
    elif isinstance(node, ast.ImportFrom):
        if node.module is None:
            found.extend(["." * node.level + alias.name, node.level] for alias in node.names)
        else:
            found.append(["." * node.level + node.module, node.level])
    elif isinstance(node, ast.If) and is_type_checking(node.test):
        for child in node.orelse:
            visit(child)
        return
    elif isinstance(node, ast.Try) and any(catches_import_failure(h) for h in node.handlers):
        for child in node.handlers + node.orelse + node.finalbody:
            visit(child)
        return
    for child in ast.iter_child_nodes(node):
        visit(child)

visit(ast.parse(sys.stdin.read()))
print(json.dumps(found))
`;

/** A JavaScript or TypeScript specifier that names a file, not a package. */
const isPathSpecifier = (spec: string): boolean =>
  spec === '.' || spec === '..' || /^\.{0,2}\//.test(spec);

/**
 * The imports of other files in JavaScript or TypeScript code that run when
 * the module loads, as written, read with Node's own rules for types: an
 * `import type` line is removed before the code runs, while
 * `import { type P } from './types'` still loads `./types`. A dynamic
 * `import()` is let through, as it may be caught. Code that can't be read
 * returns none.
 */
export async function jsProjectImports(code: string, file: string): Promise<string[]> {
  await initLexer();
  try {
    const [imports] = lexModule(code, file);
    return imports.flatMap((found) =>
      found.type !== 'dynamic' &&
      found.type !== 'import-meta' &&
      !found.typeOnly &&
      isPathSpecifier(found.specifier)
        ? [found.specifier]
        : [],
    );
  } catch {
    return [];
  }
}

/**
 * The imports in Python code that run, as `[module, level]`, read by Python's
 * own parser. None when Python isn't here, fails or the code doesn't parse.
 */
function pythonImports(code: string): [string, number][] {
  const python = findPython();
  if (!python) return [];
  const result = spawnSync(python.command, [...python.args, '-I', '-c', PYTHON_IMPORT_READER], {
    input: code,
    encoding: 'utf-8',
    timeout: PYTHON_READ_TIMEOUT_MS,
  });
  if (result?.status !== 0) return [];
  try {
    return JSON.parse(result.stdout) as [string, number][];
  } catch {
    return [];
  }
}

/** A package's name as an import would write it: `Pillow-Tools` is `pillow_tools`. */
const importName = (name: string) => name.toLowerCase().replace(/[-.]/g, '_');

/**
 * The imports in Python code of other files of the project, as written:
 * every relative import, and an absolute one whose top name is a file or
 * folder in `nextFiles`, unless it is one of Python's own modules or of the
 * `packages` the app installs, which that import gets on CanUp.
 */
export function pythonProjectImports(
  code: string,
  nextFiles: ReadonlySet<string>,
  packages: ReadonlySet<string> = new Set(),
): string[] {
  const installed = new Set([...packages].map(importName));
  return pythonImports(code).flatMap(([module, level]) => {
    const top = module.split('.')[0] ?? '';
    const ofProject =
      level > 0 ||
      (nextFiles.has(top) && !PYTHON_STDLIB.has(top) && !installed.has(importName(top)));
    return ofProject ? [module] : [];
  });
}

/** The module names of the files and folders next to a Python action, itself left out. */
function pythonModulesNextTo(filePath: string): Set<string> {
  const { dir, name: own } = parsePath(filePath);
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return new Set();
  }
  const names = entries
    .filter((entry) => entry.isDirectory() || extname(entry.name) === '.py')
    .map((entry) => (entry.isDirectory() ? entry.name : parsePath(entry.name).name));
  return new Set(names.filter((name) => name !== own));
}

/** TypeScript files, where an import of types alone has a form that is removed. */
const TYPESCRIPT_EXTENSIONS = new Set(['.ts', '.mts']);

/** What to do about an action file that imports another file of the project. */
export function projectImportMessage(file: string, spec: string): string {
  const advice = `${file} imports '${spec}', another file of your project. On CanUp each action is deployed on its own, so move that code into ${file}.`;
  return TYPESCRIPT_EXTENSIONS.has(extname(file))
    ? `${advice} If it imports only types, write \`import type\`, which is removed before the code runs.`
    : advice;
}

/**
 * Why the action at `filePath`, whose code is `code`, can't be deployed or
 * tested as it is: one line for each import of another file of the project
 * that runs. Empty when there is none, or when that can't be told.
 * `pythonPackages` are the Python packages the app installs.
 */
export async function projectImportProblems(
  filePath: string,
  code: string,
  pythonPackages: ReadonlySet<string> = new Set(),
): Promise<string[]> {
  const file = parsePath(filePath).base;
  const specs =
    extname(filePath) === '.py'
      ? pythonProjectImports(code, pythonModulesNextTo(filePath), pythonPackages)
      : await jsProjectImports(code, file);
  return [...new Set(specs)].map((spec) => projectImportMessage(file, spec));
}
