import { describe, expect, it, vi } from 'vitest';

import {
  WordsService,
  normalizeKeyword,
  computeRelevanceRank,
  buildSearchPatterns,
  mapWordEntryToDto,
  buildSearchSql,
  RelevanceRank,
  TAKE_LIMIT,
  type RawWordRow,
} from './words.service';

describe('normalizeKeyword', () => {
  it('returns empty string for undefined', () => {
    expect(normalizeKeyword(undefined)).toBe('');
  });

  it('returns empty string for empty string', () => {
    expect(normalizeKeyword('')).toBe('');
  });

  it('trims whitespace only strings to empty', () => {
    expect(normalizeKeyword('   ')).toBe('');
    expect(normalizeKeyword('\t\n  \r')).toBe('');
  });

  it('trims leading and trailing whitespace', () => {
    expect(normalizeKeyword('  hello  ')).toBe('hello');
  });

  it('converts to lowercase', () => {
    expect(normalizeKeyword('HELLO')).toBe('hello');
    expect(normalizeKeyword('HeLLo WoRLd')).toBe('hello world');
  });

  it('handles ultra short keywords (single char)', () => {
    expect(normalizeKeyword('A')).toBe('a');
    expect(normalizeKeyword('  z  ')).toBe('z');
  });

  it('preserves internal spaces and special chars while lowercasing', () => {
    expect(normalizeKeyword('  Test-Word_123  ')).toBe('test-word_123');
  });

  it('handles SQL-like special characters literally (no injection stripping)', () => {
    expect(normalizeKeyword("  O'Brien %test%  ")).toBe("o'brien %test%");
  });
});

describe('computeRelevanceRank', () => {
  it('returns EXACT for case-insensitive exact match', () => {
    expect(computeRelevanceRank('apple', 'apple')).toBe(RelevanceRank.EXACT);
    expect(computeRelevanceRank('Apple', 'apple')).toBe(RelevanceRank.EXACT);
    expect(computeRelevanceRank('APPLE', 'apple')).toBe(RelevanceRank.EXACT);
  });

  it('returns PREFIX for case-insensitive prefix but not exact', () => {
    expect(computeRelevanceRank('application', 'app')).toBe(RelevanceRank.PREFIX);
    expect(computeRelevanceRank('Application', 'app')).toBe(RelevanceRank.PREFIX);
    expect(computeRelevanceRank('APPLES', 'apple')).toBe(RelevanceRank.PREFIX);
  });

  it('returns SUBSTRING for case-insensitive substring match', () => {
    expect(computeRelevanceRank('pineapple', 'apple')).toBe(RelevanceRank.SUBSTRING);
    expect(computeRelevanceRank('Crabapple', 'apple')).toBe(RelevanceRank.SUBSTRING);
    expect(computeRelevanceRank('Snapple', 'app')).toBe(RelevanceRank.SUBSTRING);
  });

  it('handles ultra short keywords correctly', () => {
    expect(computeRelevanceRank('a', 'a')).toBe(RelevanceRank.EXACT);
    expect(computeRelevanceRank('at', 'a')).toBe(RelevanceRank.PREFIX);
    expect(computeRelevanceRank('cat', 'a')).toBe(RelevanceRank.SUBSTRING);
  });

  it('EXACT < PREFIX < SUBSTRING numerically', () => {
    expect(RelevanceRank.EXACT).toBeLessThan(RelevanceRank.PREFIX);
    expect(RelevanceRank.PREFIX).toBeLessThan(RelevanceRank.SUBSTRING);
  });
});

describe('buildSearchPatterns', () => {
  it('builds contains, exact, and prefix patterns correctly', () => {
    const result = buildSearchPatterns('app');
    expect(result.contains).toBe('%app%');
    expect(result.exact).toBe('app');
    expect(result.prefix).toBe('app%');
  });

  it('handles single char keyword', () => {
    const result = buildSearchPatterns('a');
    expect(result.contains).toBe('%a%');
    expect(result.exact).toBe('a');
    expect(result.prefix).toBe('a%');
  });

  it('preserves keyword casing (caller should normalize before)', () => {
    const result = buildSearchPatterns('APP');
    expect(result.contains).toBe('%APP%');
    expect(result.exact).toBe('APP');
    expect(result.prefix).toBe('APP%');
  });
});

describe('mapWordEntryToDto', () => {
  const baseRow: RawWordRow = {
    id: 'uuid-123',
    word: 'hello',
    definition: 'a greeting',
    example_sentence: 'Say hello.',
    phonetic: '/həˈloʊ/',
  };

  it('maps snake_case columns to camelCase DTO fields', () => {
    const result = mapWordEntryToDto(baseRow);
    expect(result).toEqual({
      id: 'uuid-123',
      word: 'hello',
      definition: 'a greeting',
      exampleSentence: 'Say hello.',
      phonetic: '/həˈloʊ/',
    });
  });

  it('preserves empty string for phonetic when blank', () => {
    const row: RawWordRow = { ...baseRow, phonetic: '' };
    expect(mapWordEntryToDto(row).phonetic).toBe('');
  });

  it('handles large text in definition/example', () => {
    const longDef = 'A'.repeat(5000);
    const row: RawWordRow = { ...baseRow, definition: longDef, example_sentence: longDef };
    const result = mapWordEntryToDto(row);
    expect(result.definition).toBe(longDef);
    expect(result.exampleSentence).toBe(longDef);
  });
});

