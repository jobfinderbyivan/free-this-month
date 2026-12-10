// Spec 2.4.6 test vectors, plus the glyph coverage the interface depends on. Run: node test/icon.test.js
import { webcrypto } from 'node:crypto';
import assert from 'node:assert/strict';
globalThis.crypto ??= webcrypto;
const { segments, charColor, mix, stops, clean, SLOTS, SUBS, MAX } = await import('../site/icon.js');
const { GLYPHS, MARKS, text } = await import('../site/glyphs.js');
const { NAME_GLYPHS, NAME_MARKS, nameText } = await import('../site/namefont.js');

const show = segs => segs.map(s => s.map(([c, h]) => c + '#' + h).join(' ')).join(' | ');
const vectors = {
  'A': 'A#9EDAC2',
  'Jo': 'J#C9E0BF | o#C4F5DD',
  'Levi': 'L#91FDFE e#C2EDFE | v#FEDBFE i#CDF7B3',
  'Mary': 'M#FFD8C6 a#9EDAC2 | r#C7E49B y#EBD88A',
  'Kayla': 'K#FFC7A3 a#9EDAC2 | y#EBD88A l#91FDFE | a#9EDAC2',
  'Christopher': 'C#B2D7ED h#FCA9BD r#C7E49B | i#CDF7B3 s#BFBCFC t#9AC8FD | o#C4F5DD p#AAD795 h#FCA9BD | e#C2EDFE r#C7E49B',
  'José': 'J#C9E0BF o#C4F5DD | s#BFBCFC é#C2EDFE',
  'x_99': 'x#D7D7FB _#D0DEE0 | 9#A9C9C3 9#A9C9C3',
};
for (const [name, want] of Object.entries(vectors)) assert.equal(show(await segments(name)), want, name);
for (const v of ['MARY', '  mary  ']) assert.equal(show(await segments(v)).toUpperCase(), vectors.Mary.toUpperCase(), v);
assert.equal(show(await segments('Mary Ann')), show(await segments('MaryAnn')));
assert.equal(await charColor('Д'), SLOTS[4]);
assert.equal(await charColor('あ'), SLOTS[12]);
assert.equal(await charColor('Ω'), SLOTS[0]);
assert.deepEqual(await segments('   '), []);

// Mixing two near-opposite pastels in OKLCH stays pastel (spec 2.4.6), and stops cover the circle.
assert.notEqual(mix('FDC2D0', '88EDDA', 0.5), 'c8c8c8');
const st = stops(await segments('Christopher'));
assert.equal(st[0][0], 0);
assert.equal(st.at(-1)[0], 360);
assert.ok(st.length >= 32);

// Input filter: allowed characters only, 24 non-space characters at most.
assert.equal(clean('Mary <3 Ann!'), 'Mary 3 Ann!');
assert.equal([...clean('a'.repeat(30))].length, MAX);

// Every character a name may hold without a hash has a glyph, and drawing never throws.
for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' + SUBS) assert.ok(GLYPHS[c], 'glyph ' + c);
for (const m of ['́', '̀', '̂', '̈', '̃', '̊', '̧', '̌', '̄']) assert.ok(MARKS[m]);
assert.match(text('José Д ß'), /^<svg/);
// The same for the names' own lettering, which also colours each letter and never puts a NaN in a path.
for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' + SUBS) assert.ok(NAME_GLYPHS[c], 'name glyph ' + c);
for (const m of Object.keys(MARKS)) assert.ok(NAME_MARKS[m], 'name mark ' + m.codePointAt(0).toString(16));
const drawn = nameText('José Max_99 Д ß', () => '#123456');
assert.match(drawn, /^<svg class="nt"/);
assert.ok(!/NaN|undefined/.test(drawn));
assert.ok(drawn.includes('stroke="#123456"'));
const { LOOKS, looked } = await import('../site/namelooks.js');
for (const i of LOOKS.keys()) assert.ok(!/NaN|undefined/.test(looked('José Max_99 Д ß', i, () => '#123456')), 'look ' + (i + 1));
console.log('icon + glyph tests passed');
