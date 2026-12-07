'use strict';
const StudyProgress = {
  mastery(point, history, conversationId = null) {
    if (!point) return null;
    const attempts = history.filter(item => item.pointId === point.id && (!conversationId || item.conversationId === conversationId));
    if (attempts.length) {
      const score = Math.round(attempts.filter(item => item.correct).length / attempts.length * 100);
      return Math.max(score, conversationId ? score : Math.round((point.level || 0) * .4 + score * .6));
    }
    return conversationId ? null : (typeof point.level === 'number' && point.level > 0 ? point.level : null);
  },
};
