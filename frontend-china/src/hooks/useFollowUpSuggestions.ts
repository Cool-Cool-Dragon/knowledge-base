import { useMemo } from 'react';

export function useFollowUpSuggestions(
  lastResponse: string,
  chatMode: string,
  entities?: string[]
): string[] {
  return useMemo(() => {
    if (!lastResponse || lastResponse.length < 20) return [];

    const suggestions: string[] = [];

    if (entities && entities.length > 0) {
      const name = entities[0];
      if (name) {
        suggestions.push(`详细介绍「${name}」的相关信息`);
      }
    }

    if (chatMode === 'graph+vector+fulltext' || chatMode === 'graph') {
      if (lastResponse.includes('关系') || lastResponse.includes('连接') || lastResponse.includes('关联')) {
        suggestions.push('用图表展示相关的实体关系');
      }
    }

    if (lastResponse.includes('步骤') || lastResponse.includes('方法') || lastResponse.includes('流程')) {
      suggestions.push('能否给出更具体的例子？');
    }

    if (lastResponse.length > 500) {
      suggestions.push('用一句话总结核心要点');
    }

    if (suggestions.length < 2) {
      suggestions.push('深入解释这个问题');
    }
    if (suggestions.length < 2) {
      suggestions.push('换个角度说明');
    }
    if (suggestions.length < 3) {
      suggestions.push('还有哪些相关的内容？');
    }

    return suggestions.slice(0, 3);
  }, [lastResponse, chatMode, entities]);
}