import { useState, useEffect } from 'react'
import Sidebar from './components/Sidebar/Sidebar'
import ChatPanel from './components/ChatPanel/ChatPanel'
import ErrorBoundary from './components/ErrorBoundary'
import './index.css'
import './App.css'

export default function App() {
  const [documents, setDocuments]   = useState([])
  const [uploading, setUploading]   = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [theme, setTheme] = useState('dark')

  const fetchDocs = async () => {
    try {
      const res = await fetch('/documents')
      const data = await res.json()
      setDocuments(data.documents || [])
    } catch {}
  }

  useEffect(() => { 
    fetchDocs() 
  }, [])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  const toggleTheme = () => setTheme(prev => prev === 'dark' ? 'light' : 'dark')

  const handleUpload = async (files) => {
    if (!files.length) return
    setUploading(true)
    const form = new FormData()
    files.forEach(f => form.append('files', f))
    try {
      const resp = await fetch('/ingest', { method: 'POST', body: form })
      if (!resp.ok) {
        const errData = await resp.json()
        throw new Error(errData.detail || 'Upload failed')
      }
      await fetchDocs()
    } catch (err) {
      alert(err.message)
    } finally {
      setUploading(false)
    }
  }

  const handleClear = async () => {
    await fetch('/documents', { method: 'DELETE' })
    setDocuments([])
  }

  const handleDelete = async (filename) => {
    try {
      const resp = await fetch(`/documents/${encodeURIComponent(filename)}`, { method: 'DELETE' })
      if (!resp.ok) throw new Error('Delete failed')
      await fetchDocs()
    } catch (err) {
      alert(err.message)
    }
  }

  return (
    <ErrorBoundary>
      <div className={`app-shell ${theme === 'dark' ? 'theme-dark' : 'theme-light'}`}>
        <Sidebar
          open={sidebarOpen}
          documents={documents}
          uploading={uploading}
          onUpload={handleUpload}
          onClear={handleClear}
          onDelete={handleDelete}
          onToggle={() => setSidebarOpen(p => !p)}
        />
        <main className="main-area">
          <ChatPanel
            hasDocuments={documents.length > 0}
            onToggleSidebar={() => setSidebarOpen(p => !p)}
            sidebarOpen={sidebarOpen}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        </main>
      </div>
    </ErrorBoundary>
  )
}