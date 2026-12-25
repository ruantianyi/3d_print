import { useRef, useState } from 'react'
import { AI_PROVIDERS } from '../ai/providers'
import { loadKeys, maskKey, saveKeys, type StoredKey } from '../ai/keys'
import { chatWithProvider, type ChatMessage } from '../ai/client'
import { parseOfflineCommand } from '../ai/offline'

interface Props {
  onTool: (tool: string, args: Record<string, unknown>) => string
  onUploadStl: (file: File) => void
  onStorageError: (msg: string) => void
}

interface UiMsg { role: 'user' | 'assistant' | 'tool'; content: string }

const SYSTEM: ChatMessage = {
  role: 'system',
  content:
    'You are the Kobra Wood Studio assistant for an Anycubic Kobra 3 Max V2. Reply briefly. To act, emit one ```tool block containing JSON like {"tool":"generate_model","args":{"kind":"vase"}}. Tools: generate_model(kind), set_recipe(recipeId), set_texture_mode(mode full|simple|none), regenerate_texture, auto_orient, set_supports(on), set_print_settings(filamentId,nozzleC,bedC), export_model(format stl|3mf|gcode).',
}

export default function ChatPanel({ onTool, onUploadStl, onStorageError }: Props) {
  const [providerId, setProviderId] = useState('openai')
  const provider = AI_PROVIDERS.find((x) => x.id === providerId) ?? AI_PROVIDERS[0]
  const [model, setModel] = useState(provider.models[0] ?? '')
  const [keys, setKeys] = useState<StoredKey[]>(() => loadKeys())
  const [activeKeyId, setActiveKeyId] = useState('')
  const [newLabel, setNewLabel] = useState('')
  const [newKey, setNewKey] = useState('')
  const [msgs, setMsgs] = useState<UiMsg[]>([
    { role: 'assistant', content: 'Tell me what to make — try "add a vase", "use red oak", "regenerate", "supports on", or "export 3mf". Add an API key above for full AI, or keep chatting offline with no key.' },
  ])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const providerKeys = keys.filter((k) => k.providerId === providerId)
  const activeKey = providerKeys.find((k) => k.id === activeKeyId) ?? providerKeys[0]

  const persist = (next: StoredKey[]) => {
    setKeys(next)
    try { saveKeys(next) } catch { onStorageError('Could not save API keys in this browser (storage full or blocked). Keys will not persist.') }
  }

  const runTool = (tool: string, args: Record<string, unknown>) => {
    const result = onTool(tool, args)
    setMsgs((m) => [...m, { role: 'tool', content: result }])
    return result
  }

  const send = async () => {
    const text = input.trim()
    if (!text || busy) return
    setInput('')
    setMsgs((m) => [...m, { role: 'user', content: text }])
    const offline = parseOfflineCommand(text)
    const useOffline = !activeKey && provider.needsKey
    if (useOffline || provider.id === 'ollama' && !activeKey) {
      // Offline-first when no usable key: local commands always work.
      if (offline) { runTool(offline.tool, offline.args); return }
      if (useOffline) {
        setMsgs((m) => [...m, { role: 'assistant', content: 'No API key selected for ' + provider.name + ', so I used offline mode. Commands: add a vase / tile / box / coaster / phone stand / planter / hook / plate · use red oak · regenerate · lay flat · supports on/off · petg / pla · export stl / 3mf / gcode.' }])
        return
      }
    }
    setBusy(true)
    try {
      const history: ChatMessage[] = [SYSTEM, ...msgs.slice(-10).map((m) => ({ role: m.role === 'user' ? 'user' as const : 'assistant' as const, content: m.content })), { role: 'user', content: text }]
      const reply = await chatWithProvider(provider, activeKey?.key ?? '', model, history)
      const match = reply.match(/```tool\s*([\s\S]*?)```/)
      if (match) {
        try {
          const parsed = JSON.parse(match[1]) as { tool: string; args?: Record<string, unknown> }
          runTool(parsed.tool, parsed.args ?? {})
        } catch { /* fall through to plain reply */ }
      }
      setMsgs((m) => [...m, { role: 'assistant', content: reply.replace(/```tool[\s\S]*?```/, '').trim() || 'Done.' }])
    } catch (e) {
      if (offline) { runTool(offline.tool, offline.args) }
      else setMsgs((m) => [...m, { role: 'assistant', content: `Provider error: ${e instanceof Error ? e.message : String(e)}. Offline commands still work — try "add a vase".` }])
    } finally { setBusy(false) }
  }

  return (
    <div className="chat">
      <div className="chat-head">
        <div className="row">
          <select value={providerId} onChange={(e) => { setProviderId(e.target.value); const p = AI_PROVIDERS.find((x) => x.id === e.target.value); setModel(p?.models[0] ?? ''); setActiveKeyId('') }}>
            {AI_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <select value={model} onChange={(e) => setModel(e.target.value)}>
            {provider.models.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
        <label>Model (type any name for Ollama / LM Studio / Custom)</label>
        <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="model name" />
        <label>API keys for {provider.name} (stored only in this browser)</label>
        {providerKeys.map((k) => (
          <div key={k.id} className="key-row">
            <span>{k.label} · {maskKey(k.key)}</span>
            <span className="row" style={{ flex: '0 0 auto' }}>
              <button onClick={() => setActiveKeyId(k.id)}>{activeKey?.id === k.id ? 'Active' : 'Use'}</button>
              <button className="danger" onClick={() => persist(keys.filter((x) => x.id !== k.id))}>Delete</button>
            </span>
          </div>
        ))}
        <div className="grid2">
          <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="Key label" />
          <input type="password" value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder={provider.needsKey ? 'Paste API key' : 'No key needed'} />
        </div>
        <button style={{ marginTop: 8 }} onClick={() => {
          if (!newKey.trim()) return
          persist([...keys, { id: `k${Date.now()}`, providerId, label: newLabel.trim() || provider.name, key: newKey.trim() }])
          setNewLabel(''); setNewKey('')
        }}>Add key</button>
        <p className="note">{provider.needsKey ? 'Key is sent only to ' + provider.baseUrl : 'Local provider — no key needed. Offline commands work even if it is offline.'}</p>
      </div>
      <div className="chat-msgs">
        {msgs.map((m, i) => <div key={i} className={`msg ${m.role}`}>{m.content}</div>)}
        {busy && <div className="msg assistant">Thinking…</div>}
      </div>
      <div className="chat-input">
        <input ref={fileRef} type="file" accept=".stl,.txt,.md,.png,.jpg,.jpeg" style={{ display: 'none' }} onChange={(e) => {
          const f = e.target.files?.[0]
          if (!f) return
          if (f.name.toLowerCase().endsWith('.stl')) onUploadStl(f)
          else setMsgs((m) => [...m, { role: 'assistant', content: `Attached ${f.name}. Describe what you want made from it, or say "add a vase" to start.` }])
          e.target.value = ''
        }} />
        <div className="row">
          <button onClick={() => fileRef.current?.click()}>Upload</button>
          <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void send() }} placeholder='Try "add a vase" or "use dark oak"' />
          <button className="primary" onClick={() => void send()}>Send</button>
        </div>
      </div>
    </div>
  )
}
