import {
  stylesheetImportLine,
  TAILWIND_CSS_IMPORT,
  TAILWIND_DEPENDENCIES,
  TAILWIND_VITE_IMPORT,
  TAILWIND_VITE_PLUGIN,
  tailwindSourceLine,
} from './tailwind.ts';

describe('Tailwind v4 lines', () => {
  it('pins the measured v4 ranges per framework', () => {
    expect(TAILWIND_DEPENDENCIES).toEqual({
      common: { tailwindcss: '^4.3.5' },
      'react-vite': { '@tailwindcss/vite': '^4.3.5' },
      next: { '@tailwindcss/postcss': '^4.3.5', postcss: '^8.5.34' },
    });
  });

  it('spells the lines the generator inserts', () => {
    expect(TAILWIND_CSS_IMPORT).toBe('@import "tailwindcss";');
    expect(tailwindSourceLine('../../libs')).toBe('@source "../../libs";');
    expect(TAILWIND_VITE_IMPORT).toBe("import tailwindcss from '@tailwindcss/vite';");
    expect(TAILWIND_VITE_PLUGIN).toBe('tailwindcss()');
    expect(stylesheetImportLine('./styles/index.css')).toBe("import './styles/index.css';");
  });
});
