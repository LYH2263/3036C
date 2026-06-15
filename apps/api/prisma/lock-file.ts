import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  computeContentHash,
  type ValidationReport
} from './data-validation';

export type WordsLockFile = Readonly<{
  version: 1;
  schemaVersion: string;
  contentHashes: {
    wordList: string;
    explainedList: string;
    combined: string;
  };
  metadata: {
    targetWordsCount: number;
    validWordsCount: number;
    generatedAt: string;
    generatedBy: string;
    coreWordsCount: number;
  };
  signature: string;
}>;

export type LockCheckResult = Readonly<{
  isValid: boolean;
  drift: {
    wordList: boolean;
    explainedList: boolean;
    combined: boolean;
  };
  expected: WordsLockFile | null;
  actual: {
    wordList: string;
    explainedList: string;
    combined: string;
  };
  message: string;
}>;

export const LOCK_FILE_NAME = 'words.lock.json';
export const LOCK_SCHEMA_VERSION = '1.0.0';

function computeCombinedHash(wordListHash: string, explainedListHash: string): string {
  return computeContentHash(`${wordListHash}:${explainedListHash}`);
}

function computeSignature(lock: Omit<WordsLockFile, 'signature'>): string {
  const payload = JSON.stringify({
    version: lock.version,
    schemaVersion: lock.schemaVersion,
    contentHashes: lock.contentHashes,
    metadata: lock.metadata
  });
  return computeContentHash(payload);
}

export function resolveLockFilePath(dataDir: string): string {
  return path.join(dataDir, LOCK_FILE_NAME);
}

export function readLockFile(lockFilePath: string): WordsLockFile | null {
  if (!existsSync(lockFilePath)) {
    return null;
  }

  try {
    const raw = readFileSync(lockFilePath, 'utf8');
    const parsed = JSON.parse(raw) as WordsLockFile;

    if (parsed.version !== 1 || parsed.schemaVersion !== LOCK_SCHEMA_VERSION) {
      return null;
    }

    const expectedSignature = computeSignature(parsed);
    if (parsed.signature !== expectedSignature) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function writeLockFile(
  lockFilePath: string,
  report: ValidationReport,
  options: { generatedBy?: string } = {}
): WordsLockFile {
  const combinedHash = computeCombinedHash(
    report.contentHashes.wordList,
    report.contentHashes.explainedList
  );

  const lock: Omit<WordsLockFile, 'signature'> = {
    version: 1,
    schemaVersion: LOCK_SCHEMA_VERSION,
    contentHashes: {
      wordList: report.contentHashes.wordList,
      explainedList: report.contentHashes.explainedList,
      combined: combinedHash
    },
    metadata: {
      targetWordsCount: report.summary.targetCount,
      validWordsCount: report.summary.validCandidateCount,
      generatedAt: new Date().toISOString(),
      generatedBy: options.generatedBy ?? 'data-lint-cli',
      coreWordsCount: 60
    }
  };

  const signedLock: WordsLockFile = {
    ...lock,
    signature: computeSignature(lock)
  };

  writeFileSync(lockFilePath, JSON.stringify(signedLock, null, 2) + '\n', 'utf8');
  return signedLock;
}

export function checkLockDrift(
  lockFilePath: string,
  wordListContent: string,
  explainedListContent: string
): LockCheckResult {
  const existingLock = readLockFile(lockFilePath);
  const actualWordHash = computeContentHash(wordListContent);
  const actualExplainedHash = computeContentHash(explainedListContent);
  const actualCombined = computeCombinedHash(actualWordHash, actualExplainedHash);

  if (!existingLock) {
    return {
      isValid: false,
      drift: { wordList: true, explainedList: true, combined: true },
      expected: null,
      actual: {
        wordList: actualWordHash,
        explainedList: actualExplainedHash,
        combined: actualCombined
      },
      message: 'Lock file does not exist. Run `pnpm data:lint --write-lock` to generate it.'
    };
  }

  const wordListDrift = existingLock.contentHashes.wordList !== actualWordHash;
  const explainedListDrift = existingLock.contentHashes.explainedList !== actualExplainedHash;
  const combinedDrift = existingLock.contentHashes.combined !== actualCombined;
  const hasAnyDrift = wordListDrift || explainedListDrift || combinedDrift;

  if (hasAnyDrift) {
    const driftDetails: string[] = [];
    if (wordListDrift) driftDetails.push('word list');
    if (explainedListDrift) driftDetails.push('explained list');
    if (combinedDrift) driftDetails.push('combined hash');

    return {
      isValid: false,
      drift: {
        wordList: wordListDrift,
        explainedList: explainedListDrift,
        combined: combinedDrift
      },
      expected: existingLock,
      actual: {
        wordList: actualWordHash,
        explainedList: actualExplainedHash,
        combined: actualCombined
      },
      message: `Data drift detected in: ${driftDetails.join(', ')}. Run \`pnpm data:lint --write-lock\` to update the lock file after verifying changes.`
    };
  }

  return {
    isValid: true,
    drift: { wordList: false, explainedList: false, combined: false },
    expected: existingLock,
    actual: {
      wordList: actualWordHash,
      explainedList: actualExplainedHash,
      combined: actualCombined
    },
    message: 'Lock file is up to date. No data drift detected.'
  };
}
