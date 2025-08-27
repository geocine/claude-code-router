import { useState, useEffect } from 'react';
import { MessageCircle, Folder, Search, Calendar, RefreshCw, AlertCircle, ArrowLeft } from 'lucide-react';
import { ConversationThread } from './ConversationThread';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { api } from '@/lib/api';

interface Conversation {
  sessionId: string;
  projectPath: string;
  projectName: string;
  messages: any[];
  startTime: Date;
  endTime: Date;
  messageCount: number;
}

export function Conversations() {
  const [conversations, setConversations] = useState<Record<string, Conversation[]>>({});
  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProject, setSelectedProject] = useState<string>('all');

  const loadConversations = async (useCache = true) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getConversations();
      // Convert string dates back to Date objects
      const processedConversations: Record<string, Conversation[]> = {};
      for (const [projectPath, convList] of Object.entries(data.conversations)) {
        processedConversations[projectPath] = convList.map(conv => ({
          ...conv,
          startTime: new Date(conv.startTime),
          endTime: new Date(conv.endTime),
        }));
      }
      setConversations(processedConversations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conversations');
      console.error('Failed to load conversations:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConversations();
  }, []);

  // Filter conversations based on search query and project
  const filteredConversations = () => {
    let filtered = conversations;
    
    if (selectedProject !== 'all') {
      filtered = { [selectedProject]: conversations[selectedProject] || [] };
    }
    
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      const result: Record<string, Conversation[]> = {};
      
      for (const [projectPath, convList] of Object.entries(filtered)) {
        const matchingConvs = convList.filter(conv => 
          conv.sessionId.toLowerCase().includes(query) ||
          conv.projectName.toLowerCase().includes(query) ||
          projectPath.toLowerCase().includes(query)
        );
        if (matchingConvs.length > 0) {
          result[projectPath] = matchingConvs;
        }
      }
      
      return result;
    }
    
    return filtered;
  };

  const totalConversations = Object.values(conversations).reduce((sum, convs) => sum + convs.length, 0);
  const totalProjects = Object.keys(conversations).length;

  if (selectedConversation) {
    return (
      <Card className="flex h-full flex-col rounded-lg border shadow-sm">
        <CardHeader className="border-b p-4">
          <div className="flex items-center space-x-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedConversation(null)}
              className="h-8 w-8 p-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="flex-1">
              <CardTitle className="text-lg">
                {selectedConversation.projectName}
              </CardTitle>
              <p className="text-sm text-gray-600">
                Session: {selectedConversation.sessionId.substring(0, 8)}... • 
                Started: {selectedConversation.startTime.toLocaleString()}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex-1 overflow-y-auto p-4">
          <ConversationThread conversation={selectedConversation} />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="flex h-full flex-col rounded-lg border shadow-sm">
      <CardHeader className="border-b p-4">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-lg">Conversations</CardTitle>
            <p className="text-sm text-gray-600 mt-1">
              {totalConversations} conversations • {totalProjects} projects
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => loadConversations(false)}
            disabled={loading}
            className="h-8 w-8 p-0"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Search and filters */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search conversations..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
            />
          </div>
          <select
            value={selectedProject}
            onChange={(e) => setSelectedProject(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
          >
            <option value="all">All Projects</option>
            {Object.keys(conversations).map(projectPath => (
              <option key={projectPath} value={projectPath}>
                {projectPath}
              </option>
            ))}
          </select>
        </div>

        {/* Error state */}
        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
            <div className="flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 flex-shrink-0" />
              <div>
                <h3 className="text-sm font-medium text-red-800">Error loading conversations</h3>
                <p className="text-xs text-red-700 mt-1">{error}</p>
              </div>
            </div>
          </div>
        )}

        {/* Loading state */}
        {loading && (
          <div className="text-center py-8">
            <RefreshCw className="w-6 h-6 text-gray-400 animate-spin mx-auto mb-3" />
            <p className="text-sm text-gray-600">Loading conversations...</p>
          </div>
        )}

        {/* Conversations list */}
        {!loading && !error && (
          <div className="space-y-3">
            {Object.entries(filteredConversations()).length === 0 ? (
              <div className="text-center py-8">
                <MessageCircle className="w-8 h-8 text-gray-400 mx-auto mb-3" />
                <h3 className="text-sm font-medium text-gray-900 mb-1">No conversations found</h3>
                <p className="text-xs text-gray-600">
                  {searchQuery ? 'Try adjusting your search query.' : 'No Claude Code conversations were found in your projects.'}
                </p>
              </div>
            ) : (
              Object.entries(filteredConversations()).map(([projectPath, convList]) => (
                <div key={projectPath} className="border border-gray-200 rounded-lg p-3">
                  <div className="flex items-center space-x-2 mb-3">
                    <Folder className="w-4 h-4 text-blue-600" />
                    <h3 className="text-sm font-semibold text-gray-900">{projectPath}</h3>
                    <span className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded-full">
                      {convList.length}
                    </span>
                  </div>
                  
                  <div className="space-y-2">
                    {convList.map((conv) => (
                      <div
                        key={conv.sessionId}
                        onClick={() => setSelectedConversation(conv)}
                        className="p-3 border border-gray-200 rounded-lg hover:bg-gray-50 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center space-x-2 mb-1">
                              <MessageCircle className="w-3 h-3 text-gray-400" />
                              <span className="font-medium text-gray-900 text-xs truncate">
                                {conv.sessionId.substring(0, 12)}...
                              </span>
                              <span className="text-xs bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded">
                                {conv.messageCount}
                              </span>
                            </div>
                            <div className="flex items-center space-x-3 text-xs text-gray-500">
                              <div className="flex items-center space-x-1">
                                <Calendar className="w-3 h-3" />
                                <span>{conv.startTime.toLocaleDateString()}</span>
                              </div>
                              <span>{conv.startTime.toLocaleTimeString()}</span>
                            </div>
                          </div>
                          <div className="text-xs text-gray-400">
                            →
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}