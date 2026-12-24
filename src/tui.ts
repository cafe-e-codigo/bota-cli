import readline from 'node:readline';
import {
  firstCursor,
  initialCursor,
  lastCursor,
  moveCursor,
  selectableIndexes,
} from './menu-state.js';

export interface UiOptions {
  plain?: boolean;
  noColor?: boolean;
}

export interface MenuOption<T extends string> {
  type: 'option';
  value: T;
  label: string;
  answerLabel?: string;
}

export interface MenuGroup {
  type: 'group';
  label: string;
}

export type MenuEntry<T extends string> = MenuOption<T> | MenuGroup;

interface KeyPress {
  str: string;
  key: {
    name?: string;
    ctrl?: boolean;
    meta?: boolean;
  };
}

export class Tui {
  readonly plain: boolean;
  private readonly colorEnabled: boolean;
  private rawEnabled = false;

  constructor(options: UiOptions = {}) {
    const dumbTerm = process.env.TERM === 'dumb';
    this.plain = Boolean(options.plain);
    const noColor =
      this.plain ||
      Boolean(options.noColor) ||
      Boolean(process.env.NO_COLOR) ||
      dumbTerm;
    this.colorEnabled = Boolean(process.stdout.isTTY) && !noColor;
  }

  get separator(): string {
    return this.plain ? ' | ' : ' · ';
  }

  private paint(code: string, text: string): string {
    return this.colorEnabled ? `\x1b[${code}m${text}\x1b[0m` : String(text);
  }

  dim(text: string): string {
    return this.paint('2', text);
  }

  bold(text: string): string {
    return this.paint('1', text);
  }

  cyan(text: string): string {
    return this.paint('36', text);
  }

  green(text: string): string {
    return this.paint('32', text);
  }

  yellow(text: string): string {
    return this.paint('33', text);
  }

  red(text: string): string {
    return this.paint('31', text);
  }

  private glyphs() {
    return this.plain
      ? {
          pointer: '>',
          radioOn: '(*)',
          radioOff: '( )',
          checkOn: '[x]',
          checkOff: '[ ]',
          tick: 'OK',
          step: '*',
        }
      : {
          pointer: '❯',
          radioOn: '●',
          radioOff: '○',
          checkOn: '[✓]',
          checkOff: '[ ]',
          tick: '✓',
          step: '◇',
        };
  }

  private leaveRaw(): void {
    if (!this.rawEnabled) return;
    this.rawEnabled = false;
    try {
      process.stdin.setRawMode(false);
    } catch {
      // terminal já fechado
    }
  }

  close(): void {
    this.leaveRaw();
    process.stdin.pause();
  }

  private abort(): never {
    this.close();
    process.stdout.write('\n  Cancelado. Nada foi criado.\n\n');
    process.exit(130);
  }

  header(): void {
    console.log('');
    console.log(
      `  ${this.cyan(this.bold('BOTA'))} ${this.dim(`${this.separator}Bootstrap Orientado a Templates e Agentes`)}`,
    );
    console.log(
      `  ${this.dim(`Boto de botas${this.separator}Bota o projeto pra rodar.`)}`,
    );
    console.log('');
  }

  step(text: string): void {
    console.log(`  ${this.cyan(this.glyphs().step)} ${text}`);
  }

  ok(text: string): void {
    console.log(`  ${this.green(this.glyphs().tick)} ${text}`);
  }

  async ask(message: string, defaultValue = ''): Promise<string> {
    this.leaveRaw();
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    const onSigint = () => this.abort();
    rl.on('SIGINT', onSigint);
    try {
      const answer = await new Promise<string>((resolve) => {
        rl.question(
          `  ${this.yellow('?')} ${message} ${this.dim(`[${defaultValue}]`)}: `,
          resolve,
        );
      });
      return answer.trim() || defaultValue;
    } finally {
      rl.off('SIGINT', onSigint);
      rl.close();
    }
  }

