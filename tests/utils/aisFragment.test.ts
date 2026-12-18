import { describe, expect, it } from 'vitest';
import { FragmentAssembler, nmeaChecksumCompute } from '../../utils/ais';

function splitPayload(payload: string): [string, string] {
  const half = Math.ceil(payload.length / 2);
  return [payload.slice(0, half), payload.slice(half)];
}

function fragment(channel: 'A' | 'B', count: number, partNum: number, id: number, payload: string): string {
  const body = `AIVDM,${count},${partNum},${id},${channel},${payload},0`;
  return `!${body}*${nmeaChecksumCompute(body)}`;
}

describe('FragmentAssembler — multi-part AIVDM reassembly', () => {
  const src = '!AIVDM,1,1,,A,15M67FC000G?ufbE`FepT@3n00Sa,0*5C'; // SF Bay, type 1
  const srcPayload = src.split(',')[5];

  it('reassembles fragments of one sentence and returns the parsed fix', () => {
    const assembler = new FragmentAssembler();
    const [p1, p2] = splitPayload(srcPayload);
    const f1 = fragment('A', 2, 1, 9, p1);
    const f2 = fragment('A', 2, 2, 9, p2);
    const fixes = [f1, f2].map((l) => assembler.ingest(l)).filter((x) => x !== null);
    expect(fixes).toHaveLength(1);
    expect(fixes[0].type).toBe(1);
    expect(fixes[0].mmsi).toBe(366053209);
  });

  it('keeps separate sessions per channel/id', () => {
    const assembler = new FragmentAssembler();
    const [p1, p2] = splitPayload(srcPayload);
    const f1 = fragment('A', 2, 1, 9, p1);
    const f1b = fragment('A', 2, 2, 9, p2);
    const other = fragment('B', 2, 1, 42, '00000000000000000000000000000000000000000000000000');
    let hits = 0;
    [f1, f1b, other].forEach((l) => { if (assembler.ingest(l)) hits += 1; });
    expect(hits).toBe(1); // only the session whose parts are all present completes
  });

  it('returns null for single-part sentences', () => {
    const assembler = new FragmentAssembler();
    expect(assembler.ingest(src)).toBeNull();
  });
});
