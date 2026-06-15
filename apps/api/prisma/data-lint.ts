#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import {
  validateDatasets,
  type ValidationReport,
  type ValidationIssue,
  WORD_LIST_FILE,
  EXPLAINED_WORD_LIST_FILE,
  TARGET_WORDS_COUNT
} from './data-validation';
import { coreWords } from './core-words';
import {
  resolveLockFilePath,
  writeLockFile,
  checkLockDrift,
  readLockFile,
  LOCK_FILE_NAME
} from './lock-file';

type CliOptions = {
  writeLock: boolean;
  checkLock: boolean;
  reportPath: string | null;
  jsonOutput: boolean;
  failOnWarnings: boolean;
  dataDir: string;
};

function resolveDataDir(): string {
  const cwdPath = path.join(process.cwd(), 'prisma', 'data');
  if (existsSync(cwdPath)) {
    return cwdPath;
  }

  const dirnamePath = path.join(__dirname, 'data');
  if (existsSync(dirnamePath)) {
    return dirnamePath;
  }

  throw new Error(`数据目录不存在，请确保在正确的目录下运行`);
}

function readDataFile(dataDir: string, fileName: string): string {
  const filePath = path.join(dataDir, fileName);
  if (!existsSync(filePath)) {
    throw new Error(`数据文件不存在：${filePath}`);
  }
  return readFileSync(filePath, 'utf8');
}

function parseCliArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    writeLock: false,
    checkLock: false,
    reportPath: null,
    jsonOutput: false,
    failOnWarnings: false,
    dataDir: ''
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--write-lock':
        options.writeLock = true;
        break;
      case '--check-lock':
        options.checkLock = true;
        break;
      case '--json':
        options.jsonOutput = true;
        break;
      case '--fail-on-warnings':
        options.failOnWarnings = true;
        break;
      case '--report':
        options.reportPath = argv[++i] ?? 'prisma/data/validation-report.json';
        break;
      case '--data-dir':
        options.dataDir = argv[++i] ?? '';
        break;
      case '--help':
      case '-h':
        printHelp();
        process.exit(0);
    }
  }

  return options;
}

function printHelp(): void {
  console.log(`
Usage: pnpm data:lint [options]

Options:
  --write-lock         Generate/update words.lock.json after successful validation
  --check-lock         Check for data drift against existing lock file
  --json               Output validation report as JSON to stdout
  --report <path>      Write JSON report to file (default: prisma/data/validation-report.json)
  --fail-on-warnings   Exit with non-zero code if warnings are found
  --data-dir <path>    Path to data directory (default: auto-detect)
  -h, --help           Show this help message

Examples:
  pnpm data:lint                          # Basic lint
  pnpm data:lint --check-lock             # Check lock file
  pnpm data:lint --write-lock --report    # Lint, write lock, and save report
`);
}

function formatIssue(issue: ValidationIssue, index: number): string {
  const severity = issue.severity === 'error' ? 'ERROR' : 'WARN ';
  const location = issue.line ? `:${issue.line}` : '';
  const wordInfo = issue.word ? ` [${issue.word}]` : '';
  return `${String(index + 1).padStart(3, ' ')}. ${severity} ${issue.file}${location}${wordInfo} - ${issue.message}`;
}

function printHumanReadableReport(report: ValidationReport): void {
  const { summary, files } = report;

  console.log('\n' + '='.repeat(70));
  console.log('  DATA VALIDATION REPORT');
  console.log('='.repeat(70));
  console.log(`  Generated: ${report.generatedAt}`);
  console.log('');
  console.log('  SUMMARY:');
  console.log(`    Target count:      ${summary.targetCount.toLocaleString()}`);
  console.log(`    Valid candidates:  ${summary.validCandidateCount.toLocaleString()}`);
  console.log(`    Target gap:        ${summary.targetGap.toLocaleString()}`);
  console.log(`    Errors:            ${summary.totalErrors}`);
  console.log(`    Warnings:          ${summary.totalWarnings}`);
  console.log('');
  console.log('  CONTENT HASHES:');
  console.log(`    ${WORD_LIST_FILE}:    ${report.contentHashes.wordList.slice(0, 16)}...`);
  console.log(`    ${EXPLAINED_WORD_LIST_FILE}: ${report.contentHashes.explainedList.slice(0, 16)}...`);
  console.log('');

  for (const [fileKey, fileResult] of Object.entries(files)) {
    const displayName = fileKey === 'wordList' ? WORD_LIST_FILE : EXPLAINED_WORD_LIST_FILE;
    console.log(`  ${displayName}:`);
    console.log(`    Total lines:   ${fileResult.totalLines}`);
    console.log(`    Total records: ${fileResult.totalRecords}`);
    console.log(`    Issues:        ${fileResult.issues.length} (${fileResult.issues.filter((i) => i.severity === 'error').length} errors)`);

    if (fileResult.issues.length > 0) {
      console.log('');
      const errors = fileResult.issues.filter((i) => i.severity === 'error');
      const warnings = fileResult.issues.filter((i) => i.severity === 'warning');

      if (errors.length > 0) {
        console.log('    ERRORS:');
        errors.slice(0, 20).forEach((issue, idx) => {
          console.log(formatIssue(issue, idx));
        });
        if (errors.length > 20) {
          console.log(`    ... and ${errors.length - 20} more errors`);
        }
        console.log('');
      }

      if (warnings.length > 0) {
        console.log('    WARNINGS:');
        warnings.slice(0, 10).forEach((issue, idx) => {
          console.log(formatIssue(issue, idx));
        });
        if (warnings.length > 10) {
          console.log(`    ... and ${warnings.length - 10} more warnings`);
        }
        console.log('');
      }
    }
    console.log('');
  }

  const status = summary.totalErrors === 0 ? 'PASS' : 'FAIL';
  const statusColor = summary.totalErrors === 0 ? '\x1b[32m' : '\x1b[31m';
  console.log(`  RESULT: ${statusColor}${status}\x1b[0m`);
  console.log('='.repeat(70) + '\n');
}

