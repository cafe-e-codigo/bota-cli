import fs from 'node:fs';
import path from 'node:path';
import { assertSafeSegment } from './paths.js';
import type { SelectedComponents } from './types.js';

export interface HarnessDefinition {
  id: string;
  label: string;
  native: string;
  fallback: boolean;
  status: 'native' | 'fallback';
}

export const harnesses: HarnessDefinition[] = [
  {
    id: 'opencode',
    label: 'OpenCode',
    native: 'AGENTS.md + .opencode/skills + .opencode/commands',
    fallback: false,
    status: 'native',
  },
  {
    id: 'claude-code',
    label: 'Claude Code',
    native: 'CLAUDE.md + .claude/skills + .claude/agents + .claude/commands',
    fallback: false,
    status: 'native',
  },
  {
    id: 'antigravity',
    label: 'Antigravity',
    native: 'AGENTS.md + .agents/rules + .agents/skills',
    fallback: false,
    status: 'native',
  },
  {
    id: 'codex',
    label: 'Codex',
    native: 'AGENTS.md + .agents/skills',
    fallback: false,
    status: 'native',
  },
  {
    id: 'commandcode',
    label: 'Command Code',
    native: 'AGENTS.md + .agents/skills (fallback)',
    fallback: true,
    status: 'fallback',
  },
  {
    id: 'deepcode',
    label: 'DeepCode',
    native: 'AGENTS.md + .agents/skills (fallback)',
    fallback: true,
    status: 'fallback',
  },
];

export const DEFAULT_HARNESSES = ['opencode'];

export function getHarness(id: string): HarnessDefinition {
  const harness = harnesses.find((item) => item.id === id);
  if (!harness) {
    throw new Error(`Harness desconhecido: ${id}`);
  }
  return harness;
}

interface HarnessManifestEntry extends HarnessDefinition {
  outputs: string[];
}

function linkOrCopy(source: string, target: string, kind: 'dir' | 'file'): void {
  if (!fs.existsSync(source)) {
    throw new Error(`Fonte de kit ausente: ${source}`);
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.rmSync(target, { recursive: true, force: true });

  const relative = path.relative(path.dirname(target), source);
  try {
    fs.symlinkSync(relative, target, kind === 'dir' ? 'dir' : 'file');
  } catch {
    if (kind === 'dir') fs.cpSync(source, target, { recursive: true });
    else fs.copyFileSync(source, target);
  }
}

function copySkills(
  projectDir: string,
  targetRelativeDir: string,
  skills: string[],
): string[] {
  const written: string[] = [];
  for (const skill of skills) {
    assertSafeSegment(skill, 'Skill');
    linkOrCopy(
      path.join(projectDir, '.bota', 'kit', 'skills', skill),
      path.join(projectDir, targetRelativeDir, skill),
      'dir',
    );
    written.push(`${targetRelativeDir}/${skill}`);
  }
  return written;
}

function copyCommands(projectDir: string, targetRelativeDir: string): string[] {
  const sourceDir = path.join(projectDir, '.bota', 'kit', 'commands');
  if (!fs.existsSync(sourceDir)) return [];

  const written: string[] = [];
  for (const entry of fs.readdirSync(sourceDir)) {
    if (!entry.endsWith('.md')) continue;
    linkOrCopy(
      path.join(sourceDir, entry),
      path.join(projectDir, targetRelativeDir, entry),
      'file',
    );
    written.push(`${targetRelativeDir}/${entry}`);
  }
  return written;
}

function renderClaudeAgent(projectDir: string, agentId: string): string {
  assertSafeSegment(agentId, 'Agente');
  const source = path.join(projectDir, '.bota', 'kit', 'agents', `${agentId}.md`);
  linkOrCopy(
    source,
    path.join(projectDir, '.claude', 'agents', `${agentId}.md`),
    'file',
  );
  return `.claude/agents/${agentId}.md`;
}

function renderClaudeAgents(
  projectDir: string,
  agents: string[],
): string[] {
  return agents.map((agentId) => renderClaudeAgent(projectDir, agentId));
}

export function renderHarnesses(
  projectDir: string,
  harnessIds: string[],
  components: SelectedComponents,
): string[] {
  const manifestEntries: HarnessManifestEntry[] = [];
  const written = new Set<string>();
  let sharedSkillsCopied = false;

  const ensureSharedSkills = (): void => {
    if (sharedSkillsCopied) return;
    sharedSkillsCopied = true;
    for (const skill of components.skills) {
      assertSafeSegment(skill, 'Skill');
      linkOrCopy(
        path.join(projectDir, '.bota', 'kit', 'skills', skill),
        path.join(projectDir, '.agents', 'skills', skill),
        'dir',
      );
      written.add(`.agents/skills/${skill}`);
    }
  };

  for (const id of harnessIds) {
    const harness = getHarness(id);
    const outputs = ['AGENTS.md'];

    if (id === 'opencode') {
      const skillOutputs = copySkills(projectDir, '.opencode/skills', components.skills);
      const commandOutputs = copyCommands(projectDir, '.opencode/commands');
      for (const output of [...skillOutputs, ...commandOutputs]) written.add(output);
      outputs.push('.opencode/skills', '.opencode/commands');
    }

    if (id === 'claude-code') {
      fs.writeFileSync(
        path.join(projectDir, 'CLAUDE.md'),
        '# CLAUDE.md\n\nLeia e siga as instruções em `AGENTS.md`.\n\n@AGENTS.md\n',
        'utf8',
      );
      written.add('CLAUDE.md');
      outputs.push('CLAUDE.md');

      const skillOutputs = copySkills(projectDir, '.claude/skills', components.skills);
      const agentOutputs = renderClaudeAgents(projectDir, components.agents);
      const commandOutputs = copyCommands(projectDir, '.claude/commands');
      for (const output of [...skillOutputs, ...agentOutputs, ...commandOutputs]) {
        written.add(output);
      }
      outputs.push('.claude/skills', '.claude/agents', '.claude/commands');
    }

    if (id === 'antigravity') {
      const ruleDir = path.join(projectDir, '.agents', 'rules');
      fs.mkdirSync(ruleDir, { recursive: true });
      const rulePath = path.join(ruleDir, 'bota-core.md');
      fs.writeFileSync(
        rulePath,
        [
          '---',
          'trigger: always_on',
          '---',
          '',
          '# BOTA core',
          '',
          'Leia e siga `AGENTS.md`, `.bota/kit/guardrails/`, `.bota/kit/workflows/planning-mode.md` e `.bota/kit/roles/ROUTING.md`.',
          '',
        ].join('\n'),
        'utf8',
      );
      written.add('.agents/rules/bota-core.md');
      outputs.push('.agents/rules/bota-core.md');
      ensureSharedSkills();
      if (sharedSkillsCopied) outputs.push('.agents/skills');
    }

    if (id === 'codex' || id === 'commandcode' || id === 'deepcode') {
      ensureSharedSkills();
      if (sharedSkillsCopied) outputs.push('.agents/skills');
    }

    manifestEntries.push({ ...harness, outputs });
  }

  const manifestDir = path.join(projectDir, '.bota');
  fs.mkdirSync(manifestDir, { recursive: true });
  fs.writeFileSync(
    path.join(manifestDir, 'harnesses.json'),
    `${JSON.stringify({ harnesses: manifestEntries }, null, 2)}\n`,
    'utf8',
  );
  written.add('.bota/harnesses.json');

  return [...written];
}
