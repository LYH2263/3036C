import type { GrammarLevel, QuestionType } from '@prisma/client';

export type GrammarQuestionSeed = Readonly<{
  type: QuestionType;
  prompt: string;
  options: readonly string[];
  answer: string;
  explanation: string;
}>;

export type GrammarLessonSeed = Readonly<{
  title: string;
  level: GrammarLevel;
  content: string;
  questions: readonly GrammarQuestionSeed[];
}>;

export const lessons: readonly GrammarLessonSeed[] = [
  {
    title: '一般现在时',
    level: 'basic',
    content:
      '一般现在时用于描述习惯、事实与经常性动作。主语为第三人称单数时，谓语动词通常加 -s/-es。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'She ____ to school by bus every day.',
        options: ['go', 'goes', 'went', 'going'],
        answer: 'goes',
        explanation: '第三人称单数 she 对应 goes。'
      },
      {
        type: 'fill_blank',
        prompt: 'The earth ____ around the sun.',
        options: [],
        answer: 'moves',
        explanation: '客观事实使用一般现在时。'
      },
      {
        type: 'single_choice',
        prompt: 'Which sentence is correct?',
        options: ['He play football.', 'He plays football.', 'He playing football.'],
        answer: 'He plays football.',
        explanation: '第三人称单数动词加 s。'
      }
    ]
  },
  {
    title: '一般过去时',
    level: 'basic',
    content: '一般过去时表示过去发生的动作或状态，常与 yesterday、last week 等时间状语连用。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'We ____ a movie last night.',
        options: ['watch', 'watched', 'watches'],
        answer: 'watched',
        explanation: 'last night 提示过去时。'
      },
      {
        type: 'fill_blank',
        prompt: 'She ____ (be) very tired yesterday.',
        options: [],
        answer: 'was',
        explanation: '主语 she 在过去时用 was。'
      },
      {
        type: 'single_choice',
        prompt: 'Which one is NOT past tense?',
        options: ['studied', 'ran', 'studies'],
        answer: 'studies',
        explanation: 'studies 为一般现在时。'
      }
    ]
  },
  {
    title: '一般将来时',
    level: 'basic',
    content: '一般将来时表达将要发生的动作，常见结构为 will + 动词原形。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'I ____ call you tonight.',
        options: ['will', 'am', 'did'],
        answer: 'will',
        explanation: '一般将来时常用 will。'
      },
      {
        type: 'fill_blank',
        prompt: 'They ____ (visit) Beijing next month.',
        options: [],
        answer: 'will visit',
        explanation: 'next month 提示将来。'
      },
      {
        type: 'single_choice',
        prompt: 'Future tense sentence:',
        options: ['He is tired.', 'He will arrive soon.', 'He arrived.'],
        answer: 'He will arrive soon.',
        explanation: 'will + 动词原形。'
      }
    ]
  },
  {
    title: '现在进行时',
    level: 'basic',
    content: '现在进行时表示正在发生的动作，结构为 am/is/are + doing。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'Listen! The birds ____.',
        options: ['sing', 'are singing', 'sang'],
        answer: 'are singing',
        explanation: 'Listen! 常搭配进行时。'
      },
      {
        type: 'fill_blank',
        prompt: 'I ____ (read) a book now.',
        options: [],
        answer: 'am reading',
        explanation: 'now 提示正在进行。'
      },
      {
        type: 'single_choice',
        prompt: 'Which is present continuous?',
        options: ['She cooks dinner.', 'She is cooking dinner.', 'She cooked dinner.'],
        answer: 'She is cooking dinner.',
        explanation: 'be + doing。'
      }
    ]
  },
  {
    title: '名词单复数',
    level: 'basic',
    content: '可数名词有单复数变化，常见复数形式加 -s 或 -es，不规则变化需单独记忆。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'One child, two ____.',
        options: ['childs', 'children', 'childes'],
        answer: 'children',
        explanation: 'child 的不规则复数是 children。'
      },
      {
        type: 'fill_blank',
        prompt: 'There are many ____ (box) in the room.',
        options: [],
        answer: 'boxes',
        explanation: 'box 复数加 -es。'
      },
      {
        type: 'single_choice',
        prompt: 'Correct plural form of "city" is:',
        options: ['citys', 'cities', 'cityes'],
        answer: 'cities',
        explanation: '辅音+y 变 ies。'
      }
    ]
  },
  {
    title: '情态动词 can/must',
    level: 'intermediate',
    content: '情态动词后接动词原形，can 表能力/许可，must 表必须或推测。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'You ____ wear a helmet when riding a bike.',
        options: ['can', 'must', 'may'],
        answer: 'must',
        explanation: '表示必须。'
      },
      {
        type: 'fill_blank',
        prompt: 'She can ____ (swim) very fast.',
        options: [],
        answer: 'swim',
        explanation: '情态动词后用原形。'
      },
      {
        type: 'single_choice',
        prompt: '"Can I open the window?" asks for ____.',
        options: ['ability', 'permission', 'obligation'],
        answer: 'permission',
        explanation: 'can 可表示请求许可。'
      }
    ]
  },
  {
    title: '比较级与最高级',
    level: 'intermediate',
    content: '形容词比较级用于两者比较，最高级用于三者及以上比较。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'This book is ____ than that one.',
        options: ['interesting', 'more interesting', 'most interesting'],
        answer: 'more interesting',
        explanation: '两者比较用比较级。'
      },
      {
        type: 'fill_blank',
        prompt: 'He is the ____ (tall) student in class.',
        options: [],
        answer: 'tallest',
        explanation: '三者以上用最高级。'
      },
      {
        type: 'single_choice',
        prompt: 'Which sentence is correct?',
        options: ['She is best than me.', 'She is better than me.', 'She is more better than me.'],
        answer: 'She is better than me.',
        explanation: 'good 的比较级是 better。'
      }
    ]
  },
  {
    title: '被动语态',
    level: 'intermediate',
    content: '被动语态强调动作承受者，结构常为 be + 过去分词。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'English ____ in many countries.',
        options: ['speaks', 'is spoken', 'spoke'],
        answer: 'is spoken',
        explanation: '被动语态 be + done。'
      },
      {
        type: 'fill_blank',
        prompt: 'The room ____ (clean) every day.',
        options: [],
        answer: 'is cleaned',
        explanation: '主语是动作承受者。'
      },
      {
        type: 'single_choice',
        prompt: 'Passive voice example:',
        options: ['Tom writes a letter.', 'A letter is written by Tom.', 'Tom is write a letter.'],
        answer: 'A letter is written by Tom.',
        explanation: '被动语态完整结构。'
      }
    ]
  },
  {
    title: '现在完成时',
    level: 'intermediate',
    content: '现在完成时表示过去发生并对现在有影响的动作，结构为 have/has + 过去分词。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'I ____ finished my homework.',
        options: ['have', 'has', 'had'],
        answer: 'have',
        explanation: 'I 搭配 have。'
      },
      {
        type: 'fill_blank',
        prompt: 'She ____ (visit) London twice.',
        options: [],
        answer: 'has visited',
        explanation: '第三人称单数用 has。'
      },
      {
        type: 'single_choice',
        prompt: 'Signal word for present perfect:',
        options: ['yesterday', 'already', 'last year'],
        answer: 'already',
        explanation: 'already 常与现在完成时搭配。'
      }
    ]
  },
  {
    title: '条件句（第一类）',
    level: 'intermediate',
    content: '第一类条件句表示可能发生的真实条件，结构 if + 一般现在时，主句 will + 动词原形。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'If it rains, we ____ at home.',
        options: ['stay', 'will stay', 'stayed'],
        answer: 'will stay',
        explanation: '主句用 will。'
      },
      {
        type: 'fill_blank',
        prompt: 'If you ____ (study) hard, you will pass.',
        options: [],
        answer: 'study',
        explanation: 'if 从句用一般现在时。'
      },
      {
        type: 'single_choice',
        prompt: 'Correct first conditional:',
        options: ['If he will come, I will call.', 'If he comes, I will call.', 'If he came, I will call.'],
        answer: 'If he comes, I will call.',
        explanation: 'if 从句不用 will。'
      }
    ]
  },
  {
    title: '定语从句（关系代词）',
    level: 'advanced',
    content: '定语从句用于修饰先行词，常见关系代词有 who、which、that。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'The man ____ lives next door is a doctor.',
        options: ['which', 'who', 'where'],
        answer: 'who',
        explanation: '先行词是人。'
      },
      {
        type: 'fill_blank',
        prompt: 'This is the book ____ I bought yesterday.',
        options: [],
        answer: 'that',
        explanation: 'that 可指物。'
      },
      {
        type: 'single_choice',
        prompt: 'Choose the correct one:',
        options: ['The car who is red is mine.', 'The car which is red is mine.', 'The car where is red is mine.'],
        answer: 'The car which is red is mine.',
        explanation: '先行词是 car，使用 which。'
      }
    ]
  },
  {
    title: '虚拟语气（与现在事实相反）',
    level: 'advanced',
    content: '与现在事实相反的虚拟语气常用 if + 过去式，主句 would + 动词原形。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'If I ____ rich, I would travel the world.',
        options: ['am', 'was', 'were'],
        answer: 'were',
        explanation: '虚拟语气常用 were。'
      },
      {
        type: 'fill_blank',
        prompt: 'If she ____ (know) the answer, she would tell us.',
        options: [],
        answer: 'knew',
        explanation: 'if 从句用过去式。'
      },
      {
        type: 'single_choice',
        prompt: 'Correct subjunctive sentence:',
        options: ['If he is here, he would help.', 'If he were here, he would help.', 'If he was here, he will help.'],
        answer: 'If he were here, he would help.',
        explanation: '经典虚拟语气搭配。'
      }
    ]
  },
  {
    title: '非谓语动词（to do / doing / done）',
    level: 'advanced',
    content: '非谓语形式在句中可作主语、宾语、定语、状语等，常见有不定式、动名词、过去分词。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'I enjoy ____ English podcasts.',
        options: ['listen', 'listening', 'to listen'],
        answer: 'listening',
        explanation: 'enjoy 后接 doing。'
      },
      {
        type: 'fill_blank',
        prompt: 'It is important ____ (review) regularly.',
        options: [],
        answer: 'to review',
        explanation: 'It is + adj + to do。'
      },
      {
        type: 'single_choice',
        prompt: 'The book ____ by my friend is useful.',
        options: ['write', 'written', 'writing'],
        answer: 'written',
        explanation: '过去分词作后置定语。'
      }
    ]
  },
  {
    title: '强调句型 It is ... that ...',
    level: 'advanced',
    content: '强调句型用于突出句子中的某个成分，结构为 It is/was + 被强调部分 + that/who + 其他。',
    questions: [
      {
        type: 'single_choice',
        prompt: '____ I met yesterday was Tom.',
        options: ['It is', 'It was', 'There was'],
        answer: 'It was',
        explanation: '过去时间 yesterday 对应 was。'
      },
      {
        type: 'fill_blank',
        prompt: 'It is in this room ____ we study.',
        options: [],
        answer: 'that',
        explanation: '强调句结构固定。'
      },
      {
        type: 'single_choice',
        prompt: 'Correct emphatic structure:',
        options: ['It was she that solved it.', 'She was that solved it.', 'It she was that solved it.'],
        answer: 'It was she that solved it.',
        explanation: 'It is/was + 强调部分 + that。'
      }
    ]
  },
  {
    title: '倒装句基础',
    level: 'advanced',
    content: '倒装句通过调整语序实现强调或语法要求，如 never, hardly 放句首触发部分倒装。',
    questions: [
      {
        type: 'single_choice',
        prompt: 'Never ____ such a beautiful place.',
        options: ['I have seen', 'have I seen', 'I saw'],
        answer: 'have I seen',
        explanation: '否定副词置前，助动词提前。'
      },
      {
        type: 'fill_blank',
        prompt: 'Only then ____ (did/realize) the truth.',
        options: [],
        answer: 'did I realize',
        explanation: 'only+状语置前，主句部分倒装。'
      },
      {
        type: 'single_choice',
        prompt: 'Which is inversion?',
        options: ['I seldom go out.', 'Seldom do I go out.', 'I do seldom go out.'],
        answer: 'Seldom do I go out.',
        explanation: '部分倒装格式正确。'
      }
    ]
  }
] as const;
