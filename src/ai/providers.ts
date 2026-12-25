export interface AiProvider {
  id: string
  name: string
  baseUrl: string
  models: string[]
  needsKey: boolean
  format: 'openai' | 'anthropic' | 'gemini' | 'ollama'
}

export const AI_PROVIDERS: AiProvider[] = [
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', models: ['gpt-5', 'gpt-4.1', 'gpt-4o'], needsKey: true, format: 'openai' },
  { id: 'anthropic', name: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', models: ['claude-sonnet-4-5', 'claude-haiku-4-5'], needsKey: true, format: 'anthropic' },
  { id: 'gemini', name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', models: ['gemini-2.5-pro', 'gemini-2.5-flash'], needsKey: true, format: 'gemini' },
  { id: 'xai', name: 'xAI', baseUrl: 'https://api.x.ai/v1', models: ['grok-4', 'grok-3'], needsKey: true, format: 'openai' },
  { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', models: ['openai/gpt-4.1', 'anthropic/claude-sonnet-4-5'], needsKey: true, format: 'openai' },
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', models: ['deepseek-chat', 'deepseek-reasoner'], needsKey: true, format: 'openai' },
  { id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', models: ['llama-3.3-70b-versatile'], needsKey: true, format: 'openai' },
  { id: 'mistral', name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', models: ['mistral-large-latest'], needsKey: true, format: 'openai' },
  { id: 'ollama', name: 'Ollama', baseUrl: 'http://localhost:11434/v1', models: ['llama3.1', 'qwen2.5'], needsKey: false, format: 'ollama' },
  { id: 'lmstudio', name: 'LM Studio', baseUrl: 'http://localhost:1234/v1', models: ['local-model'], needsKey: false, format: 'openai' },
  { id: 'custom', name: 'Custom', baseUrl: '', models: ['custom-model'], needsKey: true, format: 'openai' },
]
