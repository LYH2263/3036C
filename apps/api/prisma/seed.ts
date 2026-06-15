import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import {
  validateDatasets,
  TARGET_WORDS_COUNT,
  WORD_LIST_FILE,
  EXPLAINED_WORD_LIST_FILE,
  type SeedWord
} from './data-validation';
import { coreWords } from './core-words';
import { lessons, type GrammarLessonSeed } from './grammar-lessons';
import { resolveLockFilePath, checkLockDrift } from './lock-file';

const prisma = new PrismaClient();

const TEST_ACCOUNT_EMAIL = 'test@lexigram.local';
const TEST_ACCOUNT_PASSWORD = 'Test123456';

function resolveDataDir(): string {
  const cwdPath = path.join(process.cwd(), 'prisma', 'data');
  if (existsSync(cwdPath)) {
    return cwdPath;
  }

  const dirnamePath = path.join(__dirname, 'data');
  if (existsSync(dirnamePath)) {
    return dirnamePath;
  }

  throw new Error(`数据目录不存在`);
}

function readDataFile(dataDir: string, fileName: string): string {
  const filePath = path.join(dataDir, fileName);
  if (!existsSync(filePath)) {
    throw new Error(`数据文件不存在：${filePath}`);
  }
  return readFileSync(filePath, 'utf8');
}

function generateStableQuestionId(lessonTitle: string, questionIndex: number): string {
  return `q:${lessonTitle}:${questionIndex}`;
}

async function seedWords(words: readonly SeedWord[]): Promise<number> {
  let count = 0;
  for (const [word, definition, exampleSentence, phonetic] of words) {
    await prisma.wordEntry.upsert({
      where: { word },
      create: { word, definition, exampleSentence, phonetic },
      update: { definition, exampleSentence, phonetic }
    });
    count++;
  }
  return count;
}

async function seedGrammarLessons(
  lessonData: readonly GrammarLessonSeed[]
): Promise<{ lessons: number; questions: number }> {
  let lessonCount = 0;
  let questionCount = 0;

  for (const lesson of lessonData) {
    const savedLesson = await prisma.grammarLesson.upsert({
      where: { title: lesson.title },
      create: {
        title: lesson.title,
        level: lesson.level,
        content: lesson.content
      },
      update: {
        level: lesson.level,
        content: lesson.content
      }
    });
    lessonCount++;

    for (let qIndex = 0; qIndex < lesson.questions.length; qIndex++) {
      const q = lesson.questions[qIndex];
      const stableId = generateStableQuestionId(lesson.title, qIndex);

      await prisma.grammarQuestion.upsert({
        where: { stableId },
        create: {
          stableId,
          lessonId: savedLesson.id,
          type: q.type,
          prompt: q.prompt,
          options: q.options,
          answer: q.answer,
          explanation: q.explanation
        },
        update: {
          lessonId: savedLesson.id,
          type: q.type,
          prompt: q.prompt,
          options: q.options,
          answer: q.answer,
          explanation: q.explanation
        }
      });
      questionCount++;
    }
  }

  return { lessons: lessonCount, questions: questionCount };
}

async function main() {
  console.log('🔍 Validating datasets before seeding...');

  const dataDir = resolveDataDir();
  const wordListContent = readDataFile(dataDir, WORD_LIST_FILE);
  const explainedListContent = readDataFile(dataDir, EXPLAINED_WORD_LIST_FILE);
  const lockFilePath = resolveLockFilePath(dataDir);

  const driftResult = checkLockDrift(lockFilePath, wordListContent, explainedListContent);
  if (!driftResult.isValid) {
    console.warn(`⚠️  ${driftResult.message}`);
    console.warn('   If this is intentional, run `pnpm data:lint --write-lock` first.\n');
  } else {
    console.log(`✅ Lock file verified: no data drift detected\n`);
  }

  const { report, datasets, isValid } = validateDatasets(
    wordListContent,
    explainedListContent,
    coreWords,
    { targetCount: TARGET_WORDS_COUNT }
  );

  if (!isValid) {
    console.error(`❌ Data validation failed with ${report.summary.totalErrors} errors:`);
    for (const issue of report.files.explainedList.issues.filter((i) => i.severity === 'error').slice(0, 10)) {
      console.error(`   - ${issue.file}:${issue.line ?? '?'} ${issue.word ? `[${issue.word}] ` : ''}${issue.message}`);
    }
    console.error(`\nRun \`pnpm data:lint\` for the full report.`);
    process.exit(1);
  }

  console.log(`✅ Data validation passed: ${report.summary.validCandidateCount} valid words (target: ${report.summary.targetCount})`);
  console.log(`   ${report.summary.totalWarnings} warnings\n`);

  const passwordHash = await bcrypt.hash(TEST_ACCOUNT_PASSWORD, 10);
  await prisma.user.upsert({
    where: { email: TEST_ACCOUNT_EMAIL },
    create: {
      email: TEST_ACCOUNT_EMAIL,
      passwordHash
    },
    update: {
      passwordHash
    }
  });
  console.log(`✅ Test account: ${TEST_ACCOUNT_EMAIL} / ${TEST_ACCOUNT_PASSWORD}`);

  const wordCount = await seedWords(datasets.validWords);
  console.log(`✅ Seeded ${wordCount} word entries`);

  const { lessons: lessonCount, questions: questionCount } = await seedGrammarLessons(lessons);
  console.log(`✅ Seeded ${lessonCount} grammar lessons with ${questionCount} questions (upsert mode, no ID drift)`);

  console.log(`\n🎉 Seed complete!`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
