import { describe, expect, it } from 'vitest';
import { changeLines, nextVersion, prependChangelog, setConfigVersion } from './release.ts';

describe('release versions', () => {
  const dec = new Date(Date.UTC(2026, 11, 9));
  it('counts up within the month and starts again in a new one', () => {
    expect(nextVersion([], dec)).toBe('2026.12.0');
    expect(nextVersion(['v2026.12.0', 'v2026.12.1', 'v2026.11.7', 'v0.1.0'], dec)).toBe('2026.12.2');
    expect(nextVersion(['v2026.12.9', 'v2026.12.10'], dec)).toBe('2026.12.11');
    expect(nextVersion(['v2026.12.4'], new Date(Date.UTC(2027, 0, 1)))).toBe('2027.1.0');
  });

  it('writes the version into config.yaml', () => {
    expect(setConfigVersion('name: X\nversion: "0.0.0"\nslug: x\n', '2026.12.1')).toBe('name: X\nversion: "2026.12.1"\nslug: x\n');
    expect(() => setConfigVersion('name: X\n', '1')).toThrow();
  });

  it('lists merged pull requests in the changelog', () => {
    const lines = changeLines([
      { subject: 'Merge pull request #7 from me/branch', body: 'Package as a Home Assistant app\n\nmore' },
      { subject: 'Release v2026.12.0', body: '' },
      { subject: 'Fix the knight', body: '' },
    ]);
    expect(lines).toEqual(['Package as a Home Assistant app (#7)', 'Fix the knight']);
    expect(prependChangelog('# Changelog\n\n## 2026.12.0\n\n- Old\n', '2026.12.1', lines)).toBe(
      '# Changelog\n\n## 2026.12.1\n\n- Package as a Home Assistant app (#7)\n- Fix the knight\n\n## 2026.12.0\n\n- Old\n',
    );
  });
});
