import { useState, useEffect, useRef } from 'react'
import { api } from '../api.js'

function ProgressBar({ progress, total }) {
  const pct = total > 0 ? Math.round((progress / total) * 100) : 0
  return (
    <div style={{ marginTop: '8px' }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        fontSize: '0.7rem',
        color: '#4a7fb5',
        marginBottom: '4px',
      }}>
        <span>Analyzing hand {progress} of {total}...</span>
        <span>{pct}%</span>
      </div>
      <div style={{
        height: '6px',
        background: '#0f1f35',
        borderRadius: '3px',
        overflow: 'hidden',
        border: '1px solid #1e3a5f',
      }}>
        <div style={{
          height: '100%',
          width: `${pct}%`,
          background: 'linear-gradient(90deg, #1d4ed8, #3b82f6)',
          borderRadius: '3px',
          transition: 'width 0.3s ease',
        }} />
      </div>
    </div>
  )
}

function StatusLabel({ status }) {
  const labels = {
    parsing: { text: 'Parsing file...', color: '#f59e0b' },
    analyzing: { text: 'Analyzing hands with Claude...', color: '#3b82f6' },
    summarizing: { text: 'Generating session summary...', color: '#22c55e' },
    done: { text: 'Analysis complete!', color: '#22c55e' },
    error: { text: 'Error during analysis', color: '#ef4444' },
    not_started: { text: 'Not started', color: '#4a7fb5' },
  }
  const s = labels[status] || labels.not_started
  return (
    <span style={{ color: s.color, fontSize: '0.75rem', fontWeight: '600' }}>
      {s.text}
    </span>
  )
}

