// Одинаковые примеры для демо-режима и начального заполнения базы.
export const templates = [
  {
    id: 'safety', name: 'Устранение опасности', category: 'Безопасность',
    description: 'Опишите, где возникает опасность и как снизить риск для сотрудников.',
    fields: [
      { key: 'location', label: 'Место обнаружения', type: 'TEXT', required: true },
      { key: 'risk', label: 'Уровень риска', type: 'SELECT', required: true, options: ['Низкий', 'Средний', 'Высокий'] },
      { key: 'urgent', label: 'Нужны срочные меры?', type: 'BOOLEAN', required: true },
    ],
  },
  {
    id: 'savings', name: 'Снижение затрат', category: 'Экономия',
    description: 'Сравните затраты на внедрение с экономией за год.',
    fields: [
      { key: 'cost', label: 'Затраты на внедрение, ₽', type: 'NUMBER', required: true },
      { key: 'saving', label: 'Экономия в год, ₽', type: 'NUMBER', required: true },
      { key: 'calculation', label: 'Как рассчитана экономия', type: 'TEXT' },
    ],
  },
  {
    id: 'quality', name: 'Снижение брака', category: 'Качество',
    description: 'Укажите операцию, на которой возникает дефект, и его причину.',
    fields: [
      { key: 'operation', label: 'Операция', type: 'TEXT', required: true },
      { key: 'defect', label: 'Вид дефекта', type: 'TEXT', required: true },
      { key: 'detected', label: 'Дата обнаружения', type: 'DATE' },
    ],
  },
  {
    id: 'organization', name: 'Организация рабочего места', category: '5S',
    description: 'Выберите шаг 5S и укажите, где предлагаете внедрить улучшение.',
    fields: [
      { key: 'area', label: 'Рабочая зона', type: 'TEXT', required: true },
      { key: 'stage', label: 'Шаг 5S', type: 'SELECT', required: true,
        options: ['Сортировка', 'Порядок', 'Чистота', 'Стандартизация', 'Совершенствование'] },
      { key: 'date', label: 'Плановая дата', type: 'DATE' },
    ],
  },
]
