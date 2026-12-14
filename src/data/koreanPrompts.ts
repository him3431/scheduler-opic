import type { KoreanPromptCard } from '../types/paraphrase';

export const KOREAN_PROMPT_CARDS: readonly KoreanPromptCard[] = [
  {
    id: 'kp-01',
    koreanExpression: '가성비 좋다',
    contextHint: '지불한 가격에 비해 양·품질·만족도가 훨씬 뛰어날 때',
    topicIds: ['cafe', 'staycation'],
    hints: {
      emotionReason:
        'I was really satisfied / happy because the price was low for what I got.',
      actionScene:
        'You pay a small amount, and they give you a huge portion or great quality.',
    },
    sampleChunks: [
      'You get a lot for what you pay.',
      "It's totally worth the money because the quality is great for the price.",
    ],
    linkedPhrasalVerbIds: ['pv_check_out'],
  },
  {
    id: 'kp-02',
    koreanExpression: '힐링되다',
    contextHint: '지친 마음과 스트레스가 풀리고 편안해질 때',
    topicIds: ['park', 'walking', 'music'],
    hints: {
      emotionReason:
        'I feel so relaxed and relieved because all my stress just fades away.',
      actionScene:
        'When I walk there or listen to it, I forget about work and breathe deeply.',
    },
    sampleChunks: [
      'It helps me clear my head and forget about stress.',
      'I can really wind down and recharge my energy there.',
    ],
    linkedPhrasalVerbIds: ['pv_clear_my_head', 'pv_wind_down'],
  },
  {
    id: 'kp-03',
    koreanExpression: '뿌듯하다',
    contextHint: '힘든 목표를 끝까지 해내서 스스로 대견하고 만족스러울 때',
    topicIds: ['jogging', 'bicycle'],
    hints: {
      emotionReason:
        'I felt really proud of myself because I pushed through and finished it.',
      actionScene:
        'I looked at the distance I completed and smiled because I actually did it.',
    },
    sampleChunks: [
      'I felt really proud of myself because I finished it on time.',
      'It gave me a great sense of achievement after working so hard.',
    ],
    linkedPhrasalVerbIds: ['pv_work_out'],
  },
  {
    id: 'kp-04',
    koreanExpression: '번거롭다',
    contextHint: '절차가 너무 많고 귀찮아서 시간과 에너지가 낭비될 때',
    topicIds: ['cafe', 'staycation'],
    hints: {
      emotionReason:
        'I get annoyed because there are too many tiny things to deal with.',
      actionScene:
        'You have to go through too many steps, wait in line, and carry stuff around.',
    },
    sampleChunks: [
      'It takes too many steps and wastes a lot of time.',
      "It's such a hassle to prepare everything just to go out.",
    ],
    linkedPhrasalVerbIds: ['pv_end_up'],
  },
  {
    id: 'kp-05',
    koreanExpression: '답답하다',
    contextHint: '원하는 대로 풀리지 않거나 할 수 있는 게 없어 속이 막힐 때',
    topicIds: ['movie', 'jogging', 'staycation'],
    hints: {
      emotionReason:
        "I feel really frustrated because there's nothing I can do to fix it.",
      actionScene:
        'I keep waiting for something to change, and I just want to go outside and get fresh air.',
    },
    sampleChunks: [
      "It's frustrating because there's nothing I can do.",
      'I felt stuck indoors, so I had to go out to clear my head.',
    ],
    linkedPhrasalVerbIds: ['pv_clear_my_head'],
  },
  {
    id: 'kp-06',
    koreanExpression: '섭섭하다',
    contextHint: '기대했던 만큼 상대가 신경 써주지 않거나 아쉬움이 남을 때',
    topicIds: ['movie', 'cafe'],
    hints: {
      emotionReason:
        'I felt a bit disappointed and hurt because I expected them to care more.',
      actionScene:
        'I waited for them to remember, but they just moved on without saying anything.',
    },
    sampleChunks: [
      'I felt a bit disappointed because I expected more.',
      'My feelings were slightly hurt when they cancelled at the last minute.',
    ],
    linkedPhrasalVerbIds: ['pv_turn_out'],
  },
  {
    id: 'kp-07',
    koreanExpression: '눈치 없다',
    contextHint: '주변 분위기나 다른 사람의 불편함을 전혀 알아채지 못할 때',
    topicIds: ['cafe', 'movie'],
    hints: {
      emotionReason:
        "It's annoying because he doesn't realize he's making everyone uncomfortable.",
      actionScene:
        'Everyone gets quiet and looks away, yet he keeps talking loudly like nothing happened.',
    },
    sampleChunks: [
      'He never notices when people are uncomfortable.',
      "He just can't read the room and keeps talking at the wrong moment.",
    ],
  },
  {
    id: 'kp-08',
    koreanExpression: '눈치 보다',
    contextHint: '다른 사람의 기분이나 반응을 살피며 조심스럽게 행동할 때',
    topicIds: ['cafe', 'park'],
    hints: {
      emotionReason:
        "I feel nervous because I'm worried about how other people might react.",
      actionScene:
        "I keep looking at people's faces and checking the mood before I say or do anything.",
    },
    sampleChunks: [
      "I always check people's mood before I say anything.",
      'I was careful not to bother anyone around me.',
    ],
  },
  {
    id: 'kp-09',
    koreanExpression: '찝찝하다',
    contextHint: '끝난 것 같긴 한데 어딘가 개운하지 않고 찜찜한 기분이 남을 때',
    topicIds: ['movie', 'staycation'],
    hints: {
      emotionReason:
        "I feel uneasy because something still doesn't seem right to me.",
      actionScene:
        'Even after it ended, I kept thinking about it and checking if I missed something.',
    },
    sampleChunks: [
      'Something still feels off about it.',
      "It left me with an uneasy feeling that I couldn't shake off.",
    ],
    linkedPhrasalVerbIds: ['pv_turn_out'],
  },
  {
    id: 'kp-10',
    koreanExpression: '어이없다',
    contextHint: '상식적으로 말이 안 되는 황당한 상황을 겪었을 때',
    topicIds: ['movie', 'cafe'],
    hints: {
      emotionReason:
        'I was shocked and annoyed because the whole situation made zero sense.',
      actionScene:
        'I just stood there staring at them because I literally had no words to say.',
    },
    sampleChunks: [
      "I couldn't believe it. It didn't make any sense.",
      'It was so ridiculous that I just laughed in disbelief.',
    ],
    linkedPhrasalVerbIds: ['pv_end_up'],
  },
  {
    id: 'kp-11',
    koreanExpression: '뻘쭘하다 / 민망하다',
    contextHint: '갑자기 어색한 침묵이 흐르거나 실수해서 얼굴이 화끈거릴 때',
    topicIds: ['cafe', 'park'],
    hints: {
      emotionReason:
        'I felt super awkward and embarrassed because everyone was looking at me.',
      actionScene:
        'Nobody laughed at my joke, so I just looked down at my phone and pretended to be busy.',
    },
    sampleChunks: [
      'It was super awkward when nobody laughed.',
      'I felt really embarrassed and just wanted to disappear for a second.',
    ],
    linkedPhrasalVerbIds: ['pv_end_up'],
  },
  {
    id: 'kp-12',
    koreanExpression: '정들다',
    contextHint: '오래 함께하거나 자주 가다 보니 애착이 생겨 떠나기 아쉬울 때',
    topicIds: ['park', 'cafe', 'walking'],
    hints: {
      emotionReason:
        "I feel attached to it because I've made so many good memories there.",
      actionScene:
        'I went there almost every week, and now it feels like a second home to me.',
    },
    sampleChunks: [
      "I spent so much time there that I don't want to leave.",
      "I've grown really attached to this neighborhood over the years.",
    ],
    linkedPhrasalVerbIds: ['pv_chill_out', 'pv_get_into'],
  },
];
