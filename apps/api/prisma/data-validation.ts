import { createHash } from 'node:crypto';

export const TARGET_WORDS_COUNT = 9300;
export const WORD_LIST_FILE = 'google-10000-english-no-swears.txt';
export const EXPLAINED_WORD_LIST_FILE = '30k-explained.txt';
export const MAX_WORD_LENGTH = 24;

export type SeedWord = readonly [string, string, string, string];

export type DictionaryEntry = Readonly<{
  definition: string;
  phonetic: string;
}>;

export type ValidationIssue = Readonly<{
  type:
    | 'record_misalignment'
    | 'record_truncated'
    | 'header_mismatch'
    | 'duplicate_word'
    | 'definition_missing'
    | 'definition_non_chinese'
    | 'phonetic_normalized_empty'
    | 'invalid_word_format'
    | 'target_gap';
  severity: 'error' | 'warning';
  file: string;
  line?: number;
  word?: string;
  message: string;
  details?: Record<string, unknown>;
}>;

export type FileValidationResult = Readonly<{
  file: string;
  totalLines: number;
  totalRecords: number;
  issues: readonly ValidationIssue[];
  metadata: Record<string, unknown>;
}>;

export type ValidationReport = Readonly<{
  summary: {
    totalErrors: number;
    totalWarnings: number;
    validCandidateCount: number;
    targetGap: number;
    targetCount: number;
  };
  files: {
    wordList: FileValidationResult;
    explainedList: FileValidationResult;
  };
  contentHashes: {
    wordList: string;
    explainedList: string;
  };
  generatedAt: string;
}>;

export type ParsedDatasets = Readonly<{
  wordCandidates: readonly string[];
  dictionary: ReadonlyMap<string, DictionaryEntry>;
  validWords: readonly SeedWord[];
}>;

