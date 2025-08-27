import Database from 'better-sqlite3';
import { join } from 'path';
import { homedir } from 'os';
import { existsSync, mkdirSync } from 'fs';

interface StoredRequest {
  id: string;
  timestamp: string;
  method: string;
  endpoint: string;
  headers: string; // JSON string
  body: string; // JSON string
  originalModel?: string;
  routedModel?: string;
  response?: string; // JSON string
  responseTime?: number;
  statusCode?: number;
  completedAt?: string;
}

interface StoredConversation {
  id: string;
  sessionId: string;
  projectPath: string;
  projectName: string;
  messageCount: number;
  startTime: string;
  endTime: string;
  fileModTime: string;
  messages: string; // JSON string
}

export class GenericStorage {
  private db: Database.Database;
  private dbPath: string;

  constructor() {
    // Create .claude-code-router directory if it doesn't exist
    const configDir = join(homedir(), '.claude-code-router');
    if (!existsSync(configDir)) {
      mkdirSync(configDir, { recursive: true });
    }
    
    this.dbPath = join(configDir, 'data.db');
    this.db = new Database(this.dbPath);
    this.initializeDatabase();
  }

  private initializeDatabase() {
    const schema = `
      CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        method TEXT NOT NULL,
        endpoint TEXT NOT NULL,
        headers TEXT NOT NULL,
        body TEXT NOT NULL,
        originalModel TEXT,
        routedModel TEXT,
        response TEXT,
        responseTime INTEGER,
        statusCode INTEGER,
        completedAt DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        sessionId TEXT NOT NULL,
        projectPath TEXT NOT NULL,
        projectName TEXT NOT NULL,
        messageCount INTEGER DEFAULT 0,
        startTime DATETIME,
        endTime DATETIME,
        fileModTime DATETIME,
        messages TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_requests_timestamp ON requests(timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_requests_endpoint ON requests(endpoint);
      CREATE INDEX IF NOT EXISTS idx_requests_model ON requests(originalModel);
      CREATE INDEX IF NOT EXISTS idx_conversations_project ON conversations(projectPath);
      CREATE INDEX IF NOT EXISTS idx_conversations_session ON conversations(sessionId);
      CREATE INDEX IF NOT EXISTS idx_conversations_time ON conversations(startTime DESC);
    `;

    this.db.exec(schema);
  }

  saveRequest(request: {
    id: string;
    timestamp: string;
    method: string;
    endpoint: string;
    headers: Record<string, any>;
    body: any;
    originalModel?: string;
    routedModel?: string;
  }): void {
    const stmt = this.db.prepare(`
      INSERT INTO requests (id, timestamp, method, endpoint, headers, body, originalModel, routedModel)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      request.id,
      request.timestamp,
      request.method,
      request.endpoint,
      JSON.stringify(request.headers),
      JSON.stringify(request.body),
      request.originalModel,
      request.routedModel
    );
  }

  updateRequestResponse(requestId: string, response: {
    statusCode: number;
    headers: Record<string, any>;
    body: any;
    responseTime: number;
    completedAt: string;
  }): void {
    const stmt = this.db.prepare(`
      UPDATE requests 
      SET response = ?, responseTime = ?, statusCode = ?, completedAt = ?
      WHERE id = ?
    `);

    stmt.run(
      JSON.stringify({
        statusCode: response.statusCode,
        headers: response.headers,
        body: response.body
      }),
      response.responseTime,
      response.statusCode,
      response.completedAt,
      requestId
    );
  }

  updateRequestRouting(requestId: string, routing: {
    originalModel: string;
    routedModel: string;
  }): void {
    const stmt = this.db.prepare(`
      UPDATE requests 
      SET originalModel = ?, routedModel = ?
      WHERE id = ?
    `);

    stmt.run(
      routing.originalModel,
      routing.routedModel,
      requestId
    );
  }

  getRequests(limit: number = 50, offset: number = 0): any[] {
    const stmt = this.db.prepare(`
      SELECT * FROM requests 
      ORDER BY timestamp DESC 
      LIMIT ? OFFSET ?
    `);
    
    const rows = stmt.all(limit, offset) as StoredRequest[];
    
    const requests = rows.map(row => {
      try {
        return {
          id: row.id,
          timestamp: row.timestamp,
          method: row.method,
          endpoint: row.endpoint,
          headers: JSON.parse(row.headers),
          body: JSON.parse(row.body),
          originalModel: row.originalModel,
          routedModel: row.routedModel,
          response: row.response ? {
            ...JSON.parse(row.response),
            responseTime: row.responseTime,
            completedAt: row.completedAt
          } : undefined
        };
      } catch (e) {
        console.error('Error parsing stored request:', e);
        return null;
      }
    }).filter(Boolean);
    
    return requests;
  }

  clearRequests(): void {
    const stmt = this.db.prepare('DELETE FROM requests');
    stmt.run();
  }

  getStats(): any {
    const now = Date.now();
    const oneMinuteAgo = new Date(now - 60000).toISOString();
    const fiveMinutesAgo = new Date(now - 300000).toISOString();

    const stmt = this.db.prepare(`
      SELECT 
        COUNT(*) as totalRequests,
        COUNT(CASE WHEN timestamp > ? THEN 1 END) as requestsLastMinute,
        COUNT(CASE WHEN timestamp > ? THEN 1 END) as requestsLast5Minutes,
        COUNT(CASE WHEN response IS NOT NULL THEN 1 END) as completedRequests,
        COUNT(CASE WHEN statusCode < 400 THEN 1 END) as successfulRequests,
        AVG(CASE WHEN responseTime > 0 THEN responseTime END) as avgResponseTime
      FROM requests
    `);
    
    const stats = stmt.get(oneMinuteAgo, fiveMinutesAgo) as any;
    const successRate = stats.completedRequests > 0 
      ? (stats.successfulRequests / stats.completedRequests) * 100 
      : 0;

    return {
      totalRequests: stats.totalRequests,
      requestsLastMinute: stats.requestsLastMinute,
      requestsLast5Minutes: stats.requestsLast5Minutes,
      completedRequests: stats.completedRequests,
      successRate: Math.round(successRate * 10) / 10,
      avgResponseTime: Math.round(stats.avgResponseTime || 0),
      transformationCount: 0 // TODO: Track transformations separately
    };
  }

  // Conversation methods
  saveConversation(conversation: {
    id: string;
    sessionId: string;
    projectPath: string;
    projectName: string;
    messageCount: number;
    startTime: Date;
    endTime: Date;
    fileModTime: Date;
    messages: any[];
  }): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO conversations 
      (id, sessionId, projectPath, projectName, messageCount, startTime, endTime, fileModTime, messages, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `);

    stmt.run(
      conversation.id,
      conversation.sessionId,
      conversation.projectPath,
      conversation.projectName,
      conversation.messageCount,
      conversation.startTime.toISOString(),
      conversation.endTime.toISOString(),
      conversation.fileModTime.toISOString(),
      JSON.stringify(conversation.messages)
    );
  }

