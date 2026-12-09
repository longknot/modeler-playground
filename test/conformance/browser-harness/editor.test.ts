import { expect, it } from 'vitest';
import { scanDslToken } from '../../../src/dsl-tokens.js';

it('[RND-R079] colors DSL tokens and counts only structural braces', () => {
  const state = { block: false, depth: 0 };
  const scan = (text: string) => {
    const styles = [];
    let pos = 0;
    while (pos < text.length) {
      const r = scanDslToken(text, pos, state);
      expect(r.end).toBeGreaterThan(pos);
      styles.push(r.style);
      pos = r.end;
    }
    return styles;
  };
  expect(scan('rule SCENE { // }')).toContain('keyword');
  expect(state.depth).toBe(1);
  expect(scan('/* {')).toContain('comment');
  expect(state.block).toBe(true);
  scan('} */');
  expect(state.depth).toBe(1);
  expect(scan('x -1.5 MATERIAL { metallicity $metal }')).toContain('variableName');
  expect(state.depth).toBe(1);
  expect(scan('"}"')).toContain('string');
  expect(state.depth).toBe(1);
  expect(scan("'}'")).toContain('string');
  expect(state.depth).toBe(1);
  scan('}');
  expect(state.depth).toBe(0);
});
