import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

import { GetWordsQueryDto } from './get-words-query.dto';

export type WordSearchResult = {
  id: string;
  word: string;
  definition: string;
  exampleSentence: string;
  phonetic: string;
};

export type RawWordRow = {
  id: string;
  word: string;
  definition: string;
  example_sentence: string;
  phonetic: string;
};

export const TAKE_LIMIT = 20;

export const RelevanceRank = {
  EXACT: 0,
  PREFIX: 1,
  SUBSTRING: 2,
} as const;

export type RelevanceRankValue = (typeof RelevanceRank)[keyof typeof RelevanceRank];

export function normalizeKeyword(raw: string | undefined): string {
  return raw?.trim().toLowerCase() ?? '';
}

export function computeRelevanceRank(word: string, normalizedKw: string): RelevanceRankValue {
  const lower = word.toLowerCase();
  if (lower === normalizedKw) return RelevanceRank.EXACT;
  if (lower.startsWith(normalizedKw)) return RelevanceRank.PREFIX;
  return RelevanceRank.SUBSTRING;
}

export function mapWordEntryToDto(row: RawWordRow): WordSearchResult {
  return {
    id: row.id,
    word: row.word,
    definition: row.definition,
    exampleSentence: row.example_sentence,
    phonetic: row.phonetic,
  };
}

export type SearchPatterns = {
  contains: string;
  exact: string;
  prefix: string;
};

export function buildSearchPatterns(normalizedKw: string): SearchPatterns {
  return {
    contains: `%${normalizedKw}%`,
    exact: normalizedKw,
    prefix: `${normalizedKw}%`,
  };
}

export function buildSearchSql(
  patterns: SearchPatterns,
  take: number
): Prisma.Sql {
  return Prisma.sql`
    SELECT id, word, definition, example_sentence, phonetic
    FROM word_entries
    WHERE LOWER(word) LIKE ${patterns.contains}
    ORDER BY
      CASE
        WHEN LOWER(word) = ${patterns.exact} THEN 0
        WHEN LOWER(word) LIKE ${patterns.prefix} THEN 1
        ELSE 2
      END,
      LOWER(word) ASC
    LIMIT ${take}
  `;
}

@Injectable()
export class WordsService {
  constructor(private readonly prisma: PrismaService) {}

  async searchWords(query: GetWordsQueryDto): Promise<WordSearchResult[]> {
    const normalized = normalizeKeyword(query.q);

    if (!normalized) {
      return [];
    }

    const patterns = buildSearchPatterns(normalized);
    const sql = buildSearchSql(patterns, TAKE_LIMIT);
    const rows = await this.prisma.$queryRaw<RawWordRow[]>(sql);

    return rows.map(mapWordEntryToDto);
  }
}
