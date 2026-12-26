import { loadAIConfig, type AIConfig } from '../config/AIConfig';
import { getDefaultProviderRateLimitManager } from '../rate-limits';
import { GroqAgentProvider } from '../../workforce/providers/GroqAgentProvider';
import type { AgentProvider } from '../../workforce/providers/AgentProvider';
import { MockAgentProvider } from '../../workforce/providers/MockAgentProvider';
import type { AIProvider } from './AIProvider';
import { GroqAIProvider } from './GroqAIProvider';
import { GroqClient } from './GroqClient';
import { MockAIProvider } from './MockAIProvider';

/**
 * Factory creating the active AIProvider and AgentProvider from server config.
 * Defaults safely to Mock providers unless AI_PROVIDER=groq with valid GROQ_API_KEY.
 */
export function createAIProvider(config: AIConfig = loadAIConfig()): AIProvider {
  if (config.provider === 'groq') {
    return new GroqAIProvider({
      config,
      client: new GroqClient({
        config,
        rateLimitManager: getDefaultProviderRateLimitManager(),
      }),
    });
  }
  return new MockAIProvider();
}

export function createAgentProvider(config: AIConfig = loadAIConfig()): AgentProvider {
  if (config.provider === 'groq') {
    return new GroqAgentProvider({
      config,
      client: new GroqClient({
        config,
        rateLimitManager: getDefaultProviderRateLimitManager(),
      }),
    });
  }
  return new MockAgentProvider();
}
