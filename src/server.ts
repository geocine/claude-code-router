import Server from "@musistudio/llms";
import { readConfigFile, writeConfigFile, backupConfigFile } from "./utils";
import { checkForUpdates, performUpdate } from "./utils";
import { join } from "path";
import fastifyStatic from "@fastify/static";
import { RequestTracker, TrackedRequest } from "./requestTracker";
import { GenericStorage } from "./storage";
import { ClaudeConversationService } from "./conversationService";
import { get_encoding } from "tiktoken";

const enc = get_encoding("cl100k_base");

const calculateTokenCount = (messages: any[], system: any, tools: any[]) => {
  let tokenCount = 0;
  if (Array.isArray(messages)) {
    messages.forEach((message) => {
      if (typeof message.content === "string") {
        tokenCount += enc.encode(message.content).length;
      } else if (Array.isArray(message.content)) {
        message.content.forEach((contentPart: any) => {
          if (contentPart.type === "text") {
            tokenCount += enc.encode(contentPart.text).length;
          } else if (contentPart.type === "tool_use") {
            tokenCount += enc.encode(JSON.stringify(contentPart.input)).length;
          } else if (contentPart.type === "tool_result") {
            tokenCount += enc.encode(
              typeof contentPart.content === "string"
                ? contentPart.content
                : JSON.stringify(contentPart.content)
            ).length;
          }
        });
      }
    });
  }
  if (typeof system === "string") {
    tokenCount += enc.encode(system).length;
  } else if (Array.isArray(system)) {
    system.forEach((item: any) => {
      if (item.type !== "text") return;
      if (typeof item.text === "string") {
        tokenCount += enc.encode(item.text).length;
      } else if (Array.isArray(item.text)) {
        item.text.forEach((textPart: any) => {
          tokenCount += enc.encode(textPart || "").length;
        });
      }
    });
  }
  if (tools) {
    tools.forEach((tool: any) => {
      if (tool.description) {
        tokenCount += enc.encode(tool.name + tool.description).length;
      }
      if (tool.input_schema) {
        tokenCount += enc.encode(JSON.stringify(tool.input_schema)).length;
      }
    });
  }
  return tokenCount;
};