  getConversations(limit: number = 50, offset: number = 0): any[] {
    const stmt = this.db.prepare(`
      SELECT * FROM conversations 
      ORDER BY startTime DESC 
      LIMIT ? OFFSET ?
    `);
    
    const rows = stmt.all(limit, offset) as StoredConversation[];
    
    const conversations = rows.map(row => {
      try {
        return {
          id: row.id,
          sessionId: row.sessionId,
          projectPath: row.projectPath,
          projectName: row.projectName,
          messageCount: row.messageCount,
          startTime: new Date(row.startTime),
          endTime: new Date(row.endTime),
          fileModTime: new Date(row.fileModTime),
          messages: JSON.parse(row.messages)
        };
      } catch (e) {
        console.error('Error parsing stored conversation:', e);
        return null;
      }
    }).filter(Boolean);
    
    return conversations;
  }

  getConversationsByProject(projectPath: string): any[] {
    const stmt = this.db.prepare(`
      SELECT * FROM conversations 
      WHERE projectPath = ?
      ORDER BY startTime DESC
    `);
    
    const rows = stmt.all(projectPath) as StoredConversation[];
    
    const conversations = rows.map(row => {
      try {
        return {
          id: row.id,
          sessionId: row.sessionId,
          projectPath: row.projectPath,
          projectName: row.projectName,
          messageCount: row.messageCount,
          startTime: new Date(row.startTime),
          endTime: new Date(row.endTime),
          fileModTime: new Date(row.fileModTime),
          messages: JSON.parse(row.messages)
        };
      } catch (e) {
        console.error('Error parsing stored conversation:', e);
        return null;
      }
    }).filter(Boolean);
    
    return conversations;
  }

  getConversation(sessionId: string, projectPath: string): any | null {
    const stmt = this.db.prepare(`
      SELECT * FROM conversations 
      WHERE sessionId = ? AND projectPath = ?
      LIMIT 1
    `);
    
    const row = stmt.get(sessionId, projectPath) as StoredConversation;
    
    if (!row) {
      return null;
    }

    try {
      return {
        id: row.id,
        sessionId: row.sessionId,
        projectPath: row.projectPath,
        projectName: row.projectName,
        messageCount: row.messageCount,
        startTime: new Date(row.startTime),
        endTime: new Date(row.endTime),
        fileModTime: new Date(row.fileModTime),
        messages: JSON.parse(row.messages)
      };
    } catch (e) {
      console.error('Error parsing stored conversation:', e);
      return null;
    }
  }

  clearConversations(): void {
    const stmt = this.db.prepare('DELETE FROM conversations');
    stmt.run();
  }

  close() {
    this.db.close();
  }
}

// Keep backward compatibility
export class RequestStorage extends GenericStorage {}