import { useCallback, useState } from 'react'
import { useDropzone } from 'react-dropzone'
import { FileText, Trash2, Upload, ChevronLeft, ChevronRight, Loader2, BookOpen } from 'lucide-react'
import './Sidebar.css'

export default function Sidebar({ open, documents, uploading, onUpload, onClear, onDelete, onToggle }) {
  const [confirmClear, setConfirmClear] = useState(false)

  const onDrop = useCallback(accepted => {
    const pdfs = accepted.filter(f => f.type === 'application/pdf')
    if (pdfs.length) onUpload(pdfs)
  }, [onUpload])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'application/pdf': ['.pdf'] },
    multiple: true,
  })

  const totalChunks = documents.reduce((acc, d) => acc + d.chunks, 0)

  return (
    <aside className={`sidebar ${open ? 'open' : 'closed'}`}>
      {/* Header — always visible so toggle always works */}
      <div className="sidebar-header">
        <div className="sidebar-logo">
          <BookOpen size={18} strokeWidth={1.5} />
          {open && <span className="logo-text">AbstractIQ</span>}
        </div>
        <button className="toggle-btn" onClick={onToggle} title="Toggle sidebar">
          {open ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
        </button>
      </div>

      {/* Body — only rendered when open, so CSS pointer-events never block toggle */}
      {open && (
        <>
          <div className="sidebar-body">
            {/* Drop zone */}
            <div
              {...getRootProps()}
              className={`dropzone ${isDragActive ? 'drag-active' : ''} ${uploading ? 'uploading' : ''}`}
            >
              <input {...getInputProps()} />
              {uploading ? (
                <div className="dz-inner">
                  <Loader2 size={22} className="spin" />
                  <span>Ingesting…</span>
                </div>
              ) : isDragActive ? (
                <div className="dz-inner">
                  <Upload size={22} />
                  <span>Drop PDFs here</span>
                </div>
              ) : (
                <div className="dz-inner">
                  <Upload size={22} />
                  <span>Upload PDFs</span>
                  <small>drag & drop or click</small>
                </div>
              )}
            </div>

            {/* Document list */}
            <div className="doc-section">
              <div className="doc-section-header">
                <span className="section-label">Knowledge Base</span>
                {documents.length > 0 && (
                  <span className="chunk-badge">{totalChunks} chunks</span>
                )}
              </div>

              {documents.length === 0 ? (
                <div className="doc-empty">
                  <FileText size={28} strokeWidth={1} />
                  <p>No documents yet</p>
                </div>
              ) : (
                <ul className="doc-list">
                  {documents.map((doc, i) => (
                    <li key={i} className="doc-item" style={{ animationDelay: `${i * 40}ms` }}>
                      <FileText size={14} strokeWidth={1.5} className="doc-icon" />
                      <div className="doc-info">
                        <span className="doc-name" title={doc.filename}>{doc.filename}</span>
                        <div className="doc-meta-row">
                          <span className="doc-meta">{doc.chunks} chunks</span>
                          <button
                            className="delete-doc-btn"
                            onClick={(e) => { e.stopPropagation(); onDelete(doc.filename); }}
                            title="Delete document"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Footer */}
          {documents.length > 0 && (
            <div className="sidebar-footer">
              {confirmClear ? (
                <div className="confirm-clear">
                  <span>Clear all?</span>
                  <button className="btn-danger-sm" onClick={() => { onClear(); setConfirmClear(false) }}>Yes</button>
                  <button className="btn-ghost-sm" onClick={() => setConfirmClear(false)}>No</button>
                </div>
              ) : (
                <button className="clear-btn" onClick={() => setConfirmClear(true)}>
                  <Trash2 size={13} />
                  Clear knowledge base
                </button>
              )}
            </div>
          )}
        </>
      )}
    </aside>
  )
}