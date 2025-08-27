import { promises as fs } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

export interface ConversationMessage {
  parentUuid?: string | null;
  isSidechain: boolean;
  userType: string;
  cwd: string;
  sessionId: string;
  version: string;
  type: string;
  message: any;
  uuid: string;
  timestamp: string;
  parsedTime: Date;
}

export interface Conversation {
  sessionId: string;
  projectPath: string;
  projectName: string;
  messages: ConversationMessage[];
  startTime: Date;
  endTime: Date;
  messageCount: number;
  fileModTime: Date;
}

export interface ConversationService {
  getConversations(): Promise<Record<string, Conversation[]>>;
  getConversation(projectPath: string, sessionId: string): Promise<Conversation | null>;
  getConversationsByProject(projectPath: string): Promise<Conversation[]>;
}

export class ClaudeConversationService implements ConversationService {
  private claudeProjectsPath: string;

  constructor() {
    this.claudeProjectsPath = join(homedir(), '.claude', 'projects');
  }

  async getConversations(): Promise<Record<string, Conversation[]>> {
    const conversations: Record<string, Conversation[]> = {};
    const parseErrors: string[] = [];

    try {
      await this.walkDirectory(this.claudeProjectsPath, async (filePath, stats) => {
        if (!filePath.endsWith('.jsonl')) {
          return;
        }

        // Get the project path relative to claudeProjectsPath
        const projectDir = filePath.substring(0, filePath.lastIndexOf('\\') || filePath.lastIndexOf('/'));
        const projectRelPath = projectDir.substring(this.claudeProjectsPath.length + 1);

        // Skip files directly in the projects directory
        if (!projectRelPath || projectRelPath === '.') {
          return;
        }

        try {
          const conv = await this.parseConversationFile(filePath, projectRelPath);
          if (conv) {
            if (!conversations[projectRelPath]) {
              conversations[projectRelPath] = [];
            }
            conversations[projectRelPath].push(conv);
          }
        } catch (error) {
          parseErrors.push(`Failed to parse ${filePath}: ${error}`);
        }
      });
    } catch (error) {
      console.error('Failed to walk claude projects directory:', error);
      return {};
    }

    // Sort conversations within each project by file modification time (newest first)
    for (const project in conversations) {
      conversations[project].sort((a, b) => b.fileModTime.getTime() - a.fileModTime.getTime());
    }

    return conversations;
  }

  async getConversation(projectPath: string, sessionId: string): Promise<Conversation | null> {
    const filePath = join(this.claudeProjectsPath, projectPath, sessionId + '.jsonl');
    
    try {
      const conv = await this.parseConversationFile(filePath, projectPath);
      return conv;
    } catch (error) {
      console.error(`Failed to get conversation ${sessionId} for project ${projectPath}:`, error);
      return null;
    }
  }

  async getConversationsByProject(projectPath: string): Promise<Conversation[]> {
    const conversations: Conversation[] = [];
    const projectDir = join(this.claudeProjectsPath, projectPath);

    try {
      const files = await fs.readdir(projectDir);
      
      for (const file of files) {
        if (!file.endsWith('.jsonl')) {
          continue;
        }

        const filePath = join(projectDir, file);
        try {
          const conv = await this.parseConversationFile(filePath, projectPath);
          if (conv && conv.messages.length > 0) {
            conversations.push(conv);
          }
        } catch (error) {
          console.error(`Failed to parse conversation file ${filePath}:`, error);
        }
      }
    } catch (error) {
      console.error(`Failed to read project directory ${projectDir}:`, error);
      return [];
    }

    // Sort by file modification time (newest first)
    conversations.sort((a, b) => b.fileModTime.getTime() - a.fileModTime.getTime());

    return conversations;
  }

  private async parseConversationFile(filePath: string, projectPath: string): Promise<Conversation | null> {
    try {
      // Get file info for modification time
      const stats = await fs.stat(filePath);
      const fileContent = await fs.readFile(filePath, 'utf-8');
      
      const messages: ConversationMessage[] = [];
      const lines = fileContent.split('\n').filter(line => line.trim());

      for (const line of lines) {
        if (!line.trim()) continue;

        try {
          const msg = JSON.parse(line);
          
          // Parse timestamp
          let parsedTime = new Date();
          if (msg.timestamp) {
            try {
              parsedTime = new Date(msg.timestamp);
            } catch (error) {
              // Use current time if timestamp parsing fails
              parsedTime = new Date();
            }
          }

          messages.push({
            parentUuid: msg.parentUuid || null,
            isSidechain: msg.isSidechain || false,
            userType: msg.userType || 'unknown',
            cwd: msg.cwd || '',
            sessionId: msg.sessionId || '',
            version: msg.version || '',
            type: msg.type || 'unknown',
            message: msg.message,
            uuid: msg.uuid || '',
            timestamp: msg.timestamp || '',
            parsedTime
          });
        } catch (error) {
          // Skip malformed lines
          continue;
        }
      }

      // Extract session ID from filename
      const sessionId = filePath.substring(filePath.lastIndexOf('/') + 1, filePath.lastIndexOf('.')) ||
                       filePath.substring(filePath.lastIndexOf('\\') + 1, filePath.lastIndexOf('.'));

      const projectName = projectPath;

      // Sort messages by timestamp
      messages.sort((a, b) => a.parsedTime.getTime() - b.parsedTime.getTime());

      // Find first and last valid timestamps
      let startTime = stats.mtime;
      let endTime = stats.mtime;
      
      if (messages.length > 0) {
        const validMessages = messages.filter(m => !isNaN(m.parsedTime.getTime()));
        if (validMessages.length > 0) {
          startTime = validMessages[0].parsedTime;
          endTime = validMessages[validMessages.length - 1].parsedTime;
        }
      }

      return {
        sessionId,
        projectPath,
        projectName,
        messages,
        startTime,
        endTime,
        messageCount: messages.length,
        fileModTime: stats.mtime
      };
    } catch (error) {
      throw new Error(`Failed to parse conversation file: ${error}`);
    }
  }

  private async walkDirectory(dir: string, callback: (filePath: string, stats: any) => Promise<void>): Promise<void> {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        
        if (entry.isDirectory()) {
          await this.walkDirectory(fullPath, callback);
        } else {
          const stats = await fs.stat(fullPath);
          await callback(fullPath, stats);
        }
      }
    } catch (error) {
      // Directory may not exist or be accessible
      console.error(`Failed to walk directory ${dir}:`, error);
    }
  }
}