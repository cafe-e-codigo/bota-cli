import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getProjectType,
  stylingLabelFor,
  uiLibraryLabelFor,
} from './catalog.js';
import type {
  ArchitectureId,
  DatabaseId,
  ProjectTypeId,
  StylingId,
  UiLibraryId,
} from './types.js';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(MODULE_DIR, '..', '..');
const AGENTS_TEMPLATE = path.join(REPO_ROOT, 'templates', 'base', 'AGENTS.md');

export interface AgentsInput {
  name: string;
  description: string;
  stack: string;
  projectType: ProjectTypeId;
  styling: StylingId | null;
  uiLibrary: UiLibraryId;
  database: DatabaseId;
  architecture: ArchitectureId;
  internalLanguage?: string;
  externalLanguage?: string;
  referenceSystem?: string;
  parityDocument?: string;
}

export function renderAgentsMd(input: AgentsInput): string {
  const template = fs.readFileSync(AGENTS_TEMPLATE, 'utf8');
  const replacements: Record<string, string> = {
    PROJECT_NAME: input.name,
    DESCRIPTION: input.description,
    STACK: input.stack,
    PROJECT_TYPE: getProjectType(input.projectType).label,
    STYLING: input.styling ? stylingLabelFor(input.styling) : 'não se aplica',
    UI_LIBRARY: uiLibraryLabelFor(input.uiLibrary),
    DATABASE: input.database,
    ARCHITECTURE: input.architecture,
    INTERNAL_LANGUAGE: input.internalLanguage ?? 'en',
    EXTERNAL_LANGUAGE: input.externalLanguage ?? 'pt-BR',
    REFERENCE_SYSTEM: input.referenceSystem ?? 'nenhum',
    PARITY_DOCUMENT: input.parityDocument ?? 'nenhum',
  };
  return template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key: string) => {
    return replacements[key] ?? match;
  });
}
