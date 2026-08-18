import type { SessionMessage } from '../types/ipc';

export type MessageCategory = 'user' | 'assistant' | 'text' | 'thinking' | 'tool_calls' | 'commands';

export const MESSAGE_CATEGORIES: Array<{ key: MessageCategory; label: string; icon: string }> = [
  { key: 'user', label: 'User', icon: '👤' },
  { key: 'assistant', label: 'Assistant', icon: '🤖' },
  { key: 'text', label: 'Text', icon: '💬' },
  { key: 'thinking', label: 'Thinking', icon: '💭' },
  { key: 'tool_calls', label: 'Tool Calls', icon: '🔧' },
  { key: 'commands', label: 'Commands', icon: '>_' },
];

export const ALL_MESSAGE_CATEGORIES: MessageCategory[] = MESSAGE_CATEGORIES.map((c) => c.key);

/**
 * Buckets a transcript message into one of the six filter categories.
 * "Commands" is Bash tool calls/results specifically; every other tool
 * lands in the generic "Tool Calls" bucket. "Text" covers system/meta
 * lines (plan-mode notices, etc.) that don't belong to a chat role.
 */
export function categorize(message: SessionMessage): MessageCategory {
  switch (message.type) {
    case 'user':
      return 'user';
    case 'assistant':
      return 'assistant';
    case 'thinking':
      return 'thinking';
    case 'system':
      return 'text';
    case 'tool_call':
    case 'tool_result':
      return message.toolName === 'Bash' ? 'commands' : 'tool_calls';
    default:
      return 'text';
  }
}
