import { useState } from 'react';
import { CheckCircle, XCircle, ChevronDown, ChevronRight, FileText, AlertCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

interface ToolResultProps {
  content: any;
  toolId?: string;
  isError?: boolean;
}

export function ToolResult({ content, toolId, isError = false }: ToolResultProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  
  const formatContent = (content: any): string => {
    if (typeof content === 'string') {
      return content;
    }
    if (typeof content === 'object' && content !== null) {
      if (Array.isArray(content)) {
        if (content.length === 1 && typeof content[0] === 'object' && content[0].text) {
          return content[0].text;
        }
      }
      return JSON.stringify(content, null, 2);
    }
    return String(content);
  };

  const contentStr = formatContent(content);
  const isLongContent = contentStr.length > 500;

  return (
    <div className={`border rounded-xl p-5 shadow-sm hover:shadow-md transition-all duration-200 ${
      isError 
        ? 'bg-gradient-to-r from-red-50 to-orange-50 border-red-200' 
        : 'bg-gradient-to-r from-green-50 to-emerald-50 border-green-200'
    }`}>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center space-x-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-sm ${
            isError 
              ? 'bg-gradient-to-br from-red-500 to-orange-600' 
              : 'bg-gradient-to-br from-green-500 to-emerald-600'
          }`}>
            {isError ? (
              <XCircle className="w-5 h-5 text-white" />
            ) : (
              <CheckCircle className="w-5 h-5 text-white" />
            )}
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className={`font-semibold text-base ${
                isError ? 'text-red-900' : 'text-green-900'
              }`}>
                Tool Result
              </span>
              {isError && (
                <Badge variant="destructive" className="text-xs">
                  Error
                </Badge>
              )}
            </div>
            {toolId && (
              <div className="flex items-center space-x-2 mt-1">
                <FileText className="w-3 h-3 text-gray-600" />
                <span className="text-xs text-gray-600 font-mono">
                  ID: {toolId.substring(0, 8)}...
                </span>
              </div>
            )}
          </div>
        </div>
        {isLongContent && (
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex items-center space-x-1 text-xs text-gray-600 hover:text-gray-800 transition-colors"
          >
            {isExpanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
            <span>{isExpanded ? 'Collapse' : 'Expand'}</span>
          </button>
        )}
      </div>

      <div className={`bg-white rounded-lg border ${
        isError ? 'border-red-200' : 'border-green-200'
      } shadow-sm overflow-hidden`}>
        <div className={`p-4 ${!isExpanded && isLongContent ? 'max-h-32 overflow-hidden' : ''}`}>
          <pre className="text-xs font-mono whitespace-pre-wrap break-words text-gray-700">
            {contentStr}
          </pre>
        </div>
        {!isExpanded && isLongContent && (
          <div className="px-4 pb-3 pt-0">
            <button
              onClick={() => setIsExpanded(true)}
              className="text-xs text-blue-600 hover:text-blue-800 underline transition-colors"
            >
              Show full result
            </button>
          </div>
        )}
      </div>

      {isError && (
        <div className="mt-3 p-3 bg-red-100 rounded-lg border border-red-200">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-red-600" />
            <span className="text-sm text-red-700 font-medium">
              Tool execution failed
            </span>
          </div>
        </div>
      )}

      <div className={`mt-4 pt-3 border-t ${
        isError ? 'border-red-200' : 'border-green-200'
      }`}>
        <div className="flex items-center space-x-2 text-xs text-gray-600">
          <div className={`w-2 h-2 rounded-full ${
            isError ? 'bg-red-500' : 'bg-green-500'
          }`}></div>
          <span>Tool result received</span>
        </div>
      </div>
    </div>
  );
}