import { ChatTemplate } from '../types';

const STORAGE_KEY = 'chat_custom_templates';

export const builtInTemplates: ChatTemplate[] = [
  {
    id: 'builtin-summarize',
    command: '/summarize',
    label: '总结文档要点',
    template: '请总结以下文档的核心要点和关键信息：',
    isCustom: false,
  },
  {
    id: 'builtin-compare',
    command: '/compare',
    label: '比较概念',
    template: '请比较以下概念或实体的异同：',
    isCustom: false,
  },
  {
    id: 'builtin-entities',
    command: '/entities',
    label: '列出关键实体',
    template: '请列出文档中涉及的关键实体及其关系：',
    isCustom: false,
  },
  {
    id: 'builtin-translate',
    command: '/translate',
    label: '翻译内容',
    template: '请将以下内容翻译成英文：',
    isCustom: false,
  },
  {
    id: 'builtin-explain',
    command: '/explain',
    label: '解释概念',
    template: '请详细解释以下概念，包括定义、用途和相关示例：',
    isCustom: false,
  },
];

export function loadCustomTemplates(): ChatTemplate[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

export function saveCustomTemplates(templates: ChatTemplate[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(templates));
}

export function addCustomTemplate(template: Omit<ChatTemplate, 'id' | 'isCustom'>): ChatTemplate[] {
  const custom = loadCustomTemplates();
  const newTemplate: ChatTemplate = {
    ...template,
    id: `custom-${Date.now()}`,
    isCustom: true,
  };
  const updated = [...custom, newTemplate];
  saveCustomTemplates(updated);
  return updated;
}

export function removeCustomTemplate(id: string): ChatTemplate[] {
  const custom = loadCustomTemplates();
  const updated = custom.filter((t) => t.id !== id);
  saveCustomTemplates(updated);
  return updated;
}

export function getAllTemplates(): ChatTemplate[] {
  return [...builtInTemplates, ...loadCustomTemplates()];
}