  async select<T extends string>(
    message: string,
    entries: MenuEntry<T>[],
    initial: T,
  ): Promise<T> {
    let cursor = initialCursor(entries, initial);

    let rendered = 0;

    const queue: KeyPress[] = [];
    let resolver: ((value: KeyPress) => void) | null = null;
    const onKey = (str: string, key: KeyPress['key'] = {}) => {
      const item = { str, key };
      if (resolver) {
        const resolve = resolver;
        resolver = null;
        resolve(item);
      } else {
        queue.push(item);
      }
    };
    const nextKey = (): Promise<KeyPress> =>
      queue.length > 0
        ? Promise.resolve(queue.shift() as KeyPress)
        : new Promise((resolve) => {
            resolver = resolve;
          });
    const cleanup = () => {
      process.stdin.off('keypress', onKey);
      queue.length = 0;
      resolver = null;
    };

    const glyphs = this.glyphs();

    const draw = () => {
      const lines = [`  ${this.yellow('?')} ${message}`];

      entries.forEach((entry, index) => {
        if (entry.type === 'group') {
          lines.push(`  ${this.bold(entry.label)}`);
          return;
        }
        const active = index === cursor;
        const pointer = active ? this.cyan(glyphs.pointer) : ' ';
        const radio = active ? this.cyan(glyphs.radioOn) : glyphs.radioOff;
        const text = active ? this.bold(entry.label) : entry.label;
        lines.push(`    ${pointer} ${radio} ${text}`);
      });

      const hint = this.plain
        ? 'cima/baixo mover, Enter confirmar'
        : '↑/↓ mover · Enter confirmar';
      lines.push(`    ${this.dim(hint)}`);

      if (rendered > 0) process.stdout.write(`\x1b[${rendered}A`);
      for (const line of lines) process.stdout.write(`\x1b[2K${line}\r\n`);
      rendered = lines.length;
    };

    const finish = (answer: string) => {
      process.stdout.write(`\x1b[${rendered}A`);
      for (let i = 0; i < rendered; i++) {
        process.stdout.write('\x1b[2K\r\n');
      }
      process.stdout.write(`\x1b[${rendered}A`);
      process.stdout.write(
        `  ${this.yellow('?')} ${message} ${this.cyan(answer)}\r\n`,
      );
      cleanup();
      this.leaveRaw();
    };

    process.stdin.on('keypress', onKey);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    this.rawEnabled = true;
    draw();

    while (true) {
      const { key, str } = await nextKey();

      if (key.ctrl && key.name === 'c') this.abort();

      if (key.name === 'up' || key.name === 'k') {
        cursor = moveCursor(entries, cursor, -1);
        draw();
        continue;
      }
      if (key.name === 'down' || key.name === 'j') {
        cursor = moveCursor(entries, cursor, 1);
        draw();
        continue;
      }
      if (key.name === 'home') {
        cursor = firstCursor(entries);
        draw();
        continue;
      }
      if (key.name === 'end') {
        cursor = lastCursor(entries);
        draw();
        continue;
      }
      if (key.name === 'return' || key.name === 'enter') {
        const entry = entries[cursor];
        if (!entry || entry.type !== 'option') continue;
        finish(entry.answerLabel ?? entry.label);
        return entry.value;
      }

      void str;
    }
  }

