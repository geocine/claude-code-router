import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { 
  RefreshCw, 
  Trash2, 
  Activity, 
  Clock, 
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  MessageCircle,
  Bot,
  Zap,
  User,
  Brain,
  Cpu,
  Hash,
  Database,
  FileText,
  Settings2,
  Wrench,
  AlertTriangle
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MessageContent } from "./MessageContent";
import type { TrackedRequest, RequestStats } from "@/types/request";

export function RequestMonitor() {
  const { t } = useTranslation();
  const [requests, setRequests] = useState<TrackedRequest[]>([]);
  const [stats, setStats] = useState<RequestStats | null>(null);
  const [selectedRequest, setSelectedRequest] = useState<TrackedRequest | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [expandedRequests, setExpandedRequests] = useState<Set<string>>(new Set());

  const fetchRequests = async () => {
    setIsLoading(true);
    try {
      const response = await api.get<{ requests: TrackedRequest[] }>("/requests");
      setRequests(response.requests);
      
      const statsResponse = await api.get<RequestStats>("/requests/stats");
      setStats(statsResponse);
    } catch (error) {
      console.error("Failed to fetch requests:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const clearRequests = async () => {
    try {
      await api.clearRequests();
      setRequests([]);
      setStats(null);
    } catch (error) {
      console.error("Failed to clear requests:", error);
    }
  };

  useEffect(() => {
    fetchRequests();
    // Auto-refresh every 5 seconds
    const interval = setInterval(fetchRequests, 5000);
    return () => clearInterval(interval);
  }, []);

  const toggleRequestExpand = (id: string) => {
    const newExpanded = new Set(expandedRequests);
    if (newExpanded.has(id)) {
      newExpanded.delete(id);
    } else {
      newExpanded.add(id);
    }
    setExpandedRequests(newExpanded);
  };

  const getModelBadgeColor = (model: string | undefined) => {
    if (!model) return "secondary";
    if (model.includes("opus")) return "default";
    if (model.includes("sonnet")) return "secondary";
    if (model.includes("haiku")) return "outline";
    if (model.includes("gpt")) return "destructive";
    return "secondary";
  };

  const formatResponseTime = (ms: number) => {
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  const hasFailedToolCall = (request: TrackedRequest): boolean => {
    // Check if the request has any messages with tool_result content that has errors
    const messages = request.body?.messages || [];
    for (const message of messages) {
      if (Array.isArray(message.content)) {
        for (const contentItem of message.content) {
          if (contentItem.type === 'tool_result' && contentItem.is_error === true) {
            return true;
          }
        }
      }
    }
    
    // Also check response content for failed tool calls
    if (request.response?.body?.content) {
      const content = request.response.body.content;
      if (Array.isArray(content)) {
        for (const contentItem of content) {
          if (contentItem.type === 'tool_result' && contentItem.is_error === true) {
            return true;
          }
        }
      }
    }
    
    return false;
  };

  return (
    <Card className="flex h-full flex-col rounded-lg border shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between border-b p-4">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-blue-600" />
          <CardTitle className="text-lg">{t("requestMonitor.title")}</CardTitle>
          {stats && (
            <Badge variant="secondary">
              {stats.requestsLastMinute} {t("requestMonitor.perMinute")}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => fetchRequests()}
            disabled={isLoading}
            className="transition-all-ease hover:scale-110"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={clearRequests}
            className="transition-all-ease hover:scale-110 text-red-500"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      
      <CardContent className="flex-grow overflow-y-auto p-4">
        {/* Stats Summary */}
        {stats && (
          <div className="grid grid-cols-3 gap-4 mb-4">
            <div className="bg-gray-50 rounded-lg p-3">
              <div className="text-xs text-gray-500 mb-1">{t("requestMonitor.totalRequests")}</div>
              <div className="text-xl font-semibold">{stats.totalRequests}</div>
            </div>
            <div className="bg-gray-50 rounded-lg p-3">
              <div className="text-xs text-gray-500 mb-1">{t("requestMonitor.avgResponseTime")}</div>
              <div className="text-xl font-semibold">{formatResponseTime(stats.avgResponseTime)}</div>
            </div>
            <div className="bg-gray-50 rounded-lg p-3">
              <div className="text-xs text-gray-500 mb-1">{t("requestMonitor.transformations")}</div>
              <div className="text-xl font-semibold">{stats.transformationCount}</div>
            </div>
          </div>
        )}

        {/* Request List */}
        <div className="space-y-2">
          {requests.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              {t("requestMonitor.noRequests")}
            </div>
          ) : (
            requests.map((request) => (
              <div
                key={request.id}
                className="border rounded-lg p-3 hover:bg-gray-50 transition-colors cursor-pointer"
                onClick={() => toggleRequestExpand(request.id)}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <button className="p-1">
                      {expandedRequests.has(request.id) ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </button>
                    
                    <Badge className="text-xs">
                      {request.method}
                    </Badge>
                    
                    {request.originalModel && (
                      <Badge variant={getModelBadgeColor(request.originalModel)}>
                        {request.originalModel}
                      </Badge>
                    )}
                    
                    {request.routedModel && request.routedModel !== request.originalModel && (
                      <>
                        <ArrowRightLeft className="h-3 w-3 text-gray-400" />
                        <Badge variant={getModelBadgeColor(request.routedModel)}>
                          {request.routedModel}
                        </Badge>
                      </>
                    )}
                    
                    {request.transformations && request.transformations.length > 0 && (
                      <Badge variant="outline" className="text-xs">
                        <Zap className="h-3 w-3 mr-1" />
                        {request.transformations.length} transforms
                      </Badge>
                    )}
                    
                    {hasFailedToolCall(request) && (
                      <Badge variant="destructive" className="text-xs">
                        <AlertTriangle className="h-3 w-3 mr-1" />
                        Failed Tool Call
                      </Badge>
                    )}
                  </div>
                  
                  <div className="flex items-center gap-2 text-xs text-gray-500">
                    {request.response && (
                      <>
                        <Badge 
                          variant={request.response.statusCode < 400 ? "success" : "destructive"}
                          className="text-xs"
                        >
                          {request.response.statusCode} {request.response.statusText || ''}
                        </Badge>
                        <Clock className="h-3 w-3" />
                        <span>{formatResponseTime(request.response.responseTime)}</span>
                        {request.response.tokenUsage && (
                          <>
                            <Hash className="h-3 w-3" />
                            <span>
                              {request.response.tokenUsage.total_tokens || 
                               (request.response.tokenUsage.input_tokens || 0) + (request.response.tokenUsage.output_tokens || 0)} tokens
                            </span>
                          </>
                        )}
                        {request.response.isStreaming && (
                          <>
                            <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded">
                              Streaming
                            </span>
                          </>
                        )}
                      </>
                    )}
                    <span>{new Date(request.timestamp).toLocaleTimeString()}</span>
                  </div>
                </div>
                
                {expandedRequests.has(request.id) && (
                  <div className="mt-3 pt-3 border-t space-y-2">
                    <div className="text-sm">
                      <span className="font-medium text-gray-600">Endpoint:</span>{" "}
                      <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">
                        {request.endpoint}
                      </code>
                    </div>
                    
                    {request.transformations && request.transformations.length > 0 && (
                      <div className="space-y-1">
                        <span className="font-medium text-gray-600 text-sm">Transformations:</span>
                        {request.transformations.map((transform, idx) => (
                          <div key={idx} className="ml-4 text-xs bg-gray-50 rounded p-2">
                            <div className="flex items-center justify-between">
                              <span className="font-medium">{transform.name}</span>
                              <Badge variant="outline" className="text-xs">
                                {transform.type}
                              </Badge>
                            </div>
                            {transform.duration && (
                              <div className="text-gray-500 mt-1">
                                Duration: {formatResponseTime(transform.duration)}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedRequest(request);
                      }}
                    >
                      {t("requestMonitor.viewDetails")}
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </CardContent>

      {/* Request Details Dialog */}
      <Dialog open={!!selectedRequest} onOpenChange={() => setSelectedRequest(null)}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("requestMonitor.requestDetails")}</DialogTitle>
          </DialogHeader>
          {selectedRequest && (
            <div className="space-y-4">
              {/* Request Info */}
              <div className="space-y-2">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <Database className="h-4 w-4" />
                  Request Overview
                </h3>
                <div className="bg-gray-50 rounded p-3 space-y-1 text-sm">
                  <div><strong>ID:</strong> {selectedRequest.id}</div>
                  <div><strong>Method:</strong> {selectedRequest.method}</div>
                  <div><strong>Endpoint:</strong> {selectedRequest.endpoint}</div>
                  <div><strong>Timestamp:</strong> {new Date(selectedRequest.timestamp).toLocaleString()}</div>
                  {selectedRequest.originalModel && (
                    <div><strong>Model Used:</strong> {selectedRequest.originalModel}</div>
                  )}
                  {selectedRequest.routedModel && selectedRequest.routedModel !== selectedRequest.originalModel && (
                    <div className="flex items-center gap-2">
                      <strong>Routed To:</strong> 
                      <Badge variant="secondary">{selectedRequest.routedModel}</Badge>
                      <ArrowRightLeft className="h-3 w-3 text-gray-400" />
                      <span className="text-xs text-gray-500">Model was changed by router</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Request Body - Messages */}
              {selectedRequest.body && selectedRequest.body.messages && (
                <div className="space-y-2">
                  <h3 className="font-semibold text-sm flex items-center gap-2">
                    <MessageCircle className="h-4 w-4" />
                    Conversation Messages
                  </h3>
                  <div className="space-y-3">
                    {selectedRequest.body.messages.map((message: any, index: number) => {
                      const roleIcons: Record<string, any> = {
                        'user': User,
                        'assistant': Bot,
                        'system': Cpu
                      };
                      const Icon = roleIcons[message.role] || MessageCircle;
                      const roleColors: Record<string, string> = {
                        'user': 'bg-blue-50 border-blue-200',
                        'assistant': 'bg-gray-50 border-gray-200',
                        'system': 'bg-yellow-50 border-yellow-200'
                      };
                      const bgColor = roleColors[message.role] || 'bg-gray-50 border-gray-200';
                      
                      return (
                        <div key={index} className={`rounded-lg p-4 border ${bgColor}`}>
                          <div className="flex items-center gap-2 mb-3">
                            <div className="w-8 h-8 bg-white rounded-lg flex items-center justify-center border border-gray-200">
                              <Icon className="w-4 h-4 text-gray-600" />
                            </div>
                            <span className="font-medium capitalize text-gray-900">{message.role}</span>
                            <span className="text-xs text-gray-500 bg-white px-2 py-1 rounded-full border border-gray-200">
                              #{index + 1}
                            </span>
                          </div>
                          <MessageContent content={message.content} />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Model Configuration */}
              {(selectedRequest.modelConfig || selectedRequest.body) && (
                <div className="space-y-2">
                  <h3 className="font-semibold text-sm flex items-center gap-2">
                    <Settings2 className="h-4 w-4" />
                    Model Configuration
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    {(selectedRequest.modelConfig?.max_tokens || selectedRequest.body?.max_tokens) && (
                      <div className="bg-blue-50 border border-blue-200 rounded p-2">
                        <div className="text-xs text-blue-600">Max Tokens</div>
                        <div className="text-lg font-semibold text-blue-700">
                          {selectedRequest.modelConfig?.max_tokens || selectedRequest.body?.max_tokens}
                        </div>
                      </div>
                    )}
                    {(selectedRequest.modelConfig?.temperature !== undefined || selectedRequest.body?.temperature !== undefined) && (
                      <div className="bg-orange-50 border border-orange-200 rounded p-2">
                        <div className="text-xs text-orange-600">Temperature</div>
                        <div className="text-lg font-semibold text-orange-700">
                          {selectedRequest.modelConfig?.temperature ?? selectedRequest.body?.temperature}
                        </div>
                      </div>
                    )}
                    {(selectedRequest.modelConfig?.top_p !== undefined || selectedRequest.body?.top_p !== undefined) && (
                      <div className="bg-purple-50 border border-purple-200 rounded p-2">
                        <div className="text-xs text-purple-600">Top P</div>
                        <div className="text-lg font-semibold text-purple-700">
                          {selectedRequest.modelConfig?.top_p ?? selectedRequest.body?.top_p}
                        </div>
                      </div>
                    )}
                    {(selectedRequest.modelConfig?.stream !== undefined || selectedRequest.body?.stream !== undefined) && (
                      <div className="bg-green-50 border border-green-200 rounded p-2">
                        <div className="text-xs text-green-600">Streaming</div>
                        <div className="text-lg font-semibold text-green-700">
                          {(selectedRequest.modelConfig?.stream ?? selectedRequest.body?.stream) ? 'Enabled' : 'Disabled'}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
              
              {/* System Instructions */}
              {(selectedRequest.systemInstructions || selectedRequest.body?.system) && (
                <div className="space-y-2">
                  <h3 className="font-semibold text-sm flex items-center gap-2">
                    <Cpu className="h-4 w-4" />
                    System Instructions
                  </h3>
                  <div className="space-y-2">
                    {(selectedRequest.systemInstructions || selectedRequest.body?.system || []).map((sys: any, idx: number) => (
                      <div key={idx} className="bg-yellow-50 border border-yellow-200 rounded p-3">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-medium text-yellow-700">System Instruction #{idx + 1}</span>
                          {sys.cache_control && (
                            <Badge variant="outline" className="text-xs">
                              Cache: {sys.cache_control.type}
                            </Badge>
                          )}
                        </div>
                        <div className="text-sm text-gray-700 whitespace-pre-wrap">
                          {sys.text || JSON.stringify(sys, null, 2)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              
              {/* Available Tools */}
              {(selectedRequest.availableTools || selectedRequest.body?.tools) && (
                <div className="space-y-2">
                  <h3 className="font-semibold text-sm flex items-center gap-2">
                    <Wrench className="h-4 w-4" />
                    Available Tools ({(selectedRequest.availableTools || selectedRequest.body?.tools || []).length})
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    {(selectedRequest.availableTools || selectedRequest.body?.tools || []).map((tool: any, idx: number) => (
                      <div key={idx} className="bg-indigo-50 border border-indigo-200 rounded p-2">
                        <div className="flex items-center gap-2 mb-1">
                          <Wrench className="h-3 w-3 text-indigo-600" />
                          <span className="text-sm font-medium text-indigo-700">{tool.name}</span>
                        </div>
                        {tool.description && (
                          <div className="text-xs text-gray-600 line-clamp-2" title={tool.description}>
                            {tool.description}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <details className="cursor-pointer">
                    <summary className="text-xs text-blue-600 hover:text-blue-800 underline">
                      View Full Tools Configuration
                    </summary>
                    <pre className="mt-2 bg-gray-50 rounded p-3 text-xs overflow-x-auto">
                      {JSON.stringify(selectedRequest.availableTools || selectedRequest.body?.tools, null, 2)}
                    </pre>
                  </details>
                </div>
              )}
              
              {/* Full Request Payload */}
              {selectedRequest.body && (
                <div className="space-y-2">
                  <h3 className="font-semibold text-sm flex items-center gap-2">
                    <FileText className="h-4 w-4" />
                    Full Request Payload
                  </h3>
                  <details className="cursor-pointer">
                    <summary className="text-xs text-blue-600 hover:text-blue-800 underline">
                      View Complete Request JSON
                    </summary>
                    <pre className="mt-2 bg-gray-50 rounded p-3 text-xs overflow-x-auto max-h-96">
                      {JSON.stringify(selectedRequest.body, null, 2)}
                    </pre>
                  </details>
                </div>
              )}

              {/* Transformations */}
              {selectedRequest.transformations && selectedRequest.transformations.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-semibold text-sm">Transformations</h3>
                  {selectedRequest.transformations.map((transform, idx) => (
                    <div key={idx} className="bg-gray-50 rounded p-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-medium">{transform.name}</span>
                        <Badge variant="outline">{transform.type}</Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="text-xs text-gray-600 mb-1">Before</div>
                          <pre className="bg-white rounded p-2 text-xs overflow-x-auto border">
                            {JSON.stringify(transform.before, null, 2)}
                          </pre>
                        </div>
                        <div>
                          <div className="text-xs text-gray-600 mb-1">After</div>
                          <pre className="bg-white rounded p-2 text-xs overflow-x-auto border">
                            {JSON.stringify(transform.after, null, 2)}
                          </pre>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Response */}
              {selectedRequest.response && (
                <div className="space-y-2">
                  <h3 className="font-semibold text-sm flex items-center gap-2">
                    <Activity className="h-4 w-4" />
                    Response Details
                  </h3>
                  <div className="grid grid-cols-3 gap-3">
                    <div className={`rounded p-2 border ${
                      selectedRequest.response.statusCode < 400 
                        ? 'bg-green-50 border-green-200' 
                        : 'bg-red-50 border-red-200'
                    }`}>
                      <div className="text-xs text-gray-600">HTTP Status</div>
                      <div className={`text-lg font-semibold ${
                        selectedRequest.response.statusCode < 400 
                          ? 'text-green-700' 
                          : 'text-red-700'
                      }`}>
                        {selectedRequest.response.statusCode} {selectedRequest.response.statusText || ''}
                      </div>
                    </div>
                    <div className="bg-blue-50 border border-blue-200 rounded p-2">
                      <div className="text-xs text-blue-600">Response Time</div>
                      <div className="text-lg font-semibold text-blue-700">
                        {formatResponseTime(selectedRequest.response.responseTime)}
                      </div>
                    </div>
                    <div className="bg-gray-50 border border-gray-200 rounded p-2">
                      <div className="text-xs text-gray-600">Completed At</div>
                      <div className="text-sm font-medium text-gray-700">
                        {new Date(selectedRequest.response.completedAt).toLocaleTimeString()}
                      </div>
                    </div>
                  </div>
                  
                  {/* Response Content - Parse for assistant message */}
                  {selectedRequest.response.body && selectedRequest.response.body.content && (
                    <div className="space-y-2">
                      <h4 className="font-semibold text-sm flex items-center gap-2">
                        <Bot className="h-4 w-4" />
                        Assistant Response
                      </h4>
                      <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                        <MessageContent content={selectedRequest.response.body.content} />
                      </div>
                    </div>
                  )}
                  
                  {/* Token Usage */}
                  {(selectedRequest.response.tokenUsage || selectedRequest.response.body?.usage) && (
                    <div className="space-y-2">
                      <h4 className="font-semibold text-sm flex items-center gap-2">
                        <Brain className="h-4 w-4" />
                        Token Usage
                      </h4>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                        <div className="bg-indigo-50 border border-indigo-200 rounded p-2">
                          <div className="text-xs text-indigo-600">Input Tokens</div>
                          <div className="text-lg font-semibold text-indigo-700">
                            {(selectedRequest.response.tokenUsage?.input_tokens || 
                              selectedRequest.response.body?.usage?.input_tokens)?.toLocaleString() || '0'}
                          </div>
                        </div>
                        <div className="bg-emerald-50 border border-emerald-200 rounded p-2">
                          <div className="text-xs text-emerald-600">Output Tokens</div>
                          <div className="text-lg font-semibold text-emerald-700">
                            {(selectedRequest.response.tokenUsage?.output_tokens || 
                              selectedRequest.response.body?.usage?.output_tokens)?.toLocaleString() || '0'}
                          </div>
                        </div>
                        <div className="bg-purple-50 border border-purple-200 rounded p-2">
                          <div className="text-xs text-purple-600">Total Tokens</div>
                          <div className="text-lg font-semibold text-purple-700">
                            {(selectedRequest.response.tokenUsage?.total_tokens || 
                              selectedRequest.response.body?.usage?.total_tokens ||
                              ((selectedRequest.response.tokenUsage?.input_tokens || 0) + 
                               (selectedRequest.response.tokenUsage?.output_tokens || 0)))?.toLocaleString() || '0'}
                          </div>
                        </div>
                        {(selectedRequest.response.tokenUsage?.cache_read_input_tokens || 
                          selectedRequest.response.body?.usage?.cache_read_input_tokens) ? (
                          <div className="bg-yellow-50 border border-yellow-200 rounded p-2">
                            <div className="text-xs text-yellow-600">Cached Tokens</div>
                            <div className="text-lg font-semibold text-yellow-700">
                              {(selectedRequest.response.tokenUsage?.cache_read_input_tokens || 
                                selectedRequest.response.body?.usage?.cache_read_input_tokens)?.toLocaleString()}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  )}
                  
                  {/* Response Headers */}
                  {selectedRequest.response.headers && (
                    <div className="space-y-2">
                      <h4 className="font-semibold text-sm">Response Headers</h4>
                      <details className="cursor-pointer">
                        <summary className="text-xs text-blue-600 hover:text-blue-800 underline">
                          View Response Headers
                        </summary>
                        <pre className="mt-2 bg-gray-50 rounded p-3 text-xs overflow-x-auto">
                          {JSON.stringify(selectedRequest.response.headers, null, 2)}
                        </pre>
                      </details>
                    </div>
                  )}
                  
                  {/* Streaming Chunks */}
                  {selectedRequest.response.isStreaming && selectedRequest.response.streamingChunks && (
                    <div className="space-y-2">
                      <h4 className="font-semibold text-sm">Streaming Data</h4>
                      <details className="cursor-pointer">
                        <summary className="text-xs text-blue-600 hover:text-blue-800 underline">
                          View Streaming Chunks ({selectedRequest.response.streamingChunks.length} chunks)
                        </summary>
                        <pre className="mt-2 bg-gray-50 rounded p-3 text-xs overflow-x-auto max-h-96">
                          {selectedRequest.response.streamingChunks.join('\n')}
                        </pre>
                      </details>
                    </div>
                  )}
                  
                  {/* Raw Response Text */}
                  {selectedRequest.response.bodyText && (
                    <div className="space-y-2">
                      <h4 className="font-semibold text-sm">Raw Response</h4>
                      <details className="cursor-pointer">
                        <summary className="text-xs text-blue-600 hover:text-blue-800 underline">
                          View Raw Response Text
                        </summary>
                        <pre className="mt-2 bg-gray-50 rounded p-3 text-xs overflow-x-auto max-h-96">
                          {selectedRequest.response.bodyText}
                        </pre>
                      </details>
                    </div>
                  )}
                  
                  {/* Full Response Body JSON (Collapsible) */}
                  {selectedRequest.response.body && (
                    <details className="cursor-pointer">
                      <summary className="text-xs text-blue-600 hover:text-blue-800 underline">
                        View Parsed Response JSON
                      </summary>
                      <pre className="mt-2 bg-gray-50 rounded p-3 text-xs overflow-x-auto max-h-96">
                        {JSON.stringify(selectedRequest.response.body, null, 2)}
                      </pre>
                    </details>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}