export default function AnalyzeModal({ onClose, onAnalysisComplete }) {
  const [available, setAvailable] = useState([])
  const [loading, setLoading] = useState(true)
  const [analyzingTid, setAnalyzingTid] = useState(null)
  const [statusMap, setStatusMap] = useState({})
  const pollRef = useRef(null)

  useEffect(() => {
    api.getAvailable()
      .then(setAvailable)
      .catch(console.error)
      .finally(() => setLoading(false))
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [])

  const startAnalysis = async (tid) => {
    setAnalyzingTid(tid)
    try {
      await api.triggerAnalysis(tid)
      // Start polling
      pollRef.current = setInterval(async () => {
        try {
          const status = await api.getStatus(tid)
          setStatusMap(prev => ({ ...prev, [tid]: status }))

          if (status.status === 'done') {
            clearInterval(pollRef.current)
            pollRef.current = null
            setTimeout(() => {
              onAnalysisComplete(tid)
              onClose()
            }, 1200)
          } else if (status.status === 'error') {
            clearInterval(pollRef.current)
            pollRef.current = null
          }
        } catch (err) {
          console.error('Poll error', err)
        }
      }, 2000)
    } catch (err) {
      console.error('Failed to start analysis', err)
      setAnalyzingTid(null)
    }
  }

  const currentStatus = analyzingTid ? statusMap[analyzingTid] : null

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.75)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
      backdropFilter: 'blur(4px)',
    }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div style={{
        background: '#0d1f38',
        border: '1px solid #1e3a5f',
        borderRadius: '12px',
        width: '560px',
        maxWidth: '95vw',
        maxHeight: '80vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
        overflow: 'hidden',
      }}>
        {/* Modal header */}
        <div style={{
          padding: '16px 20px',
          borderBottom: '1px solid #1e3a5f',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: '#112240',
          flexShrink: 0,
        }}>
          <div>
            <div style={{ fontWeight: '700', fontSize: '1rem', color: '#e2e8f0' }}>
              Analyze New MTT
            </div>
            <div style={{ fontSize: '0.72rem', color: '#4a7fb5', marginTop: '2px' }}>
              Select a tournament file to analyze with Claude AI
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: '#4a7fb5',
              fontSize: '1.4rem',
              cursor: 'pointer',
              lineHeight: 1,
              padding: '0 4px',
            }}
          >
            ×
          </button>
        </div>

        {/* Current analysis progress (if running) */}
        {analyzingTid && currentStatus && (
          <div style={{
            padding: '12px 20px',
            borderBottom: '1px solid #1e3a5f',
            background: 'rgba(59, 130, 246, 0.06)',
            flexShrink: 0,
          }}>
            <StatusLabel status={currentStatus.status} />
            {currentStatus.status === 'analyzing' && (
              <ProgressBar
                progress={currentStatus.progress}
                total={currentStatus.total}
              />
            )}
            {currentStatus.status === 'error' && currentStatus.error && (
              <div style={{
                marginTop: '6px',
                fontSize: '0.7rem',
                color: '#ef4444',
                background: 'rgba(239, 68, 68, 0.1)',
                padding: '6px 8px',
                borderRadius: '4px',
              }}>
                {currentStatus.error}
              </div>
            )}
          </div>
        )}

        {/* Tournament list */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px' }}>
          {loading && (
            <div style={{ padding: '24px', textAlign: 'center', color: '#4a7fb5' }}>
              Loading available tournaments...
            </div>
          )}

          {!loading && available.length === 0 && (
            <div style={{ padding: '24px', textAlign: 'center', color: '#2d4a6e' }}>
              No MTT hand history files found.
              <br />
              <span style={{ fontSize: '0.75rem', color: '#4a7fb5' }}>
                Check that PokerStars hand history is enabled.
              </span>
            </div>
          )}

          {available.map(t => {
            const isAnalyzing = analyzingTid === t.id
            const tid_status = statusMap[t.id]
            const isDone = t.analyzed || (tid_status?.status === 'done')
            const isRunning = isAnalyzing && tid_status?.status && tid_status.status !== 'done' && tid_status.status !== 'error'

            return (
              <div
                key={t.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${isAnalyzing ? '#2563eb' : '#1e3a5f'}`,
                  background: isAnalyzing ? 'rgba(37, 99, 235, 0.08)' : 'rgba(255,255,255,0.02)',
                  marginBottom: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: '0.78rem',
                    fontWeight: '600',
                    color: '#e2e8f0',
                    marginBottom: '2px',
                  }}>
                    {t.date}
                  </div>
                  <div style={{
                    fontSize: '0.7rem',
                    color: '#4a7fb5',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}>
                    {t.game_info}
                  </div>
                  <div style={{ fontSize: '0.6rem', color: '#2d4a6e', marginTop: '2px' }}>
                    {t.id}
                  </div>

                  {isAnalyzing && tid_status?.status === 'analyzing' && (
                    <ProgressBar
                      progress={tid_status.progress}
                      total={tid_status.total}
                    />
                  )}
                  {isAnalyzing && tid_status && (
                    <div style={{ marginTop: '4px' }}>
                      <StatusLabel status={tid_status.status} />
                    </div>
                  )}
                </div>

                <div style={{ flexShrink: 0 }}>
                  {isDone ? (
                    <span style={{
                      fontSize: '0.68rem',
                      color: '#22c55e',
                      background: 'rgba(34, 197, 94, 0.1)',
                      border: '1px solid #166534',
                      padding: '4px 10px',
                      borderRadius: '4px',
                      fontWeight: '600',
                    }}>
                      ✓ Analyzed
                    </span>
                  ) : isRunning ? (
                    <span style={{
                      fontSize: '0.68rem',
                      color: '#3b82f6',
                      background: 'rgba(59, 130, 246, 0.1)',
                      border: '1px solid #1e3a5f',
                      padding: '4px 10px',
                      borderRadius: '4px',
                      fontWeight: '600',
                    }}>
                      ⟳ Running
                    </span>
                  ) : (
                    <button
                      onClick={() => startAnalysis(t.id)}
                      disabled={!!analyzingTid}
                      style={{
                        padding: '5px 14px',
                        borderRadius: '5px',
                        border: '1px solid #2563eb',
                        background: analyzingTid
                          ? 'rgba(30,58,95,0.3)'
                          : 'rgba(37, 99, 235, 0.15)',
                        color: analyzingTid ? '#2d4a6e' : '#93c5fd',
                        fontSize: '0.72rem',
                        fontWeight: '600',
                        cursor: analyzingTid ? 'not-allowed' : 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      Analyze
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Footer */}
        <div style={{
          padding: '12px 20px',
          borderTop: '1px solid #1e3a5f',
          display: 'flex',
          justifyContent: 'flex-end',
          background: '#0a1628',
          flexShrink: 0,
        }}>
          <button
            onClick={onClose}
            style={{
              padding: '7px 20px',
              borderRadius: '6px',
              border: '1px solid #1e3a5f',
              background: 'rgba(255,255,255,0.05)',
              color: '#94a3b8',
              fontSize: '0.8rem',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
