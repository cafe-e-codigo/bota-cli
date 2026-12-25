import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSafeSegment } from './paths.js';
import type { SelectedComponents } from './types.js';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(MODULE_DIR, '..', '..');
const KIT_TEMPLATE = path.join(REPO_ROOT, 'templates', 'kit');

export const KIT_SHARED_DIRS = [
  'guardrails',
  'roles',
  'guidelines',
  'workflows',
  'commands',
  'licenses',
  'hooks',
  'scripts',
];

export type KitDriftReason = 'missing' | 'modified' | 'obsolete';

export interface KitDriftEntry {
  path: string;
  reason: KitDriftReason;
}

function hashBuffer(content: Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

function listTreeFiles(rootDir: string): Array<{ relative: string; hash: string }> {
  const result: Array<{ relative: string; hash: string }> = [];
  if (!fs.existsSync(rootDir)) return result;

  const stack: Array<{ absolute: string; relative: string }> = [
    { absolute: rootDir, relative: '' },
  ];
  while (stack.length > 0) {
    const current = stack.pop() as { absolute: string; relative: string };
    for (const entry of fs.readdirSync(current.absolute, { withFileTypes: true })) {
      const relative = current.relative
        ? `${current.relative}/${entry.name}`
        : entry.name;
      const absolute = path.join(current.absolute, entry.name);
      if (entry.isSymbolicLink()) {
        result.push({ relative, hash: `symlink:${fs.readlinkSync(absolute)}` });
      } else if (entry.isDirectory()) {
        stack.push({ absolute, relative });
      } else if (entry.isFile()) {
        result.push({
          relative,
          hash: hashBuffer(fs.readFileSync(absolute)),
        });
      } else {
        result.push({ relative, hash: 'special' });
      }
    }
  }
  return result;
}

function expectedKitSnapshot(components: SelectedComponents): Map<string, string> {
  const result = new Map<string, string>();

  const addFile = (relative: string, source: string): void => {
    if (!fs.existsSync(source)) return;
    result.set(relative, hashBuffer(fs.readFileSync(source)));
  };
  const addTree = (prefix: string, sourceDir: string): void => {
    if (!fs.existsSync(sourceDir)) return;
    for (const file of listTreeFiles(sourceDir)) {
      result.set(`${prefix}/${file.relative}`, file.hash);
    }
  };

  addFile('catalog.json', path.join(KIT_TEMPLATE, 'catalog.json'));

  for (const dir of KIT_SHARED_DIRS) {
    const source = path.join(KIT_TEMPLATE, dir);
    if (!fs.existsSync(source)) {
      throw new Error(`Diretório canônico ausente no kit: ${dir}`);
    }
    addTree(dir, source);
  }

  for (const skill of components.skills) {
    assertSafeSegment(skill, 'Skill');
    const source = path.join(KIT_TEMPLATE, 'skills', skill);
    if (!fs.existsSync(source)) continue;
    addTree(`skills/${skill}`, source);
  }

  for (const agent of components.agents) {
    assertSafeSegment(agent, 'Agente');
    addFile(
      `agents/${agent}.md`,
      path.join(KIT_TEMPLATE, 'agents', `${agent}.md`),
    );
  }

  return result;
}

function actualKitSnapshot(projectDir: string): Map<string, string> {
  const kitDir = path.join(projectDir, '.bota', 'kit');
  const result = new Map<string, string>();
  if (!fs.existsSync(kitDir)) return result;
  try {
    if (!fs.lstatSync(kitDir).isDirectory()) {
      result.set('', 'special');
      return result;
    }
  } catch {
    return result;
  }
  for (const file of listTreeFiles(kitDir)) {
    result.set(file.relative, file.hash);
  }
  return result;
}

export function kitDrift(
  projectDir: string,
  components: SelectedComponents,
): KitDriftEntry[] {
  const root = path.resolve(projectDir);
  const expected = expectedKitSnapshot(components);
  const actual = actualKitSnapshot(root);
  const entries: KitDriftEntry[] = [];

  for (const [relative, expectedHash] of expected) {
    if (!actual.has(relative)) {
      entries.push({ path: `.bota/kit/${relative}`, reason: 'missing' });
    } else if (actual.get(relative) !== expectedHash) {
      entries.push({ path: `.bota/kit/${relative}`, reason: 'modified' });
    }
  }
  for (const relative of actual.keys()) {
    if (!expected.has(relative)) {
      entries.push({
        path: relative ? `.bota/kit/${relative}` : '.bota/kit',
        reason: 'obsolete',
      });
    }
  }

  return entries.sort((a, b) => a.path.localeCompare(b.path));
}

export function formatKitDrift(entries: KitDriftEntry[], limit = 6): string {
  const labels: Record<KitDriftReason, string> = {
    missing: 'ausente',
    modified: 'modificado',
    obsolete: 'obsoleto',
  };
  const shown = entries
    .slice(0, limit)
    .map((entry) => `${entry.path} (${labels[entry.reason]})`);
  const remaining = entries.length - shown.length;
  return `${shown.join(', ')}${remaining > 0 ? ` e mais ${remaining}` : ''}`;
}

export function writeKitDirectory(
  targetDir: string,
  components: SelectedComponents,
): void {
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  const catalogSource = path.join(KIT_TEMPLATE, 'catalog.json');
  if (fs.existsSync(catalogSource)) {
    fs.copyFileSync(catalogSource, path.join(targetDir, 'catalog.json'));
  }

  for (const dir of KIT_SHARED_DIRS) {
    const source = path.join(KIT_TEMPLATE, dir);
    if (!fs.existsSync(source)) {
      throw new Error(`Diretório canônico ausente no kit: ${dir}`);
    }
    fs.cpSync(source, path.join(targetDir, dir), { recursive: true });
  }

  fs.mkdirSync(path.join(targetDir, 'skills'), { recursive: true });
  for (const skill of components.skills) {
    assertSafeSegment(skill, 'Skill');
    const source = path.join(KIT_TEMPLATE, 'skills', skill);
    if (!fs.existsSync(source)) continue;
    fs.cpSync(source, path.join(targetDir, 'skills', skill), { recursive: true });
  }

  fs.mkdirSync(path.join(targetDir, 'agents'), { recursive: true });
  for (const agent of components.agents) {
    assertSafeSegment(agent, 'Agente');
    const source = path.join(KIT_TEMPLATE, 'agents', `${agent}.md`);
    if (!fs.existsSync(source)) continue;
    fs.copyFileSync(source, path.join(targetDir, 'agents', `${agent}.md`));
  }

  for (const dir of ['hooks', 'scripts']) {
    const target = path.join(targetDir, dir);
    if (!fs.existsSync(target)) continue;
    for (const file of listTreeFiles(target)) {
      if (file.hash.startsWith('symlink:')) continue;
      fs.chmodSync(path.join(target, file.relative), 0o755);
    }
  }
}

export function syncKitExact(
  projectDir: string,
  components: SelectedComponents,
): KitDriftEntry[] {
  const root = path.resolve(projectDir);
  const drift = kitDrift(root, components);
  const botaDir = path.join(root, '.bota');
  fs.mkdirSync(botaDir, { recursive: true });
  const tempDir = fs.mkdtempSync(path.join(botaDir, '.kit-tmp-'));
  try {
    writeKitDirectory(tempDir, components);
    const kitDir = path.join(botaDir, 'kit');
    fs.rmSync(kitDir, { recursive: true, force: true });
    fs.renameSync(tempDir, kitDir);
  } catch (error) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    throw error;
  }
  return drift;
}