function writeReport(report: ValidationReport, reportPath: string): void {
  const resolvedPath = path.isAbsolute(reportPath)
    ? reportPath
    : path.join(process.cwd(), reportPath);

  const dir = path.dirname(resolvedPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  writeFileSync(resolvedPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`  Report written to: ${resolvedPath}`);
}

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));

  try {
    const dataDir = options.dataDir || resolveDataDir();
    const wordListContent = readDataFile(dataDir, WORD_LIST_FILE);
    const explainedListContent = readDataFile(dataDir, EXPLAINED_WORD_LIST_FILE);
    const lockFilePath = resolveLockFilePath(dataDir);

    if (options.checkLock) {
      const driftResult = checkLockDrift(lockFilePath, wordListContent, explainedListContent);
      if (!driftResult.isValid) {
        console.error(`\x1b[31mLOCK CHECK FAILED\x1b[0m: ${driftResult.message}`);
        if (driftResult.expected) {
          console.log(`  Expected wordList hash:    ${driftResult.expected.contentHashes.wordList.slice(0, 16)}...`);
          console.log(`  Actual wordList hash:      ${driftResult.actual.wordList.slice(0, 16)}...`);
          console.log(`  Expected explained hash:   ${driftResult.expected.contentHashes.explainedList.slice(0, 16)}...`);
          console.log(`  Actual explained hash:     ${driftResult.actual.explainedList.slice(0, 16)}...`);
        }
        process.exit(1);
      }
      console.log(`\x1b[32mLOCK CHECK PASSED\x1b[0m: ${driftResult.message}`);
    }

    const { report, isValid } = validateDatasets(
      wordListContent,
      explainedListContent,
      coreWords,
      { targetCount: TARGET_WORDS_COUNT }
    );

    if (options.jsonOutput) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      printHumanReadableReport(report);
    }

    if (options.reportPath) {
      writeReport(report, options.reportPath);
    }

    if (options.writeLock) {
      if (!isValid) {
        console.error(`\x1b[31mERROR\x1b[0m: Cannot write lock file - validation failed with ${report.summary.totalErrors} errors`);
        process.exit(1);
      }
      const existingLock = readLockFile(lockFilePath);
      if (existingLock) {
        const driftResult = checkLockDrift(lockFilePath, wordListContent, explainedListContent);
        if (!driftResult.hasOwnProperty('drift') ||
            (driftResult as any).drift.wordList ||
            (driftResult as any).drift.explainedList) {
          console.log(`  Updating existing lock file: ${lockFilePath}`);
        }
      } else {
        console.log(`  Creating new lock file: ${lockFilePath}`);
      }
      writeLockFile(lockFilePath, report, { generatedBy: 'data-lint-cli' });
      console.log(`\x1b[32mLOCK FILE WRITTEN\x1b[0m: ${LOCK_FILE_NAME}`);
    }

    if (!isValid) {
      process.exit(1);
    }

    if (options.failOnWarnings && report.summary.totalWarnings > 0) {
      console.log(`\x1b[33mWARNING\x1b[0m: Failing due to ${report.summary.totalWarnings} warnings (--fail-on-warnings)`);
      process.exit(1);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`\x1b[31mERROR\x1b[0m: ${message}`);
    process.exit(1);
  }
}

main();
