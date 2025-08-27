export interface TrackedRequest {
  id: string;
  timestamp: string;
  method: string;
  endpoint: string;
  headers: Record<string, string | string[] | undefined>;
  body: any;
  originalModel?: string;
  routedModel?: string;
  transformations?: TransformationStep[];
  response?: {
    statusCode: number;
    statusText?: string;
    headers: Record<string, string | string[] | undefined>;
    body: any;
    bodyText?: string;
    responseTime: number;
    completedAt: string;
    streamingChunks?: string[];
    isStreaming?: boolean;
    tokenUsage?: {
      input_tokens?: number;
      output_tokens?: number;
      total_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
    };
  };
  // Additional fields for better tracking
  systemInstructions?: any[];
  availableTools?: any[];
  conversationHistory?: any[];
  modelConfig?: {
    max_tokens?: number;
    temperature?: number;
    top_p?: number;
    stream?: boolean;
    [key: string]: any;
  };
}

export interface TransformationStep {
  name: string;
  type: "router" | "transformer";
  before: any;
  after: any;
  timestamp: string;
  duration?: number;
}

export interface RequestStats {
  totalRequests: number;
  requestsLastMinute: number;
  requestsLast5Minutes: number;
  modelUsage: Record<string, number>;
  routedModelUsage: Record<string, number>;
  avgResponseTime: number;
  transformationCount: number;
}