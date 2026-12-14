export const ARCHETYPES = [
  {
    id: 'architect',
    name: 'Архитектор Тишины',
    sigil: '◈',
    desc: 'Твоё сознание сохраняет кристальную неподвижность даже в потоке хаоса. Ты видишь структуру за иллюзией формы.'
  },
  {
    id: 'alchemist',
    name: 'Алхимик Формы',
    sigil: '❖',
    desc: 'Ты легко трансформируешь материю импульсом внимания. Каждое твоё действие рождает новый вектор реальности.'
  },
  {
    id: 'keeper',
    name: 'Хранитель Потока',
    sigil: '◎',
    desc: 'Твои движения непрерывны и гармоничны. Ты чувствуешь ритм поля и соединяешь полярности без сопротивления.'
  },
  {
    id: 'wanderer',
    name: 'Странник Горизонта',
    sigil: '✦',
    desc: 'Ты исследуешь границы известного. Твоя энергия пульсирует на стыке миров, притягивая новые созвездия.'
  }
];

export function computeArchetype({ silenceScore, tapAvgMs, swipeSmoothness }) {
  if (silenceScore >= 93 && tapAvgMs > 320) return ARCHETYPES[0];
  if (swipeSmoothness > 0.65 && silenceScore >= 80) return ARCHETYPES[2];
  if (tapAvgMs <= 320) return ARCHETYPES[1];
  return ARCHETYPES[3];
}