  async multiselect<T extends string>(
    message: string,
    entries: MenuEntry<T>[],
    initial: T[],
  ): Promise<T[]> {
    const indexes = selectableIndexes(entries);
    if (indexes.length === 0) {
      throw new Error('Menu sem opções selecionáveis');
    }

    const selectableValues: T[] = [];
    for (const index of indexes) {
      const entry = entries[index];
      if (entry?.type === 'option') selectableValues.push(entry.value);
    }

    const initialValue = initial.find((value) => selectableValues.includes(value));
    let cursor = initialCursor(entries, initialValue ?? (selectableValues[0] as T));
    const checked = new Set<T>(
      initial.filter((value) => selectableValues.includes(value)),
    );
    let rendered = 0;

    const queue: KeyPress[] = [];
    let resolver: ((value: KeyPress) => void) | null = null;
    const onKey = (str: string, key: KeyPress['key'] = {}) => {
      const item = { str, key };
      if (resolver) {
        const resolve = resolver;
        resolver = null;
        resolve(item);
      } else {
        queue.push(item);
      }
    };
    const nextKey = (): Promise<KeyPress> =>
      queue.length > 0
        ? Promise.resolve(queue.shift() as KeyPress)
        : new Promise((resolve) => {
            resolver = resolve;
          });
    const cleanup = () => {
      process.stdin.off('keypress', onKey);
      queue.length = 0;
      resolver = null;
    };

    const glyphs = this.glyphs();

    const draw = () => {
      const lines = [`  ${this.yellow('?')} ${message}`];

      entries.forEach((entry, index) => {
        if (entry.type === 'group') {
          lines.push(`  ${this.bold(entry.label)}`);
          return;
        }
        const active = index === cursor;
        const pointer = active ? this.cyan(glyphs.pointer) : ' ';
        const box = checked.has(entry.value)
          ? this.green(glyphs.checkOn)
          : this.dim(glyphs.checkOff);
        const text = active
          ? this.bold(entry.label)
          : checked.has(entry.value)
            ? entry.label
            : this.dim(entry.label);
        lines.push(`    ${pointer} ${box} ${text}`);
      });

      const hint = this.plain
        ? 'cima/baixo mover, Espaço marcar, A alternar todos, Enter confirmar'
        : '↑/↓ mover · Espaço marcar · A alternar todos · Enter confirmar';
      lines.push(`    ${this.dim(hint)}`);

      if (rendered > 0) process.stdout.write(`\x1b[${rendered}A`);
      for (const line of lines) process.stdout.write(`\x1b[2K${line}\r\n`);
      rendered = lines.length;
    };

    const finish = (answer: string) => {
      process.stdout.write(`\x1b[${rendered}A`);
      for (let i = 0; i < rendered; i++) {
        process.stdout.write('\x1b[2K\r\n');
      }
      process.stdout.write(`\x1b[${rendered}A`);
      process.stdout.write(
        `  ${this.yellow('?')} ${message} ${this.cyan(answer)}\r\n`,
      );
      cleanup();
      this.leaveRaw();
    };

    process.stdin.on('keypress', onKey);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    this.rawEnabled = true;
    draw();

    while (true) {
      const { key, str } = await nextKey();

      if (key.ctrl && key.name === 'c') this.abort();

      if (key.name === 'up' || key.name === 'k') {
        cursor = moveCursor(entries, cursor, -1);
        draw();
        continue;
      }
      if (key.name === 'down' || key.name === 'j') {
        cursor = moveCursor(entries, cursor, 1);
        draw();
        continue;
      }
      if (key.name === 'home') {
        cursor = firstCursor(entries);
        draw();
        continue;
      }
      if (key.name === 'end') {
        cursor = lastCursor(entries);
        draw();
        continue;
      }
      if (key.name === 'space' || str === ' ') {
        const entry = entries[cursor];
        if (entry?.type === 'option') {
          if (checked.has(entry.value)) checked.delete(entry.value);
          else checked.add(entry.value);
          draw();
        }
        continue;
      }
      if ((key.name === 'a' || str === 'a') && !key.ctrl && !key.meta) {
        if (checked.size === selectableValues.length) checked.clear();
        else for (const value of selectableValues) checked.add(value);
        draw();
        continue;
      }
      if (key.name === 'return' || key.name === 'enter') {
        const chosen = selectableValues.filter((value) => checked.has(value));
        const labels = chosen.map((value) => {
          for (const entry of entries) {
            if (entry.type === 'option' && entry.value === value) {
              return entry.answerLabel ?? entry.label;
            }
          }
          return value;
        });
        finish(labels.length > 0 ? labels.join(', ') : 'nenhum');
        return chosen;
      }
    }
  }
}
