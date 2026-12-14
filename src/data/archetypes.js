export const ARCHETYPES = [
  {
    id: 'architect_silence',
    title: 'Архитектор Тишины',
    subtitle: 'Высокая когерентность наблюдателя',
    description:
      'Ты способен удерживать внутреннее пространство неподвижным даже посреди шторма. Твоё сознание не сливается с шумом форм — оно управляет им из точки покоя.',
    sigil: '◈'
  },
  {
    id: 'alchemist_form',
    title: 'Алхимик Формы',
    subtitle: 'Высокая кинетическая воля',
    description:
      'Ты познаёшь реальность через прямое действие и трансформацию. Твой импульс расщепляет застывшие структуры, превращая плотную материю в чистую энергию.',
    sigil: '❖'
  },
  {
    id: 'keeper_flow',
    title: 'Хранитель Потока',
    subtitle: 'Баланс дуальности и ритма',
    description:
      'Ты тонко чувствуешь границу между действием и созерцанием. Для тебя свет и пустота — не противоположности, а единое дыхание Вселенной.',
    sigil: '❂'
  },
  {
    id: 'wanderer_edge',
    title: 'Странник Горизонта',
    subtitle: 'Исследователь квантовой границы',
    description:
      'Твой ум постоянно тестирует пределы возможного. Даже когда контроль сопротивляется, ты возвращаешься в центр и находишь выход за пределы привычного.',
    sigil: '✦'
  }
];

export function calculateArchetype({ silenceScore, tapIntervals, swipeSmoothness }) {
  const avgTapMs =
    tapIntervals.length > 0
      ? tapIntervals.reduce((a, b) => a + b, 0) / tapIntervals.length
      : 450;

  if (silenceScore >= 93) {
    return ARCHETYPES[0]; // Архитектор Тишины
  }
  if (avgTapMs < 290 && silenceScore >= 72) {
    return ARCHETYPES[1]; // Алхимик Формы
  }
  if (swipeSmoothness >= 60 && silenceScore >= 75) {
    return ARCHETYPES[2]; // Хранитель Потока
  }
  return ARCHETYPES[3]; // Странник Горизонта
}
