import { useState, useRef, useEffect } from 'react'
import { Send, PanelLeft, Search, Bot, User, AlertCircle, X, ChevronDown, ChevronRight, Activity, Sun, Moon } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import './ChatPanel.css'

const WELCOME = {
  id: 'welcome',
  role: 'assistant',
  content: `## AbstractIQ Intelligence Agent\n\nWelcome to your research workbench. I am ready to analyze your documents and provide deep, cited insights.\n\n### Getting Started\n1. Use the **Knowledge Base** sidebar to upload your PDF research papers.\n2. Ask complex questions about the content.\n3. I will search, retrieve, and synthesize answers with direct citations.`,
  status: 'done',
}

export default function ChatPanel({ hasDocuments, onToggleSidebar, sidebarOpen, theme, onToggleTheme }) {
  const [messages, setMessages] = useState([WELCOME])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [selectedSource, setSelectedSource] = useState(null)
  const bottomRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const historyForAPI = () =>
    messages
      .filter(m => m.id !== 'welcome' && m.status === 'done')
      .map(m => ({ role: m.role, content: m.content }))

  const sendMessage = async () => {
    const text = input.trim()
    if (!text || busy) return
    setInput('')
    setBusy(true)

    const userMsg = { id: Date.now(), role: 'user', content: text, status: 'done' }
    const asstId = Date.now() + 1
    const asstMsg = { id: asstId, role: 'assistant', content: '', status: 'thinking', searches: [] }

    setMessages(prev => [...prev, userMsg, asstMsg])

    try {
      const res = await fetch('/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, history: historyForAPI() }),
      })

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop()

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const evt = JSON.parse(line.slice(6))

          setMessages(prev => prev.map(m => {
            if (m.id !== asstId) return m
            if (evt.type === 'searching') {
              return { ...m, status: 'searching', searches: [...(m.searches || []), { query: evt.query, done: false }] }
            }
            if (evt.type === 'retrieved') {
              return {
                ...m,
                status: 'generating',
                sources: [...(m.sources || []), ...(evt.data || [])],
                searches: (m.searches || []).map((s, i) =>
                  i === (m.searches || []).length - 1 ? { ...s, done: true, count: evt.count } : s
                ),
              }
            }
            if (evt.type === 'token') {
              return { ...m, content: m.content + evt.content, status: 'generating' }
            }
            if (evt.type === 'done') {
              return { ...m, status: 'done' }
            }
            if (evt.type === 'error') {
              return { ...m, content: evt.content, status: 'error' }
            }
            return m
          }))
        }
      }
    } catch (err) {
      setMessages(prev => prev.map(m =>
        m.id === asstId ? { ...m, content: 'Assistant encountered a connection issue. Verify your backend.', status: 'error' } : m
      ))
    } finally {
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  const handleKey = e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() }
  }

  const handleSourceClick = (filename, chunkId) => {
    for (const msg of messages) {
      if (msg.sources) {
        const source = msg.sources.find(s => s.filename === filename && String(s.id) === String(chunkId))
        if (source) {
          setSelectedSource(source)
          return
        }
      }
    }
  }

  return (
    <div className="chat-panel">
      <header className="chat-header">
        <div className="header-left">
          <button className="sidebar-toggle" onClick={onToggleSidebar} title="Toggle Knowledge Base">
            <PanelLeft size={18} />
          </button>
          <div className="header-info">
            <span className="header-title">Chat</span>
            {hasDocuments && <span className="header-status">Agent Online & Knowledge Base Synced</span>}
          </div>
        </div>

        <div className="header-actions">
          <button className="theme-toggle" onClick={onToggleTheme} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </header>

      <div className="messages-area">
        <div className="messages-inner">
          {messages.map((msg, i) => (
            <Message key={msg.id} msg={msg} index={i} onSourceClick={handleSourceClick} />
          ))}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="input-area">
        {!hasDocuments && (
          <div className="no-docs-hint">
            <AlertCircle size={14} />
            <span>Waiting for Knowledge Base ingestion...</span>
          </div>
        )}
        <div className="input-row">
          <textarea
            ref={inputRef}
            className="chat-input"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKey}
            placeholder={hasDocuments ? 'Enter research query...' : 'Upload research documents first...'}
            rows={1}
            autoFocus
            disabled={busy || !hasDocuments}
          />
          <button
            className="send-btn"
            onClick={sendMessage}
            disabled={busy || !input.trim() || !hasDocuments}
          >
            <Send size={18} />
          </button>
        </div>
        <p className="input-hint">COMMAND + ENTER TO SEND · POWERED BY AbstractIQ · Developed by Muhammad Zaheer Afzal</p>
      </div>

      {selectedSource && (
        <div className="source-drawer">
          <div className="source-drawer-header">
            <div className="source-info">
              <Activity size={16} color="var(--accent-blue)" />
              <span className="source-filename">{selectedSource.filename}</span>
              <span className="source-chunk-id">LOG #{selectedSource.id}</span>
            </div>
            <button className="close-drawer-btn" onClick={() => setSelectedSource(null)}>
              <X size={20} />
            </button>
          </div>
          <div className="source-drawer-content">
            <div className="chunk-text">{selectedSource.text}</div>
            <div className="relevance-score">
              AI Confidence Score: {(selectedSource.score * 100).toFixed(1)}%
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Message({ msg, index, onSourceClick }) {
  const isUser = msg.role === 'user'
  const [showLog, setShowLog] = useState(true)

  return (
    <div className={`message-wrap ${isUser ? 'user' : 'assistant'}`}>
      <div className="msg-avatar">
        {isUser ? <User size={16} /> : <Bot size={16} />}
      </div>

      <div className="msg-body">
        {!isUser && msg.searches?.length > 0 && (
          <div className="thought-log">
            <div className="thought-header" onClick={() => setShowLog(!showLog)}>
              <div className="thought-title">
                {msg.status === 'done' ? <Activity size={12} /> : <Loader2 size={12} className="spin" />}
                <span>{msg.status === 'done' ? 'Research Complete' : 'Active Research Process'}</span>
              </div>
              {showLog ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </div>
            {showLog && (
              <div className="search-trail">
                {msg.searches.map((s, i) => (
                  <div key={i} className="search-item">
                    <Search size={10} />
                    <span>Executing query: "{s.query}"</span>
                    {s.done && <span className="retrieved-badge">{s.count} snippets verified</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {msg.status === 'thinking' && !msg.searches?.length && (
          <div className="thinking-dots">
            <span /><span /><span />
          </div>
        )}

        {msg.content && (
          <div className={`msg-content ${msg.status === 'error' ? 'error-content' : ''}`}>
            {isUser ? (
              <p>{msg.content}</p>
            ) : (
              <div className="prose">
                <ReactMarkdown
                  components={{
                    p: ({ children }) => {
                      const parts = []
                      const childrenArr = Array.isArray(children) ? children : [children]

                      childrenArr.forEach((child, i) => {
                        if (typeof child === 'string') {
                          const citationRegex = /\[Source:\s*([^|]+)\]/g
                          let lastIndex = 0
                          let match
                          while ((match = citationRegex.exec(child)) !== null) {
                            parts.push(child.slice(lastIndex, match.index))
                            const filename = match[1].trim()
                            const source = msg.sources?.find(s => s.filename === filename)
                            const chunkId = source ? source.id : 0
                            parts.push(
                              <button
                                key={`${i}-${match.index}`}
                                className="citation-btn"
                                onClick={() => onSourceClick(filename, chunkId)}
                              >
                                {filename}
                              </button>
                            )
                            lastIndex = citationRegex.lastIndex
                          }
                          parts.push(child.slice(lastIndex))
                        } else {
                          parts.push(child)
                        }
                      })
                      return <p>{parts}</p>
                    }
                  }}
                >
                  {msg.content}
                </ReactMarkdown>
                {msg.status === 'generating' && <span className="cursor-blink" />}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Loader2({ size, className }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  )
}