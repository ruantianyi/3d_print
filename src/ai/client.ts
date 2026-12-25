import type { AiProvider } from './providers'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export async function chatWithProvider(p: AiProvider, key: string, model: string, msgs: ChatMessage[]): Promise<string> {
  const base = p.baseUrl.replace(/\/+$/, '')
  try {
    if (p.format === 'anthropic') {
      const system = msgs
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join('\n')
      const messages = msgs
        .filter((m) => m.role !== 'system')
        .map((m) => ({ role: m.role, content: m.content }))
      const res = await fetch(`${base}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 1024,
          ...(system ? { system } : {}),
          messages,
        }),
      })
      if (!res.ok) throw new Error(`${p.name} request failed (${res.status}): ${(await res.text()).slice(0, 200)}`)
      const data = (await res.json()) as { content?: { text?: string }[] }
      return data.content?.[0]?.text ?? ''
    }
    if (p.format === 'gemini') {
      const system = msgs
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join('\n')
      const contents = msgs
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }))
      const res = await fetch(`${base}/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents,
        }),
      })
      if (!res.ok) throw new Error(`${p.name} request failed (${res.status}): ${(await res.text()).slice(0, 200)}`)
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[]
      }
      return data.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
    }
    // openai format (also ollama, which needs no auth)
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (key && p.format !== 'ollama') headers.Authorization = `Bearer ${key}`
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, messages: msgs }),
    })
    if (!res.ok) throw new Error(`${p.name} request failed (${res.status}): ${(await res.text()).slice(0, 200)}`)
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[]
    }
    return data.choices?.[0]?.message?.content ?? ''
  } catch (err) {
    if (err instanceof Error && err.message.startsWith(`${p.name} request failed`)) throw err
    throw new Error(`${p.name}: ${err instanceof Error ? err.message : String(err)}`)
  }
}