export const createServer = (config: any): Server => {
  const server = new Server(config);
  const requestTracker = new RequestTracker(100);
  const storage = new GenericStorage();
  const conversationService = new ClaudeConversationService();
  
  // Expose services to the server for middleware access
  (server.app as any).requestTracker = requestTracker;
  (server.app as any).storage = storage;
  (server.app as any).conversationService = conversationService;

  // Add request tracking middleware for LLM API calls
  server.app.addHook('onRequest', async (request, reply) => {
    console.log(`[DEBUG] Request URL: ${request.url}, Method: ${request.method}`);
    
    // Track only LLM API requests (messages, completions endpoints)
    if (request.url.includes('/messages') || request.url.includes('/completions') || 
        request.url.includes('/chat/completions') || request.url.includes('/v1/')) {
      console.log(`[DEBUG] Tracking request: ${request.method} ${request.url}`);
      
      (request as any).shouldTrack = true;
      (request as any).trackingStartTime = Date.now();
    }
  });
  
  // Hook into route handler to capture transformations and save to SQLite
  server.app.addHook('preHandler', async (request, reply) => {
    // Start tracking if flagged and body is now available
    if ((request as any).shouldTrack && !((request as any).trackingId)) {
      const trackedReq = requestTracker.startTracking(request);
      (request as any).trackingId = trackedReq.id;
      (request as any).originalBody = JSON.parse(JSON.stringify(request.body || {}));
      
      // Add tracking ID to request body and capture original model before routing
      if (request.body && typeof request.body === 'object') {
        (request.body as any)._trackingId = trackedReq.id;
        // Capture the original model before routing transforms it
        (request as any).originalModelBeforeRouting = (request.body as any).model;
        console.log(`[DEBUG] Original model before routing for ${trackedReq.id}: ${(request.body as any).model}`);
      }
      
      // Save to SQLite now that body is available
      try {
        console.log(`[DEBUG] Saving request ${trackedReq.id} to SQLite with body`);
        // Update tracked request with routing info if available
        const originalModelBeforeRouting = (request as any).originalModelBeforeRouting;
        if (originalModelBeforeRouting && request.body && (request.body as any).model !== originalModelBeforeRouting) {
          trackedReq.originalModel = originalModelBeforeRouting;
          trackedReq.routedModel = (request.body as any).model;
        }
        
        storage.saveRequest({
          id: trackedReq.id,
          timestamp: trackedReq.timestamp,
          method: trackedReq.method,
          endpoint: trackedReq.endpoint,
          headers: trackedReq.headers,
          body: trackedReq.body,
          originalModel: trackedReq.originalModel,
          routedModel: trackedReq.routedModel
        });
        console.log(`[DEBUG] Successfully saved request ${trackedReq.id} to SQLite`);
      } catch (error) {
        console.error('Failed to save request to storage:', error);
      }
    }
    
    // Check for transformations and setup response capture
    const trackingId = (request as any).trackingId;
    if (trackingId && (request as any).originalBody) {
      const currentBody = request.body as any;
      const originalBody = (request as any).originalBody;
      
      // Check if model was changed by router
      const originalModelBeforeRouting = (request as any).originalModelBeforeRouting;
      if (currentBody?.model && originalModelBeforeRouting && currentBody.model !== originalModelBeforeRouting) {
        console.log(`[DEBUG] Model routing detected for ${trackingId}: ${originalModelBeforeRouting} → ${currentBody.model}`);
        
        // Update the tracked request with correct original and routed models
        const trackedReq = requestTracker.getRequest(trackingId);
        if (trackedReq) {
          trackedReq.originalModel = originalModelBeforeRouting;
          trackedReq.routedModel = currentBody.model;
        }
        
        // Add transformation record
        requestTracker.addTransformation(trackingId, {
          name: 'Router',
          type: 'router',
          before: { model: originalModelBeforeRouting },
          after: { model: currentBody.model }
        });
      }
      
      // Set up response stream interception now that trackingId is available
      const originalWrite = reply.raw.write;
      const originalEnd = reply.raw.end;
      
      (request as any).responseChunks = [];
      
      // Override write to capture chunks
      reply.raw.write = function(chunk, encoding, callback) {
        if (chunk) {
          (request as any).responseChunks.push(Buffer.from(chunk));
          console.log(`[DEBUG] Captured response chunk for ${trackingId}:`, chunk.toString().substring(0, 100));
        }
        return originalWrite.call(this, chunk, encoding, callback);
      };
      
      // Override end to capture final chunk
      reply.raw.end = function(chunk, encoding, callback) {
        if (chunk) {
          (request as any).responseChunks.push(Buffer.from(chunk));
          console.log(`[DEBUG] Captured final response chunk for ${trackingId}:`, chunk.toString().substring(0, 100));
        }
        return originalEnd.call(this, chunk, encoding, callback);
      };
    }
  });
  
  // Hook into the transformation system to track routing and transformations
  // Use a setTimeout to ensure services are initialized
  setTimeout(() => {
    try {
      console.log('[DEBUG] Attempting to hook into transformation services...');
      const llmServer = server.app._server as any;
      console.log('[DEBUG] LLM Server available:', !!llmServer);
      
      const transformerService = llmServer?.transformerService;
      const providerService = llmServer?.providerService;
      
      console.log('[DEBUG] Transformer service available:', !!transformerService);
      console.log('[DEBUG] Provider service available:', !!providerService);
      
      if (transformerService && providerService) {
        console.log('[DEBUG] Hooked into transformer and provider services');
        
        // Hook into provider service to track routing decisions
        const originalGetProvider = providerService.getProvider.bind(providerService);
        providerService.getProvider = function(name: string) {
          const provider = originalGetProvider(name);
          if (provider) {
            console.log(`[DEBUG] Provider ${name} selected`);
          }
          return provider;
        };
        
        // Patch the transformer service to track transformations
        const originalGetTransformer = transformerService.getTransformer.bind(transformerService);
        transformerService.getTransformer = function(name: string) {
          console.log(`[DEBUG] getTransformer called for: ${name}`);
          const transformer = originalGetTransformer(name);
          if (transformer && typeof transformer === 'object') {
            console.log(`[DEBUG] Got transformer object for ${name}:`, Object.keys(transformer));
            // Wrap transformer methods to track usage
            const originalTransformRequestIn = transformer.transformRequestIn;
            const originalTransformRequestOut = transformer.transformRequestOut;
            const originalTransformResponseIn = transformer.transformResponseIn;
            const originalTransformResponseOut = transformer.transformResponseOut;
            
            if (originalTransformRequestIn) {
              console.log(`[DEBUG] Patching transformRequestIn for ${name}`);
              transformer.transformRequestIn = async function(request: any, provider: any) {
                const trackingId = (request as any)?._trackingId;
                console.log(`[DEBUG] Transformer ${name} transformRequestIn called for ${trackingId}`, {
                  hasTrackingId: !!trackingId,
                  requestKeys: Object.keys(request || {}),
                  providerName: provider?.name
                });
                
                const beforeData = JSON.parse(JSON.stringify(request));
                const result = await originalTransformRequestIn.call(this, request, provider);
                const afterData = JSON.parse(JSON.stringify(result.body || result));
                
                if (trackingId) {
                  requestTracker.addTransformation(trackingId, {
                    name: `${name} (RequestIn)`,
                    type: 'transformer',
                    before: beforeData,
                    after: afterData
                  });
                }
                
                return result;
              };
            }
            
            if (originalTransformRequestOut) {
              transformer.transformRequestOut = async function(request: any) {
                const trackingId = (request as any)?._trackingId;
                console.log(`[DEBUG] Transformer ${name} transformRequestOut called for ${trackingId}`);
                
                const beforeData = JSON.parse(JSON.stringify(request));
                const result = await originalTransformRequestOut.call(this, request);
                const afterData = JSON.parse(JSON.stringify(result.body || result));
                
                if (trackingId) {
                  requestTracker.addTransformation(trackingId, {
                    name: `${name} (RequestOut)`,
                    type: 'transformer',
                    before: beforeData,
                    after: afterData
                  });
                  
                  // Track model routing if it changed
                  if (beforeData.model && afterData.model && beforeData.model !== afterData.model) {
                    const trackedReq = requestTracker.getRequest(trackingId);
                    if (trackedReq) {
                      trackedReq.routedModel = afterData.model;
                    }
                  }
                }
                
                return result;
              };
            }
            
            if (originalTransformResponseIn) {
              transformer.transformResponseIn = async function(response: any) {
                const trackingId = response._trackingId;
                console.log(`[DEBUG] Transformer ${name} transformResponseIn called for ${trackingId}`);
                
                const beforeData = JSON.parse(JSON.stringify(response));
                const result = await originalTransformResponseIn.call(this, response);
                const afterData = JSON.parse(JSON.stringify(result));
                
                if (trackingId) {
                  requestTracker.addTransformation(trackingId, {
                    name: `${name} (ResponseIn)`,
                    type: 'transformer',
                    before: beforeData,
                    after: afterData
                  });
                }
                
                return result;
              };
            }
            
            if (originalTransformResponseOut) {
              transformer.transformResponseOut = async function(response: any) {
                const trackingId = response._trackingId;
                console.log(`[DEBUG] Transformer ${name} transformResponseOut called for ${trackingId}`);
                
                const beforeData = JSON.parse(JSON.stringify(response));
                const result = await originalTransformResponseOut.call(this, response);
                const afterData = JSON.parse(JSON.stringify(result));
                
                if (trackingId) {
                  requestTracker.addTransformation(trackingId, {
                    name: `${name} (ResponseOut)`,
                    type: 'transformer',
                    before: beforeData,
                    after: afterData
                  });
                }
                
                return result;
              };
            }
          }
          return transformer;
        };
        
        console.log('[DEBUG] Successfully patched transformer and provider services for tracking');
      } else {
        console.log('[DEBUG] Transformer or provider service not available yet');
      }
    } catch (e) {
      console.log('[DEBUG] Failed to hook into transformation services:', e);
    }
  }, 1000); // Wait 1 second for services to initialize

  
  // Capture response data using preSerialization hook
  server.app.addHook('preSerialization', async (request, reply, payload) => {
    const trackingId = (request as any).trackingId;
    if (trackingId && payload) {
      console.log(`[DEBUG] preSerialization captured payload for ${trackingId}:`, typeof payload, payload.constructor.name);
      (request as any).preSerializationPayload = payload;
    }
    return payload;
  });
  
  // Hook after routing to detect model changes
  server.app.addHook('onSend', async (request, reply, payload) => {
    const trackingId = (request as any).trackingId;
    if (trackingId) {
      console.log(`[DEBUG] onSend captured payload for ${trackingId}:`, typeof payload, payload ? payload.toString().substring(0, 100) : 'null');
      
      // Check if model was changed by router (final check)
      const originalModelBeforeRouting = (request as any).originalModelBeforeRouting;
      const currentModel = request.body && (request.body as any).model;
      
      if (originalModelBeforeRouting && currentModel && currentModel !== originalModelBeforeRouting) {
        console.log(`[DEBUG] Model routing detected in onSend for ${trackingId}: ${originalModelBeforeRouting} → ${currentModel}`);
        
        // Update the tracked request with correct original and routed models
        const trackedReq = requestTracker.getRequest(trackingId);
        if (trackedReq) {
          trackedReq.originalModel = originalModelBeforeRouting;
          trackedReq.routedModel = currentModel;
          
          // Update SQLite with routing info
          try {
            console.log(`[DEBUG] Updating SQLite with routing info: ${originalModelBeforeRouting} → ${currentModel}`);
            // Note: We'll need to add a method to update just the routing info
          } catch (error) {
            console.error('Failed to update routing info in SQLite:', error);
          }
        }
        
        // Add transformation record
        requestTracker.addTransformation(trackingId, {
          name: 'Router',
          type: 'router',
          before: { model: originalModelBeforeRouting },
          after: { model: currentModel }
        });
      }
      
      if (!((request as any).accumulatedPayload)) {
        (request as any).accumulatedPayload = '';
      }
      
      // Accumulate payload chunks
      if (payload) {
        if (typeof payload === 'string') {
          (request as any).accumulatedPayload += payload;
        } else if (Buffer.isBuffer(payload)) {
          (request as any).accumulatedPayload += payload.toString();
        } else if (payload.pipe) {
          // Handle streams
          console.log(`[DEBUG] Stream payload detected for ${trackingId}`);
          (request as any).isStreamResponse = true;
        } else {
          // For objects, JSON stringify
          try {
            (request as any).accumulatedPayload += JSON.stringify(payload);
          } catch (e) {
            (request as any).accumulatedPayload += String(payload);
          }
        }
      }
    }
    return payload;
  });
  
  // Complete tracking when response is fully sent
  server.app.addHook('onResponse', async (request, reply) => {
    const trackingId = (request as any).trackingId;
    if (trackingId) {
      const startTime = (request as any).trackingStartTime;
      const responseTime = Date.now() - startTime;
      
      // Collect response body from multiple sources
      let responseBody = null;
      let captureSource = 'none';
      
      // Priority 1: Response chunks (streaming capture)
      if ((request as any).responseChunks && (request as any).responseChunks.length > 0) {
        const chunks = (request as any).responseChunks as Buffer[];
        responseBody = Buffer.concat(chunks).toString('utf8');
        captureSource = 'response-chunks';
        console.log(`[DEBUG] Using response chunks for ${trackingId}, length: ${chunks.length}`);
      }
      // Priority 2: PreSerialization payload
      else if ((request as any).preSerializationPayload) {
        responseBody = (request as any).preSerializationPayload;
        captureSource = 'pre-serialization';
        console.log(`[DEBUG] Using preSerialization payload for ${trackingId}`);
      }
      // Priority 3: Accumulated payload from onSend
      else if ((request as any).accumulatedPayload) {
        responseBody = (request as any).accumulatedPayload;
        captureSource = 'on-send';
        console.log(`[DEBUG] Using onSend accumulated payload for ${trackingId}`);
      }
      
      console.log(`[DEBUG] Final response body source for ${trackingId}: ${captureSource}, body length: ${responseBody ? JSON.stringify(responseBody).length : 0}`);
      
      // Extract routed model from response body
      let routedModelFromResponse = null;
      const originalModelBeforeRouting = (request as any).originalModelBeforeRouting;
      
      if (responseBody && typeof responseBody === 'string') {
        // Look for model in streaming response - search for message_start event
        const messageStartMatch = responseBody.match(/"type":"message_start","message":\{[^}]*"model":"([^"]+)"/);
        if (messageStartMatch) {
          routedModelFromResponse = messageStartMatch[1];
          console.log(`[DEBUG] Extracted routed model from response for ${trackingId}: ${routedModelFromResponse}`);
        }
      } else if (responseBody && typeof responseBody === 'object' && responseBody.model) {
        routedModelFromResponse = responseBody.model;
        console.log(`[DEBUG] Extracted routed model from object response for ${trackingId}: ${routedModelFromResponse}`);
      }
      
      // Update tracking with routing info if we found it
      if (originalModelBeforeRouting && routedModelFromResponse && originalModelBeforeRouting !== routedModelFromResponse) {
        console.log(`[DEBUG] Model routing confirmed for ${trackingId}: ${originalModelBeforeRouting} → ${routedModelFromResponse}`);
        
        const trackedReq = requestTracker.getRequest(trackingId);
        if (trackedReq) {
          trackedReq.originalModel = originalModelBeforeRouting;
          trackedReq.routedModel = routedModelFromResponse;
          
          // Add routing transformation record
          requestTracker.addTransformation(trackingId, {
            name: 'Router',
            type: 'router',
            before: { model: originalModelBeforeRouting },
            after: { model: routedModelFromResponse }
          });
        }
      }
      
      // Update in-memory tracker
      requestTracker.completeTracking(
        trackingId,
        reply,
        responseBody,
        startTime
      );
      
      // Also update SQLite storage
      try {
        console.log(`[DEBUG] Updating response for request ${trackingId} with ${captureSource} data`);
        storage.updateRequestResponse(trackingId, {
          statusCode: reply.statusCode,
          headers: reply.getHeaders(),
          body: responseBody,
          responseTime,
          completedAt: new Date().toISOString()
        });
        
        // Update SQLite with routing info if available
        const trackedReq = requestTracker.getRequest(trackingId);
        if (trackedReq && trackedReq.originalModel && trackedReq.routedModel) {
          console.log(`[DEBUG] Updating SQLite routing: ${trackedReq.originalModel} → ${trackedReq.routedModel}`);
          storage.updateRequestRouting(trackingId, {
            originalModel: trackedReq.originalModel,
            routedModel: trackedReq.routedModel
          });
        }
        
        console.log(`[DEBUG] Successfully updated response for request ${trackingId}`);
      } catch (error) {
        console.error('Failed to update request response in storage:', error);
      }
    }
  });

  // Add token counting endpoint
  server.app.post("/v1/messages/count_tokens", async (req, reply) => {
    try {
      const { messages = [], system, tools = [] } = req.body as any;
      
      // Calculate token count using the same logic as the router
      const inputTokens = calculateTokenCount(messages, system, tools);
      
      return { input_tokens: inputTokens };
    } catch (error) {
      console.error("Error counting tokens:", error);
      reply.status(400).send({ 
        error: "Invalid request format for token counting",
        details: (error as Error).message 
      });
    }
  });

  // Add endpoint to read config.json with access control
  server.app.get("/api/config", async (req, reply) => {
    return await readConfigFile();
  });

  server.app.get("/api/transformers", async () => {
    const transformers =
      server.app._server!.transformerService.getAllTransformers();
    const transformerList = Array.from(transformers.entries()).map(
      ([name, transformer]: any) => ({
        name,
        endpoint: transformer.endPoint || null,
      })
    );
    return { transformers: transformerList };
  });

  // Add endpoint to save config.json with access control
  server.app.post("/api/config", async (req, reply) => {
    const newConfig = req.body;

    // Backup existing config file if it exists
    const backupPath = await backupConfigFile();
    if (backupPath) {
      console.log(`Backed up existing configuration file to ${backupPath}`);
    }

    await writeConfigFile(newConfig);
    return { success: true, message: "Config saved successfully" };
  });

  // Add endpoint to restart the service with access control
  server.app.post("/api/restart", async (req, reply) => {
    reply.send({ success: true, message: "Service restart initiated" });

    // Restart the service after a short delay to allow response to be sent
    setTimeout(() => {
      const { spawn } = require("child_process");
      spawn(process.execPath, [process.argv[1], "restart"], {
        detached: true,
        stdio: "ignore",
      });
    }, 1000);
  });

  // Register static file serving with caching
  server.app.register(fastifyStatic, {
    root: join(__dirname, "..", "dist"),
    prefix: "/ui/",
    maxAge: "1h",
  });

  // Redirect /ui to /ui/ for proper static file serving
  server.app.get("/ui", async (_, reply) => {
    return reply.redirect("/ui/");
  });

  // Sync conversations from file system to database
  const syncConversations = async () => {
    try {
      console.log('[DEBUG] Syncing conversations from file system to database...');
      const conversations = await conversationService.getConversations();
      
      for (const [projectPath, projectConversations] of Object.entries(conversations)) {
        for (const conversation of projectConversations) {
          const id = `${projectPath}_${conversation.sessionId}`;
          storage.saveConversation({
            id,
            sessionId: conversation.sessionId,
            projectPath: conversation.projectPath,
            projectName: conversation.projectName,
            messageCount: conversation.messageCount,
            startTime: conversation.startTime,
            endTime: conversation.endTime,
            fileModTime: conversation.fileModTime,
            messages: conversation.messages
          });
        }
      }
      console.log('[DEBUG] Conversation sync completed');
    } catch (error) {
      console.error('Failed to sync conversations:', error);
    }
  };

  // Initial sync and periodic sync every 5 minutes
  setTimeout(() => {
    syncConversations();
    setInterval(syncConversations, 5 * 60 * 1000); // 5 minutes
  }, 2000);

  // Conversation endpoints - with caching support
  server.app.get("/api/conversations", async (req, reply) => {
    try {
      // Try database first (faster), fallback to file system
      const useCache = req.query && (req.query as any).cache !== 'false';
      let conversations: Record<string, any[]> = {};
      
      if (useCache) {
        // Get from database and group by project
        const dbConversations = storage.getConversations(1000, 0);
        for (const conv of dbConversations) {
          if (!conversations[conv.projectPath]) {
            conversations[conv.projectPath] = [];
          }
          conversations[conv.projectPath].push(conv);
        }
      } else {
        // Get from file system directly
        conversations = await conversationService.getConversations();
      }
      
      return { conversations };
    } catch (error) {
      console.error('Failed to fetch conversations:', error);
      reply.status(500).send({ error: 'Failed to fetch conversations' });
    }
  });

  server.app.get("/api/conversations/:projectPath/:sessionId", async (req, reply) => {
    const { projectPath, sessionId } = req.params as { projectPath: string; sessionId: string };
    try {
      // Decode the project path in case it's URL encoded
      const decodedProjectPath = decodeURIComponent(projectPath);
      const useCache = req.query && (req.query as any).cache !== 'false';
      
      let conversation = null;
      if (useCache) {
        // Try database first
        conversation = storage.getConversation(sessionId, decodedProjectPath);
      }
      
      if (!conversation) {
        // Fallback to file system
        conversation = await conversationService.getConversation(decodedProjectPath, sessionId);
      }
      
      if (!conversation) {
        reply.status(404).send({ error: "Conversation not found" });
        return;
      }
      return conversation;
    } catch (error) {
      console.error('Failed to fetch conversation:', error);
      reply.status(500).send({ error: 'Failed to fetch conversation' });
    }
  });

  server.app.get("/api/conversations/:projectPath", async (req, reply) => {
    const { projectPath } = req.params as { projectPath: string };
    try {
      // Decode the project path in case it's URL encoded
      const decodedProjectPath = decodeURIComponent(projectPath);
      const useCache = req.query && (req.query as any).cache !== 'false';
      
      let conversations = [];
      if (useCache) {
        // Try database first
        conversations = storage.getConversationsByProject(decodedProjectPath);
      }
      
      if (conversations.length === 0) {
        // Fallback to file system
        conversations = await conversationService.getConversationsByProject(decodedProjectPath);
      }
      
      return { conversations };
    } catch (error) {
      console.error('Failed to fetch conversations for project:', error);
      reply.status(500).send({ error: 'Failed to fetch conversations for project' });
    }
  });

  // Request tracking endpoints - now using SQLite
  server.app.get("/api/requests", async (req, reply) => {
    const { limit = 50, offset = 0 } = (req.query as any) || {};
    try {
      const requests = storage.getRequests(
        parseInt(limit as string),
        parseInt(offset as string)
      );
      return { requests };
    } catch (error) {
      reply.status(500).send({ error: 'Failed to fetch requests' });
    }
  });

  server.app.get("/api/requests/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const requests = storage.getRequests(100, 0); // Get more records to find the specific one
      const request = requests.find(r => r.id === id);
      if (!request) {
        reply.status(404).send({ error: "Request not found" });
        return;
      }
      return request;
    } catch (error) {
      reply.status(500).send({ error: 'Failed to fetch request' });
    }
  });

  server.app.delete("/api/requests", async (req, reply) => {
    try {
      storage.clearRequests();
      requestTracker.clearRequests(); // Also clear in-memory
      return { success: true, message: "Request history cleared" };
    } catch (error) {
      reply.status(500).send({ error: 'Failed to clear requests' });
    }
  });

  server.app.get("/api/requests/stats", async (req, reply) => {
    try {
      const stats = storage.getStats();
      return stats;
    } catch (error) {
      reply.status(500).send({ error: 'Failed to fetch stats' });
    }
  });
  
  // 版本检查端点
  server.app.get("/api/update/check", async (req, reply) => {
    try {
      // 获取当前版本
      const currentVersion = require("../package.json").version;
      const { hasUpdate, latestVersion, changelog } = await checkForUpdates(currentVersion);
      
      return { 
        hasUpdate, 
        latestVersion: hasUpdate ? latestVersion : undefined,
        changelog: hasUpdate ? changelog : undefined
      };
    } catch (error) {
      console.error("Failed to check for updates:", error);
      reply.status(500).send({ error: "Failed to check for updates" });
    }
  });
  
  // 执行更新端点
  server.app.post("/api/update/perform", async (req, reply) => {
    try {
      // 只允许完全访问权限的用户执行更新
      const accessLevel = (req as any).accessLevel || "restricted";
      if (accessLevel !== "full") {
        reply.status(403).send("Full access required to perform updates");
        return;
      }
      
      // 执行更新逻辑
      const result = await performUpdate();
      
      return result;
    } catch (error) {
      console.error("Failed to perform update:", error);
      reply.status(500).send({ error: "Failed to perform update" });
    }
  });

  return server;
};
