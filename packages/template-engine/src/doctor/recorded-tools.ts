import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { StylesheetFiles } from '../tailwind/loaded-stylesheets.ts';

/** The apps toolkit.config.json records under `<key>.projects` (add-tailwind, add-storybook). */
export function recordedToolProjects(root: string, key: 'tailwind' | 'storybook'): string[] {
  try {
    const config: unknown = JSON.parse(readFileSync(join(root, 'toolkit.config.json'), 'utf-8'));
    const section = typeof config === 'object' && config !== null ? (config as Record<string, unknown>)[key] : undefined;
    const projects = typeof section === 'object' && section !== null ? (section as Record<string, unknown>)['projects'] : undefined;
    return Array.isArray(projects) ? projects.filter((entry): entry is string => typeof entry === 'string') : [];
  } catch {
    return [];
  }
}

/** The workspace on disk, read the way the generators read their Tree. */
export function diskFiles(root: string): StylesheetFiles {
  return {
    read: (path) => {
      try {
        return readFileSync(join(root, path), 'utf-8');
      } catch {
        return null;
      }
    },
    children: (dir) => {
      try {
        return readdirSync(join(root, dir));
      } catch {
        return [];
      }
    },
    isFile: (path) => {
      try {
        return statSync(join(root, path)).isFile();
      } catch {
        // a broken link: nothing to read
        return true;
      }
    },
  };
}
