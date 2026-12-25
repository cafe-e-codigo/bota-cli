import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  DEFAULT_HARNESSES,
  getHarness,
  harnesses,
  renderHarnesses,
} from '../src/harnesses.js';

function tempProject(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bota-harness-'));
}

function prepareKit(dir: string): void {
  const skillDir = path.join(dir, '.bota', 'kit', 'skills', 'planning-mode');
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(
    path.join(skillDir, 'SKILL.md'),
    '---\nname: planning-mode\ndescription: Planning\n---\n\n# Planning\n',
  );

  const agentsDir = path.join(dir, '.bota', 'kit', 'agents');
  fs.mkdirSync(agentsDir, { recursive: true });
  fs.writeFileSync(
    path.join(agentsDir, 'software-architect.md'),
    '---\nname: software-architect\ndescription: >-\n  Arquitetura\n---\n\n# Software Architect\n',
  );

  const commandsDir = path.join(dir, '.bota', 'kit', 'commands');
  fs.mkdirSync(commandsDir, { recursive: true });
  fs.writeFileSync(path.join(commandsDir, 'plan.md'), 'Plan $ARGUMENTS\n');
}

const components = {
  skills: ['planning-mode'],
  stackSkills: [],
  agents: ['software-architect'],
};

test('catálogo de harnesses tem os seis alvos previstos', () => {
  assert.deepEqual(
    harnesses.map((harness) => harness.id),
    ['opencode', 'claude-code', 'antigravity', 'codex', 'commandcode', 'deepcode'],
  );
  assert.deepEqual(DEFAULT_HARNESSES, ['opencode']);
  assert.equal(getHarness('opencode').label, 'OpenCode');
  assert.throws(() => getHarness('inexistente'), /desconhecido/);
});

test('renderHarnesses gera arquivos reais por adaptador e manifesto', () => {
  const dir = tempProject();
  try {
    prepareKit(dir);
    const written = renderHarnesses(
      dir,
      ['opencode', 'claude-code', 'antigravity', 'codex', 'commandcode', 'deepcode'],
      components,
    );

    assert.ok(written.includes('CLAUDE.md'));
    assert.ok(written.includes('.opencode/skills/planning-mode'));
    assert.ok(written.includes('.opencode/agents/software-architect.md'));
    assert.ok(written.includes('.opencode/commands/plan.md'));
    assert.ok(written.includes('.claude/skills/planning-mode'));
    assert.ok(written.includes('.claude/agents/software-architect.md'));
    assert.ok(written.includes('.claude/commands/plan.md'));
    assert.ok(written.includes('.agents/skills/planning-mode'));
    assert.ok(written.includes('.agents/agents/software-architect.md'));
    assert.ok(written.includes('.agents/rules/bota-core.md'));
    assert.ok(written.includes('.bota/harnesses.json'));

    const claude = fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8');
    assert.match(claude, /@AGENTS\.md/);

    const claudeAgent = fs.readFileSync(
      path.join(dir, '.claude', 'agents', 'software-architect.md'),
      'utf8',
    );
    assert.match(claudeAgent, /name: software-architect/);
    assert.doesNotMatch(claudeAgent, /category:/);
    assert.doesNotMatch(claudeAgent, /skills:/);

    const opencodeAgent = fs.readFileSync(
      path.join(dir, '.opencode', 'agents', 'software-architect.md'),
      'utf8',
    );
    assert.match(opencodeAgent, /name: software-architect/);
    assert.match(opencodeAgent, /mode: subagent/);
    assert.match(opencodeAgent, /description: ".*Arquitetura.*"/);
    assert.match(opencodeAgent, /# Software Architect/);

    const antigravityAgent = fs.readFileSync(
      path.join(dir, '.agents', 'agents', 'software-architect.md'),
      'utf8',
    );
    assert.match(antigravityAgent, /name: software-architect/);
    assert.match(antigravityAgent, /subagent: true/);
    assert.match(antigravityAgent, /mainAgent: false/);
    assert.match(antigravityAgent, /# Software Architect/);

    const opencodeSkillLink = path.join(dir, '.opencode', 'skills', 'planning-mode');
    const stat = fs.lstatSync(opencodeSkillLink);
    assert.ok(stat.isSymbolicLink() || stat.isDirectory());

    const rule = fs.readFileSync(
      path.join(dir, '.agents', 'rules', 'bota-core.md'),
      'utf8',
    );
    assert.match(rule, /trigger: always_on/);
    assert.match(rule, /AGENTS\.md/);

    const manifest = JSON.parse(
      fs.readFileSync(path.join(dir, '.bota', 'harnesses.json'), 'utf8'),
    ) as { harnesses: Array<{ id: string; fallback: boolean; outputs: string[] }> };
    assert.equal(manifest.harnesses.length, 6);
    const deepcode = manifest.harnesses.find((entry) => entry.id === 'deepcode');
    assert.equal(deepcode?.fallback, true);
    assert.ok(deepcode?.outputs.includes('.agents/skills'));
    const opencode = manifest.harnesses.find((entry) => entry.id === 'opencode');
    assert.ok(opencode?.outputs.includes('.opencode/agents'));
    const antigravity = manifest.harnesses.find((entry) => entry.id === 'antigravity');
    assert.ok(antigravity?.outputs.includes('.agents/agents'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