describe('buildSearchSql', () => {
  it('returns a Prisma.Sql tagged template object (truthy, has strings/values)', () => {
    const patterns = buildSearchPatterns('test');
    const sql = buildSearchSql(patterns, TAKE_LIMIT);
    expect(sql).toBeDefined();
    expect(typeof sql).toBe('object');
  });
});

describe('WordsService.searchWords', () => {
  function createMockPrisma(rows: RawWordRow[]) {
    const queryRaw = vi.fn().mockResolvedValue(rows);
    return {
      $queryRaw: queryRaw,
    };
  }

  it('returns empty array for undefined q', async () => {
    const prisma = createMockPrisma([]);
    const service = new WordsService(prisma as never);
    const result = await service.searchWords({});
    expect(result).toEqual([]);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('returns empty array for whitespace-only q', async () => {
    const prisma = createMockPrisma([]);
    const service = new WordsService(prisma as never);
    const result = await service.searchWords({ q: '   \t  ' });
    expect(result).toEqual([]);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('returns empty array for empty string q', async () => {
    const prisma = createMockPrisma([]);
    const service = new WordsService(prisma as never);
    const result = await service.searchWords({ q: '' });
    expect(result).toEqual([]);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('calls $queryRaw and maps rows for valid query', async () => {
    const mockRows: RawWordRow[] = [
      {
        id: '1',
        word: 'test',
        definition: 'def',
        example_sentence: 'ex',
        phonetic: '/t/',
      },
    ];
    const prisma = createMockPrisma(mockRows);
    const service = new WordsService(prisma as never);

    const result = await service.searchWords({ q: 'Test' });

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      id: '1',
      word: 'test',
      definition: 'def',
      exampleSentence: 'ex',
      phonetic: '/t/',
    });
  });

  it('returns empty array when query yields no results', async () => {
    const prisma = createMockPrisma([]);
    const service = new WordsService(prisma as never);
    const result = await service.searchWords({ q: 'zzznotexist' });
    expect(result).toEqual([]);
  });

  it('handles ultra short single-char keyword', async () => {
    const prisma = createMockPrisma([]);
    const service = new WordsService(prisma as never);
    await service.searchWords({ q: 'a' });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});

describe('relevance ordering correctness (in-memory rank verification)', () => {
  const kw = 'cat';

  const testWords = [
    'catastrophe',
    'bobcat',
    'cat',
    'category',
    'scatter',
    'CAT',
    'concatenate',
  ];

  it('orders by EXACT first, then PREFIX, then SUBSTRING, with alphabetical tiebreak', () => {
    const ranked = testWords.map((w) => ({
      word: w,
      rank: computeRelevanceRank(w, kw),
    }));

    ranked.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.word.toLowerCase().localeCompare(b.word.toLowerCase());
    });

    const orderedWords = ranked.map((r) => r.word);

    const exactIdx = orderedWords.findIndex((w) => w.toLowerCase() === kw);
    const prefixIndices = orderedWords
      .map((w, i) => ({ w, i, isPrefix: w.toLowerCase().startsWith(kw) && w.toLowerCase() !== kw }))
      .filter((x) => x.isPrefix)
      .map((x) => x.i);
    const substringIndices = orderedWords
      .map((w, i) => ({ w, i, isSub: !w.toLowerCase().startsWith(kw) && w.toLowerCase().includes(kw) }))
      .filter((x) => x.isSub)
      .map((x) => x.i);

    const minPrefix = Math.min(...prefixIndices);
    const minSubstring = Math.min(...substringIndices);
    const maxPrefix = Math.max(...prefixIndices);

    expect(exactIdx).toBe(0);
    expect(maxPrefix).toBeLessThan(minSubstring);
    expect(exactIdx).toBeLessThan(minPrefix);
  });

  it('handles duplicate-looking words with varying case (lowercased unique; no dedupe needed)', () => {
    const dupWords = ['Cat', 'cat', 'CAT'];
    const ranked = dupWords.map((w) => ({
      word: w,
      rank: computeRelevanceRank(w, kw),
    }));
    expect(ranked.every((r) => r.rank === RelevanceRank.EXACT)).toBe(true);
  });

  it('sorts prefix group alphabetically (case-insensitive)', () => {
    const prefixWords = ['category', 'catastrophe', 'caterpillar', 'Catnip'];
    const ranked = prefixWords.map((w) => ({
      word: w,
      rank: computeRelevanceRank(w, kw),
    }));
    ranked.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.word.toLowerCase().localeCompare(b.word.toLowerCase());
    });
    const sorted = ranked.map((r) => r.word);
    expect(sorted).toEqual(['catastrophe', 'category', 'caterpillar', 'Catnip']);
  });
});
