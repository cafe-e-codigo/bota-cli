import type {
  ExtraId,
  ProjectTypeId,
  SelectedComponents,
  StackSelection,
} from './types.js';

export const coreSkills = [
  'planning-mode',
  'brainstorming',
  'writing-plans',
  'executing-plans',
  'test-driven-development',
  'diagnosing-bugs',
  'requesting-code-review',
  'receiving-code-review',
  'verification-before-completion',
  'clean-architecture',
  'architecture-ddd',
  'domain-modeling',
  'codebase-design',
  'architecture-documentation',
  'c4-model-architecture',
  'clean-code-reusability',
  'empirical-software-design',
  'code-review-practices',
  'secure-by-design',
  'security-architecture-patterns',
  'threat-modeler',
  'owasp-top-10-2025',
  'documentation-designer',
];

export const coreAgents = [
  'software-architect',
  'project-reviewer',
  'qa-testing-specialist',
  'security-architect',
  'documenter',
];

const languageSkills: Record<string, string[]> = {
  ts: ['framework-testing-javascript'],
  php: ['framework-testing'],
  python: ['framework-testing-python'],
  go: ['framework-testing'],
  rust: ['framework-testing'],
  markdown: [],
};

const frameworkSkills: Record<string, string[]> = {
  nest: ['framework-rest-api'],
  fastify: ['framework-rest-api'],
  laravel: [],
  symfony: [],
  fastapi: [],
  django: [],
  react: ['framework-react', 'ui-ux-principles', 'web-accessibility-wcag'],
  vue: ['framework-vue', 'ui-ux-principles', 'web-accessibility-wcag'],
  angular: ['ui-ux-principles', 'web-accessibility-wcag'],
  next: ['framework-react', 'ui-ux-principles', 'web-accessibility-wcag'],
  nuxt: ['framework-vue', 'ui-ux-principles', 'web-accessibility-wcag'],
};

const fullstackWebFrameworks = new Set(['next', 'nuxt']);

export function buildSelection(
  stack: StackSelection,
  projectType: ProjectTypeId = 'api',
  extras: ExtraId[] = [],
  database: string = 'none',
): SelectedComponents {
  const skills = new Set(coreSkills);
  const stackSkills = new Set<string>();
  const agents = new Set(coreAgents);

  for (const skill of languageSkills[stack.language.id] ?? []) {
    stackSkills.add(skill);
  }

  if (stack.framework) {
    for (const skill of frameworkSkills[stack.framework.id] ?? []) {
      stackSkills.add(skill);
    }

    if (projectType === 'api') {
      stackSkills.add('api-design');
      stackSkills.add('framework-rest-api');
      agents.add('backend-developer');
    }
  }

  if (projectType === 'web') {
    stackSkills.add('ui-design-craftsmanship');
    agents.add('frontend-developer');
    agents.add('ui-designer');
    agents.add('ux-designer');
    if (stack.framework && fullstackWebFrameworks.has(stack.framework.id)) {
      agents.add('backend-developer');
      agents.add('fullstack-developer');
    }
  }

  if (projectType === 'cli' || projectType === 'lib') {
    agents.add('fullstack-developer');
  }

  if (
    extras.includes('docker') ||
    extras.includes('ci') ||
    extras.includes('integration-tests')
  ) {
    agents.add('devops-engineer');
    stackSkills.add('software-supply-chain-security');
  }
  if (database !== 'none') {
    agents.add('dba-specialist');
  }

  if (extras.includes('integration-tests')) {
    stackSkills.add('framework-testing');
  }
  if (extras.includes('ui-ux')) {
    stackSkills.add('ui-ux-principles');
    stackSkills.add('ui-design-craftsmanship');
    stackSkills.add('web-accessibility-wcag');
    agents.add('ui-designer');
    agents.add('ux-designer');
  }
  if (extras.includes('security-asvs')) {
    stackSkills.add('appsec-owasp-asvs');
    stackSkills.add('sast-code-review');
    stackSkills.add('software-supply-chain-security');
  }

  for (const skill of stackSkills) skills.add(skill);

  return {
    skills: [...skills],
    stackSkills: [...stackSkills],
    agents: [...agents],
  };
}
