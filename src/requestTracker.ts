import { FastifyRequest, FastifyReply } from "fastify";

interface TrackedRequest {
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

interface TransformationStep {
  name: string;
  type: "router" | "transformer";
  before: any;
  after: any;
  timestamp: string;
  duration?: number;
}

class RequestTracker {
  private requests: TrackedRequest[] = [];
  private maxRequests: number = 100;

  constructor(maxRequests: number = 100) {
    this.maxRequests = maxRequests;
  }

  startTracking(req: FastifyRequest): TrackedRequest {
    const trackedRequest: TrackedRequest = {
      id: `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      timestamp: new Date().toISOString(),
      method: req.method,
      endpoint: req.url,
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.body,
      transformations: []
    };

    // Extract detailed information from request body if present
    if (req.body && typeof req.body === "object") {
      const body = req.body as any;
      
      // Extract model information
      if ("model" in body) {
        trackedRequest.originalModel = body.model;
      }
      
      // Extract system instructions
      if (body.system) {
        trackedRequest.systemInstructions = body.system;
      }
      
      // Extract tools
      if (body.tools) {
        trackedRequest.availableTools = body.tools;
      }
      
      // Extract conversation history (messages)
      if (body.messages) {
        trackedRequest.conversationHistory = body.messages;
      }
      
      // Extract model configuration
      trackedRequest.modelConfig = {
        max_tokens: body.max_tokens,
        temperature: body.temperature,
        top_p: body.top_p,
        stream: body.stream,
        top_k: body.top_k,
        stop_sequences: body.stop_sequences,
        metadata: body.metadata
      };
      
      // Remove undefined values from modelConfig
      Object.keys(trackedRequest.modelConfig).forEach(key => {
        if (trackedRequest.modelConfig![key] === undefined) {
          delete trackedRequest.modelConfig![key];
        }
      });
    }

    this.requests.unshift(trackedRequest);
    
    // Keep only the latest requests
    if (this.requests.length > this.maxRequests) {
      this.requests = this.requests.slice(0, this.maxRequests);
    }

    return trackedRequest;
  }

  addTransformation(
    requestId: string,
    transformation: Omit<TransformationStep, "timestamp">
  ): void {
    const request = this.requests.find(r => r.id === requestId);
    if (request && request.transformations) {
      const startTime = Date.now();
      request.transformations.push({
        ...transformation,
        timestamp: new Date().toISOString(),
        duration: startTime - Date.parse(request.timestamp)
      });
      
      // Update routed model if this is a router transformation
      if (transformation.type === "router" && transformation.after && transformation.after.model) {
        request.routedModel = transformation.after.model;
      }
    }
  }

  completeTracking(
    requestId: string,
    reply: FastifyReply,
    responseBody: any,
    startTime: number
  ): void {
    const request = this.requests.find(r => r.id === requestId);
    if (request) {
      let parsedBody = responseBody;
      let bodyText = undefined;
      let streamingChunks = undefined;
      let isStreaming = false;
      
      // Handle different payload types
      if (responseBody) {
        if (typeof responseBody === 'string') {
          bodyText = responseBody;
          isStreaming = responseBody.includes('data: ') && responseBody.includes('event: ');
          
          if (isStreaming) {
            // Parse streaming response
            streamingChunks = responseBody.split('\n').filter(line => line.trim());
            parsedBody = this.parseStreamingResponse(responseBody);
          } else {
            try {
              parsedBody = JSON.parse(responseBody);
            } catch (e) {
              // Keep as string if not JSON
              parsedBody = responseBody;
            }
          }
        } else if (responseBody.toString && responseBody.constructor === Object) {
          // Already an object
          parsedBody = responseBody;
        } else if (Buffer.isBuffer(responseBody)) {
          const str = responseBody.toString();
          bodyText = str;
          isStreaming = str.includes('data: ') && str.includes('event: ');
          
          if (isStreaming) {
            streamingChunks = str.split('\n').filter(line => line.trim());
            parsedBody = this.parseStreamingResponse(str);
          } else {
            try {
              parsedBody = JSON.parse(str);
            } catch (e) {
              parsedBody = str;
            }
          }
        }
      }
      
      // Extract token usage from response if available
      let tokenUsage = undefined;
      if (parsedBody && typeof parsedBody === 'object') {
        if (parsedBody.usage) {
          tokenUsage = {
            input_tokens: parsedBody.usage.input_tokens,
            output_tokens: parsedBody.usage.output_tokens,
            total_tokens: parsedBody.usage.total_tokens || 
                         (parsedBody.usage.input_tokens && parsedBody.usage.output_tokens ? 
                          parsedBody.usage.input_tokens + parsedBody.usage.output_tokens : undefined),
            cache_creation_input_tokens: parsedBody.usage.cache_creation_input_tokens,
            cache_read_input_tokens: parsedBody.usage.cache_read_input_tokens
          };
        }
      }
      
      // Determine status text
      let statusText = 'Success';
      if (reply.statusCode >= 400) {
        statusText = reply.statusCode >= 500 ? 'Server Error' : 'Client Error';
      }
      
      request.response = {
        statusCode: reply.statusCode,
        statusText,
        headers: reply.getHeaders() as Record<string, string | string[] | undefined>,
        body: parsedBody,
        bodyText,
        responseTime: Date.now() - startTime,
        completedAt: new Date().toISOString(),
        streamingChunks,
        isStreaming,
        tokenUsage
      };
    }
  }
  
  // Parse streaming response to extract final assembled response
  private parseStreamingResponse(rawData: string): any {
    let assembledText = '';
    let finalUsage = undefined;
    let finalResponse = null;
    let responseModel = 'unknown';
    
    try {
      // Split by lines and process each SSE event
      const lines = rawData.split('\n').filter(line => line.trim());
      
      for (const line of lines) {
        // Look for data lines in SSE format
        if (line.startsWith('data: ')) {
          const jsonStr = line.substring(6).trim();
          
          // Skip non-JSON lines (like "data: [DONE]")
          if (!jsonStr.startsWith('{')) continue;
          
          try {
            const eventData = JSON.parse(jsonStr);
            
            // Handle Anthropic format (Claude)
            if (eventData.type === 'content_block_delta' && 
                eventData.delta && 
                eventData.delta.type === 'text_delta' && 
                typeof eventData.delta.text === 'string') {
              assembledText += eventData.delta.text;
            }
            
            // Handle OpenAI/GLM format
            if (eventData.choices && eventData.choices[0]) {
              const choice = eventData.choices[0];
              if (choice.delta && choice.delta.content) {
                assembledText += choice.delta.content;
              }
              // Extract model info
              if (eventData.model) {
                responseModel = eventData.model;
              }
            }
            
            // Extract usage from various formats
            if (eventData.type === 'message_stop' && eventData.usage) {
              finalUsage = eventData.usage; // Anthropic format
            } else if (eventData.usage) {
              finalUsage = eventData.usage; // OpenAI/GLM format
            }
            
            // Keep the final response object
            if (eventData.type === 'message_start' || eventData.type === 'message_delta') {
              finalResponse = eventData; // Anthropic format
            } else if (eventData.choices) {
              finalResponse = eventData; // OpenAI/GLM format
            }
          } catch (parseError) {
            // Skip malformed JSON
            continue;
          }
        }
      }
      
      // If we successfully extracted text, return a structured response
      if (assembledText.trim().length > 0) {
        return {
          type: 'message',
          content: [{
            type: 'text',
            text: assembledText
          }],
          usage: finalUsage,
          model: responseModel,
          role: 'assistant',
          streamParsed: true
        };
      }
      
      // Try to find a complete response in the raw data
      const completeResponse = this.findCompleteResponse(lines);
      if (completeResponse) {
        return completeResponse;
      }
    } catch (error) {
      console.error('Error parsing streaming response:', error);
    }
    
    // Return raw data as fallback
    return { 
      rawStreamData: rawData.length > 1000 ? rawData.substring(0, 1000) + '...' : rawData,
      streamingDetected: true,
      parseFailure: true
    };
  }
  
  // Try to find a complete response in the streaming data
  private findCompleteResponse(lines: string[]): any {
    // Look for the final complete response at the end
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 10); i--) {
      const line = lines[i];
      if (line.startsWith('data: ')) {
        const jsonStr = line.substring(6).trim();
        if (jsonStr.startsWith('{')) {
          try {
            const eventData = JSON.parse(jsonStr);
            // If this looks like a complete response, return it
            if (eventData.choices && eventData.choices[0] && 
                eventData.choices[0].message && eventData.choices[0].message.content) {
              return eventData;
            }
            // Anthropic complete message
            if (eventData.type === 'message' && eventData.content) {
              return eventData;
            }
          } catch (e) {
            continue;
          }
        }
      }
    }
    return null;
  }

  getRequests(limit: number = 50, offset: number = 0): TrackedRequest[] {
    return this.requests.slice(offset, offset + limit);
  }

  getRequest(id: string): TrackedRequest | undefined {
    return this.requests.find(r => r.id === id);
  }

  clearRequests(): void {
    this.requests = [];
  }

  // Get statistics
  getStats() {
    const now = Date.now();
    const oneMinuteAgo = now - 60000;
    const fiveMinutesAgo = now - 300000;
    
    const recentRequests = this.requests.filter(
      r => new Date(r.timestamp).getTime() > oneMinuteAgo
    );
    
    const last5MinRequests = this.requests.filter(
      r => new Date(r.timestamp).getTime() > fiveMinutesAgo
    );

    // Model usage statistics
    const modelUsage: Record<string, number> = {};
    const routedModelUsage: Record<string, number> = {};
    
    this.requests.forEach(req => {
      if (req.originalModel) {
        modelUsage[req.originalModel] = (modelUsage[req.originalModel] || 0) + 1;
      }
      if (req.routedModel) {
        routedModelUsage[req.routedModel] = (routedModelUsage[req.routedModel] || 0) + 1;
      }
    });

    // Average response time for completed requests
    const responseTimes = this.requests
      .filter(r => r.response?.responseTime && r.response.responseTime > 0)
      .map(r => r.response!.responseTime);
    
    const avgResponseTime = responseTimes.length > 0
      ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
      : 0;

    // Success rate
    const completedRequests = this.requests.filter(r => r.response);
    const successfulRequests = completedRequests.filter(r => r.response!.statusCode < 400);
    const successRate = completedRequests.length > 0 
      ? (successfulRequests.length / completedRequests.length) * 100 
      : 0;

    return {
      totalRequests: this.requests.length,
      requestsLastMinute: recentRequests.length,
      requestsLast5Minutes: last5MinRequests.length,
      completedRequests: completedRequests.length,
      successRate: Math.round(successRate * 10) / 10, // Round to 1 decimal
      modelUsage,
      routedModelUsage,
      avgResponseTime: Math.round(avgResponseTime),
      transformationCount: this.requests.reduce(
        (sum, r) => sum + (r.transformations?.length || 0),
        0
      )
    };
  }
}

export { RequestTracker, TrackedRequest, TransformationStep };