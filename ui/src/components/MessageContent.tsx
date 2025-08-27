import React from 'react';
import { ToolUse } from './ToolUse';
import { ToolResult } from './ToolResult';

interface MessageContentProps {
  content: any;
}

export function MessageContent({ content }: MessageContentProps) {
  // Handle different content formats
  if (!content) {
    return <span className="text-gray-500 text-sm">No content</span>;
  }

  // If content is a string, display it directly
  if (typeof content === 'string') {
    return (
      <div className="prose prose-sm max-w-none">
        <pre className="whitespace-pre-wrap text-sm text-gray-700">{content}</pre>
      </div>
    );
  }

  // If content is an array (typical for Claude messages with multiple content blocks)
  if (Array.isArray(content)) {
    return (
      <div className="space-y-3">
        {content.map((contentItem, index) => {
          // Handle tool_use content type
          if (contentItem.type === 'tool_use') {
            return (
              <ToolUse
                key={index}
                name={contentItem.name || 'Unknown Tool'}
                id={contentItem.id || `tool-${index}`}
                input={contentItem.input}
                text={contentItem.text}
              />
            );
          }

          // Handle tool_result content type
          if (contentItem.type === 'tool_result') {
            return (
              <ToolResult
                key={index}
                content={contentItem.content}
                toolId={contentItem.tool_use_id}
                isError={contentItem.is_error}
              />
            );
          }

          // Handle text content type
          if (contentItem.type === 'text') {
            return (
              <div key={index} className="prose prose-sm max-w-none">
                <pre className="whitespace-pre-wrap text-sm text-gray-700">
                  {contentItem.text}
                </pre>
              </div>
            );
          }

          // Handle image content type
          if (contentItem.type === 'image') {
            return (
              <div key={index} className="rounded-lg overflow-hidden border border-gray-200">
                <img 
                  src={contentItem.source?.data || contentItem.url} 
                  alt="Message attachment"
                  className="max-w-full"
                />
              </div>
            );
          }

          // Fallback for unknown content types
          return (
            <div key={index} className="bg-gray-50 rounded-lg p-3 border border-gray-200">
              <div className="text-xs text-gray-600 mb-1">Unknown content type: {contentItem.type}</div>
              <pre className="text-xs text-gray-700 overflow-x-auto">
                {JSON.stringify(contentItem, null, 2)}
              </pre>
            </div>
          );
        })}
      </div>
    );
  }

  // If content is an object but not an array (single content block)
  if (typeof content === 'object') {
    // Check if it's a single content item with a type
    if (content.type) {
      return <MessageContent content={[content]} />;
    }

    // Fallback for raw objects
    return (
      <pre className="bg-gray-50 rounded-lg p-3 text-xs text-gray-700 overflow-x-auto">
        {JSON.stringify(content, null, 2)}
      </pre>
    );
  }

  // Fallback for any other type
  return (
    <div className="text-sm text-gray-700">
      {String(content)}
    </div>
  );
}