const CHINESE_REGEX = /[\u4e00-\u9fff]/;
const WORD_FORMAT_REGEX = /^[a-z]+(?:['-][a-z]+)?$/;
const HEADER_REGEX = /^([a-z]+(?:['-][a-z]+)?)\s+\d+$/i;

export function hasChineseText(value: string): boolean {
  return CHINESE_REGEX.test(value);
}

export function isValidWordFormat(word: string): boolean {
  return WORD_FORMAT_REGEX.test(word);
}

export function toPrimaryPhonetic(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }

  const first = trimmed
    .split(/\s{2,}|\t+/)
    .map((item) => item.trim())
    .filter(Boolean)[0];

  if (!first) {
    return '';
  }

  const normalized = first.replace(/^\/+|\/+$/g, '');
  return normalized ? `/${normalized}/` : '';
}

export function computeContentHash(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

export function parseWordList(
  rawContent: string,
  fileName: string
): {
  candidates: string[];
  result: FileValidationResult;
} {
  const issues: ValidationIssue[] = [];
  const lines = rawContent.split(/\r?\n/);
  const seen = new Map<string, number>();
  const candidates: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    const trimmed = line.trim().toLowerCase();

    if (!trimmed) {
      continue;
    }

    const previousLine = seen.get(trimmed);
    if (previousLine !== undefined) {
      issues.push({
        type: 'duplicate_word',
        severity: 'warning',
        file: fileName,
        line: lineNum,
        word: trimmed,
        message: `Duplicate word "${trimmed}" first appeared at line ${previousLine}`,
        details: { firstOccurrence: previousLine }
      });
      continue;
    }

    if (!isValidWordFormat(trimmed)) {
      issues.push({
        type: 'invalid_word_format',
        severity: 'error',
        file: fileName,
        line: lineNum,
        word: trimmed,
        message: `Invalid word format: "${trimmed}"`,
        details: { raw: line }
      });
      continue;
    }

    if (trimmed.length < 1 || trimmed.length > MAX_WORD_LENGTH) {
      issues.push({
        type: 'invalid_word_format',
        severity: 'error',
        file: fileName,
        line: lineNum,
        word: trimmed,
        message: `Word length out of range (${trimmed.length}): "${trimmed}"`,
        details: { length: trimmed.length }
      });
      continue;
    }

    seen.set(trimmed, lineNum);
    candidates.push(trimmed);
  }

  return {
    candidates,
    result: {
      file: fileName,
      totalLines: lines.length,
      totalRecords: candidates.length,
      issues,
      metadata: {
        uniqueWords: seen.size,
        duplicateCount: issues.filter((i) => i.type === 'duplicate_word').length,
        invalidFormatCount: issues.filter((i) => i.type === 'invalid_word_format').length
      }
    }
  };
}

export function parseExplainedList(
  rawContent: string,
  fileName: string
): {
  dictionary: Map<string, DictionaryEntry>;
  result: FileValidationResult;
} {
  const issues: ValidationIssue[] = [];
  const lines = rawContent.split(/\r?\n/);
  const dictionary = new Map<string, DictionaryEntry>();
  const seenWords = new Map<string, number>();
  let recordCount = 0;
  let lastHeaderLine = -1;
  const misalignmentDetectionThreshold = 8;

  for (let i = 0; i + 2 < lines.length; i++) {
    const lineNum = i + 1;
    const headerLine = lines[i];
    const trimmedHeader = headerLine.trim();

    if (!trimmedHeader) {
      continue;
    }

    const headerMatch = trimmedHeader.match(HEADER_REGEX);
    if (!headerMatch) {
      if (lastHeaderLine > 0 && lineNum - lastHeaderLine >= 4 && lineNum - lastHeaderLine < misalignmentDetectionThreshold) {
        issues.push({
          type: 'header_mismatch',
          severity: 'error',
          file: fileName,
          line: lineNum,
          message: `Header format mismatch at line ${lineNum}: "${trimmedHeader.slice(0, 60)}${trimmedHeader.length > 60 ? '...' : ''}"`,
          details: { raw: trimmedHeader }
        });
      }
      continue;
    }

    lastHeaderLine = lineNum;
    const word = headerMatch[1].toLowerCase();
    const phoneticLine = lines[i + 1];
    const definitionLine = lines[i + 2];
    const nextLine = lines[i + 3];

    if (phoneticLine === undefined || definitionLine === undefined) {
      issues.push({
        type: 'record_truncated',
        severity: 'error',
        file: fileName,
        line: lineNum,
        message: `Record truncated at line ${lineNum}: expected 3 lines but found fewer`,
        details: { hasPhonetic: phoneticLine !== undefined, hasDefinition: definitionLine !== undefined }
      });
      break;
    }

    if (nextLine !== undefined && nextLine.trim() !== '') {
      const nextHeaderMatch = nextLine.trim().match(HEADER_REGEX);
      if (!nextHeaderMatch) {
        issues.push({
          type: 'record_misalignment',
          severity: 'warning',
          file: fileName,
          line: lineNum + 3,
          message: `Expected blank separator line at ${lineNum + 3}, found: "${nextLine.slice(0, 40)}${nextLine.length > 40 ? '...' : ''}"`,
          details: { raw: nextLine }
        });
      }
    }

    const previousLine = seenWords.get(word);
    if (previousLine !== undefined) {
      issues.push({
        type: 'duplicate_word',
        severity: 'warning',
        file: fileName,
        line: lineNum,
        word,
        message: `Duplicate word "${word}" in explained list, first at line ${previousLine}`,
        details: { firstOccurrence: previousLine }
      });
      continue;
    }

    const phonetic = toPrimaryPhonetic(phoneticLine);
    const definition = definitionLine.trim();

    if (!phonetic) {
      issues.push({
        type: 'phonetic_normalized_empty',
        severity: 'warning',
        file: fileName,
        line: lineNum + 1,
        word,
        message: `Phonetic normalized to empty for word "${word}"`,
        details: { rawPhonetic: phoneticLine }
      });
    }

    if (!definition) {
      issues.push({
        type: 'definition_missing',
        severity: 'error',
        file: fileName,
        line: lineNum + 2,
        word,
        message: `Definition missing for word "${word}"`
      });
      continue;
    }

    if (!hasChineseText(definition)) {
      issues.push({
        type: 'definition_non_chinese',
        severity: 'warning',
        file: fileName,
        line: lineNum + 2,
        word,
        message: `Definition for "${word}" contains no Chinese characters`,
        details: { definition: definition.slice(0, 80) }
      });
      continue;
    }

    seenWords.set(word, lineNum);
    dictionary.set(word, { definition, phonetic });
    recordCount++;
  }

  return {
    dictionary,
    result: {
      file: fileName,
      totalLines: lines.length,
      totalRecords: recordCount,
      issues,
      metadata: {
        uniqueWords: dictionary.size,
        duplicateCount: issues.filter((i) => i.type === 'duplicate_word').length,
        headerMismatchCount: issues.filter((i) => i.type === 'header_mismatch').length,
        truncatedCount: issues.filter((i) => i.type === 'record_truncated').length,
        missingDefinitionCount: issues.filter((i) => i.type === 'definition_missing').length,
        nonChineseDefinitionCount: issues.filter((i) => i.type === 'definition_non_chinese').length,
        emptyPhoneticCount: issues.filter((i) => i.type === 'phonetic_normalized_empty').length
      }
    }
  };
}

export function buildValidWordList(
  coreWords: readonly SeedWord[],
  wordCandidates: readonly string[],
  dictionary: ReadonlyMap<string, DictionaryEntry>,
  targetCount: number = TARGET_WORDS_COUNT
): {
  validWords: SeedWord[];
  issues: ValidationIssue[];
} {
  const issues: ValidationIssue[] = [];
  const existing = new Set(coreWords.map(([word]) => word.toLowerCase()));
  const needed = Math.max(0, targetCount - coreWords.length);
  const generated: SeedWord[] = [];

  for (const word of wordCandidates) {
    if (generated.length >= needed) {
      break;
    }
    if (existing.has(word)) {
      continue;
    }

    const entry = dictionary.get(word);
    if (!entry || !hasChineseText(entry.definition)) {
      continue;
    }

    existing.add(word);
    generated.push([
      word,
      entry.definition,
      `I am learning the word "${word}" in lexigram.`,
      entry.phonetic
    ] as const);
  }

  const totalValid = coreWords.length + generated.length;
  const gap = targetCount - totalValid;

  if (gap > 0) {
    issues.push({
      type: 'target_gap',
      severity: 'error',
      file: 'combined',
      message: `Insufficient valid words: need ${targetCount}, have ${totalValid} (gap: ${gap})`,
      details: { target: targetCount, available: totalValid, gap }
    });
  }

  return {
    validWords: [...coreWords, ...generated],
    issues
  };
}

export function validateDatasets(
  wordListContent: string,
  explainedListContent: string,
  coreWords: readonly SeedWord[],
  options: { targetCount?: number } = {}
): {
  report: ValidationReport;
  datasets: ParsedDatasets;
  isValid: boolean;
} {
  const { candidates: wordCandidates, result: wordListResult } = parseWordList(
    wordListContent,
    WORD_LIST_FILE
  );

  const { dictionary, result: explainedListResult } = parseExplainedList(
    explainedListContent,
    EXPLAINED_WORD_LIST_FILE
  );

  const targetCount = options.targetCount ?? TARGET_WORDS_COUNT;
  const { validWords, issues: gapIssues } = buildValidWordList(
    coreWords,
    wordCandidates,
    dictionary,
    targetCount
  );

  const allIssues = [...wordListResult.issues, ...explainedListResult.issues, ...gapIssues];
  const errors = allIssues.filter((i) => i.severity === 'error');
  const warnings = allIssues.filter((i) => i.severity === 'warning');
  const validCandidateCount = validWords.length;
  const targetGap = Math.max(0, targetCount - validCandidateCount);

  const report: ValidationReport = {
    summary: {
      totalErrors: errors.length,
      totalWarnings: warnings.length,
      validCandidateCount,
      targetGap,
      targetCount
    },
    files: {
      wordList: wordListResult,
      explainedList: explainedListResult
    },
    contentHashes: {
      wordList: computeContentHash(wordListContent),
      explainedList: computeContentHash(explainedListContent)
    },
    generatedAt: new Date().toISOString()
  };

  return {
    report,
    datasets: {
      wordCandidates,
      dictionary,
      validWords
    },
    isValid: errors.length === 0
  };
}
