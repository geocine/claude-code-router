import { User, Bot, Settings, ArrowRight } from 'lucide-react';
import { MessageContent } from './MessageContent';

interface MessageFlowProps {
  message: {
    role: 'user' | 'assistant' | 'system';
    content: any;
    timestamp: string;
    turnNumber?: number;
    isNewInTurn?: boolean;
    isDuplicate?: boolean;
  };
  index: number;
  isLast: boolean;
  totalMessages: number;
}

export function MessageFlow({ message, index, isLast, totalMessages }: MessageFlowProps) {
  const getRoleIcon = () => {
    switch (message.role) {
      case 'user':
        return <User className="w-4 h-4 text-blue-600" />;
      case 'assistant':
        return <Bot className="w-4 h-4 text-green-600" />;
      case 'system':
        return <Settings className="w-4 h-4 text-gray-600" />;
      default:
        return <User className="w-4 h-4 text-gray-600" />;
    }
  };

  const getRoleColor = () => {
    switch (message.role) {
      case 'user':
        return 'bg-blue-50 border-blue-200';
      case 'assistant':
        return 'bg-green-50 border-green-200';
      case 'system':
        return 'bg-gray-50 border-gray-200';
      default:
        return 'bg-gray-50 border-gray-200';
    }
  };

  const getRoleName = () => {
    switch (message.role) {
      case 'user':
        return 'User';
      case 'assistant':
        return 'Claude';
      case 'system':
        return 'System';
      default:
        return message.role;
    }
  };

  return (
    <div className="relative">
      {/* Connection line to next message */}
      {!isLast && (
        <div className="absolute left-6 top-16 w-0.5 h-8 bg-gray-200 z-0"></div>
      )}
      
      <div className={`relative z-10 ${getRoleColor()} border rounded-xl p-4 mb-4`}>
        <div className="flex items-start space-x-3">
          {/* Role Icon */}
          <div className="flex-shrink-0 w-8 h-8 rounded-full bg-white border-2 border-current flex items-center justify-center">
            {getRoleIcon()}
          </div>
          
          {/* Message Content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center space-x-2">
                <h4 className="text-sm font-semibold text-gray-900">
                  {getRoleName()}
                </h4>
                <span className="text-xs text-gray-500">
                  #{index + 1}
                </span>
                {message.turnNumber && (
                  <span className="text-xs text-gray-400">
                    Turn {message.turnNumber}
                  </span>
                )}
                {message.isNewInTurn && (
                  <span className="text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded">
                    New
                  </span>
                )}
                {message.isDuplicate && (
                  <span className="text-xs bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded">
                    Duplicate
                  </span>
                )}
              </div>
              <div className="text-xs text-gray-400">
                {new Date(message.timestamp).toLocaleTimeString()}
              </div>
            </div>
            
            {/* Message Body */}
            <div className="prose prose-sm max-w-none">
              <MessageContent content={message.content} />
            </div>
          </div>
        </div>
        
        {/* Progress indicator */}
        <div className="mt-3 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="text-xs text-gray-500">
              Message {index + 1} of {totalMessages}
            </div>
            <div className="flex-1 bg-gray-200 rounded-full h-1 max-w-24">
              <div 
                className="bg-blue-500 h-1 rounded-full transition-all duration-300" 
                style={{ width: `${((index + 1) / totalMessages) * 100}%` }}
              ></div>
            </div>
          </div>
          
          {!isLast && (
            <div className="flex items-center space-x-1 text-xs text-gray-400">
              <ArrowRight className="w-3 h-3" />
              <span>Next</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}