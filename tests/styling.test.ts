import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  configureAngularStyling,
  configureNextStyling,
  configureNuxtTailwind,
  configureViteShadcnAliases,
  configureViteTailwind,
} from '../src/styling.js';

function tempProject(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bota-styling-'));
}

test('configureViteTailwind injeta import, plugin e CSS', () => {
  const dir = tempProject();
  try {
    fs.writeFileSync(
      path.join(dir, 'vite.config.ts'),
      `import react from '@vitejs/plugin-react'\nimport { defineConfig } from 'vite'\n\nexport default defineConfig({\n  plugins: [react()],\n})\n`,
    );
    fs.mkdirSync(path.join(dir, 'src'));
    fs.writeFileSync(path.join(dir, 'src', 'index.css'), 'body { margin: 0; }\n');

    configureViteTailwind(dir, 'src/index.css');

    const config = fs.readFileSync(path.join(dir, 'vite.config.ts'), 'utf8');
    assert.match(config, /import tailwindcss from '@tailwindcss\/vite'/);
    assert.match(config, /plugins: \[react\(\), tailwindcss\(\)\]/);
    const css = fs.readFileSync(path.join(dir, 'src', 'index.css'), 'utf8');
    assert.match(css, /@import "tailwindcss";/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('configureNuxtTailwind adiciona import, css, vite plugin e arquivo css', () => {
  const dir = tempProject();
  try {
    fs.writeFileSync(
      path.join(dir, 'nuxt.config.ts'),
      `// nuxt\nexport default defineNuxtConfig({\n  compatibilityDate: '2025-07-15',\n  devtools: { enabled: true }\n})\n`,
    );

    configureNuxtTailwind(dir);

    const config = fs.readFileSync(path.join(dir, 'nuxt.config.ts'), 'utf8');
    assert.match(config, /import tailwindcss from '@tailwindcss\/vite'/);
    assert.match(config, /css: \['~\/assets\/css\/main\.css'\]/);
    assert.match(config, /plugins: \[tailwindcss\(\)\]/);
    const cssPath = path.join(dir, 'app', 'assets', 'css', 'main.css');
    assert.equal(fs.existsSync(cssPath), true);
    assert.match(fs.readFileSync(cssPath, 'utf8'), /@import "tailwindcss";/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('configureViteShadcnAliases adiciona paths e alias @ no Vite', () => {
  const dir = tempProject();
  try {
    fs.writeFileSync(
      path.join(dir, 'vite.config.ts'),
      `import react from '@vitejs/plugin-react'\nimport { defineConfig } from 'vite'\n\nexport default defineConfig({\n  plugins: [react()],\n})\n`,
    );
    fs.writeFileSync(
      path.join(dir, 'tsconfig.json'),
      JSON.stringify({ files: [], references: [] }),
    );
    fs.writeFileSync(
      path.join(dir, 'tsconfig.app.json'),
      `{\n  "compilerOptions": {\n    "target": "es2023"\n  },\n  "include": ["src"]\n}\n`,
    );

    configureViteShadcnAliases(dir);

    const tsconfig = JSON.parse(
      fs.readFileSync(path.join(dir, 'tsconfig.json'), 'utf8'),
    ) as { compilerOptions?: { paths?: Record<string, string[]> } };
    assert.deepEqual(tsconfig.compilerOptions?.paths, { '@/*': ['./src/*'] });

    const appConfig = fs.readFileSync(path.join(dir, 'tsconfig.app.json'), 'utf8');
    assert.match(appConfig, /"paths": \{ "@\/\*": \[".\/src\/\*"\] \}/);

    const viteConfig = fs.readFileSync(path.join(dir, 'vite.config.ts'), 'utf8');
    assert.match(viteConfig, /import path from 'node:path'/);
    assert.match(viteConfig, /import\.meta\.dirname/);
    assert.match(viteConfig, /'@': path\.resolve/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('configureNextStyling exige a presença ou ausência de Tailwind', () => {
  const dir = tempProject();
  try {
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ devDependencies: { tailwindcss: '^4.0.0' } }),
    );
    assert.doesNotThrow(() => configureNextStyling(dir, 'tailwind'));
    assert.throws(() => configureNextStyling(dir, 'standard'), /sem Tailwind/);

    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ dependencies: {} }));
    assert.doesNotThrow(() => configureNextStyling(dir, 'standard'));
    assert.throws(() => configureNextStyling(dir, 'tailwind'), /deveria ter Tailwind/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('configureAngularStyling valida dependência e .postcssrc.json', () => {
  const dir = tempProject();
  try {
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ devDependencies: { tailwindcss: '^4.0.0' } }),
    );
    fs.writeFileSync(path.join(dir, '.postcssrc.json'), '{"plugins":{}}\n');
    assert.doesNotThrow(() => configureAngularStyling(dir, 'tailwind'));
    assert.throws(() => configureAngularStyling(dir, 'standard'), /não deveria/);

    fs.rmSync(path.join(dir, '.postcssrc.json'));
    assert.throws(() => configureAngularStyling(dir, 'tailwind'), /deveria ter/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
