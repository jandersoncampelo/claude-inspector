import { useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ToolCallBlock } from './tool-call-block';
import type { SessionMessage } from '../types/ipc';

interface ChatMessageProps {
  message: SessionMessage;
}

export function ChatMessage({ message }: ChatMessageProps) {
  const content = message.content ?? '';
  const [thinkingExpanded, setThinkingExpanded] = useState(false);

  switch (message.type) {
    case 'user':
      return (
        <div className="flex justify-end mb-3">
          <div className="max-w-[75%] bg-blue-900/30 border border-blue-800/50 rounded-lg px-4 py-3">
            <div className="text-xs text-blue-400 mb-1">User</div>
            <div className="text-sm text-slate-200 prose prose-invert prose-sm max-w-none">
              <Markdown remarkPlugins={[remarkGfm]}>{content}</Markdown>
            </div>
            <MessageMeta message={message} />
          </div>
        </div>
      );

    case 'assistant':
      return (
        <div className="flex justify-start mb-3">
          <div className="max-w-[75%] bg-slate-800/50 border border-slate-700/50 rounded-lg px-4 py-3">
            <div className="text-xs text-green-400 mb-1">Assistant</div>
            <div className="text-sm text-slate-200 prose prose-invert prose-sm max-w-none">
              <Markdown remarkPlugins={[remarkGfm]}>{content || ''}</Markdown>
            </div>
            <MessageMeta message={message} />
          </div>
        </div>
      );

    case 'system':
      return (
        <div className="flex justify-center mb-2">
          <div className="max-w-[85%] bg-slate-900/50 border border-slate-800 rounded px-3 py-2">
            <div className="text-xs text-slate-500 mb-1">System</div>
            <div className="text-xs text-slate-500 whitespace-pre-wrap break-words max-h-32 overflow-y-auto">
              {content.length > 500
                ? content.slice(0, 500) + '...'
                : content}
            </div>
          </div>
        </div>
      );

    case 'thinking': {
      const preview = content.length > 240 ? content.slice(0, 240) + '…' : content;
      return (
        <div className="flex justify-start mb-3">
          <div className="max-w-[75%] bg-violet-950/20 border border-dashed border-violet-900/40 rounded-lg px-4 py-3">
            <button
              className="flex items-center gap-1.5 text-xs text-violet-400 italic mb-1"
              onClick={() => setThinkingExpanded(!thinkingExpanded)}
            >
              <span>{thinkingExpanded ? '▼' : '▶'}</span>
              Thinking
            </button>
            <div className="text-sm text-slate-500 italic whitespace-pre-wrap break-words">
              {thinkingExpanded ? content : preview}
            </div>
            <MessageMeta message={message} />
          </div>
        </div>
      );
    }

    case 'tool_call':
      return (
        <div className="mb-1 ml-4">
          <ToolCallBlock
            type="tool_call"
            toolName={message.toolName}
            content={message.toolInput}
          />
        </div>
      );

    case 'tool_result':
      return (
        <div className="mb-1 ml-4">
          <ToolCallBlock
            type="tool_result"
            toolName={message.toolName}
            content={message.toolResult ?? message.content}
          />
        </div>
      );

    default:
      return null;
  }
}

function MessageMeta({ message }: { message: SessionMessage }) {
  if (!message.usage && !message.costUSD) return null;
  return (
    <div className="flex gap-3 mt-2 text-[10px] text-slate-500">
      {message.usage && (
        <>
          <span>In: {message.usage.inputTokens.toLocaleString()}</span>
          <span>Out: {message.usage.outputTokens.toLocaleString()}</span>
          {message.usage.cacheReadTokens > 0 && (
            <span>Cache: {message.usage.cacheReadTokens.toLocaleString()}</span>
          )}
        </>
      )}
      {message.costUSD != null && message.costUSD > 0 && (
        <span>${message.costUSD.toFixed(4)}</span>
      )}
    </div>
  );
}
