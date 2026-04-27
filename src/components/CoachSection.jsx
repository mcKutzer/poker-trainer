// CoachSection — AI Coach with coaching analysis + chat
import { useState, useEffect, useRef } from 'react'
import { api } from '../api.js'

// Section header colours matching the coaching response format
const SECTION_STYLES = {
  'PERFORMANCE OVERVIEW': { color: '#3b82f6', bg: 'rgba(59,130,246,0.08)', border: '#1d4ed8' },
  'TOP LEAKS':            { color: '#ef4444', bg: 'rgba(239,68,68,0.08)',   border: '#b91c1c' },
  'STRENGTHS':            { color: '#22c55e', bg: 'rgba(34,197,94,0.08)',   border: '#15803d' },
  'IMPROVEMENT PLAN':     { color: '#f59e0b', bg: 'rgba(245,158,11,0.08)', border: '#b45309' },
  'NEXT TOURNAMENT FOCUS':{ color: '#a78bfa', bg: 'rgba(167,139,250,0.08)',border: '#7c3aed' },
}

function parseCoachingResponse(text) {
  if (!text) return []
  const headers = Object.keys(SECTION_STYLES)
  const regex = new RegExp(`(${headers.map(h => h.replace(/[()]/g, '\\$&')).join('|')})`, 'g')
  const parts = text.split(regex).filter(Boolean)
  const sections = []
  let i = 0
  while (i < parts.length) {
    if (SECTION_STYLES[parts[i]]) {
      sections.push({ header: parts[i], content: (parts[i + 1] || '').trim() })
      i += 2
    } else {
      sections.push({ header: null, content: parts[i].trim() })
      i++
    }
  }
  return sections.filter(s => s.content)
}

function StatCard({ label, value, sub, trend }) {
  const trendColor = trend > 0 ? '#22c55e' : trend < 0 ? '#ef4444' : '#4a7fb5'
  return (
    <div style={{
      background: '#0a1628',
      border: '1px solid #1e3a5f',
      borderRadius: '10px',
      padding: '14px 16px',
    }}>
      <div style={{ fontSize: '0.65rem', color: '#4a7fb5', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px' }}>
        {label}
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
        <span style={{ fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>{value}</span>
        {trend !== undefined && (
          <span style={{ fontSize: '0.72rem', color: trendColor, fontWeight: '600' }}>
            {trend > 0 ? '+' : ''}{trend}%
          </span>
        )}
      </div>
      {sub && <div style={{ fontSize: '0.65rem', color: '#2d4a6e', marginTop: '2px' }}>{sub}</div>}
    </div>
  )
}

function ChatMessage({ role, content }) {
  const isUser = role === 'user'
  return (
    <div style={{
      display: 'flex',
      justifyContent: isUser ? 'flex-end' : 'flex-start',
      marginBottom: '12px',
    }}>
      <div style={{
        maxWidth: '80%',
        padding: '10px 14px',
        borderRadius: isUser ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
        background: isUser ? 'rgba(59,130,246,0.2)' : '#0d1f38',
        border: `1px solid ${isUser ? '#2d4a6e' : '#1e3a5f'}`,
        fontSize: '0.82rem',
        color: '#c8d8f0',
        lineHeight: '1.55',
        whiteSpace: 'pre-wrap',
      }}>
        {content}
      </div>
    </div>
  )
}

export default function CoachSection({ onBack }) {
  const [overview, setOverview] = useState(null)
  const [coachStatus, setCoachStatus] = useState('idle') // idle | running | done | error
  const [coachResult, setCoachResult] = useState('')
  const [chatMessages, setChatMessages] = useState([])
  const [chatInput, setChatInput] = useState('')
  const [chatLoading, setChatLoading] = useState(false)
  const chatEndRef = useRef(null)
  const pollRef = useRef(null)

  useEffect(() => {
    api.getCoachOverview().then(setOverview).catch(console.error)
    // Check if a previous analysis result exists
    api.getCoachStatus().then(s => {
      if (s.status === 'done' && s.result) {
        setCoachStatus('done')
        setCoachResult(s.result)
      }
    }).catch(console.error)
    return () => clearInterval(pollRef.current)
  }, [])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages])

  const handleCoachMe = async () => {
    setCoachStatus('running')
    setCoachResult('')
    setChatMessages([])
    await api.startCoachAnalysis()
    pollRef.current = setInterval(async () => {
      const s = await api.getCoachStatus()
      if (s.status === 'done') {
        clearInterval(pollRef.current)
        setCoachStatus('done')
        setCoachResult(s.result)
      } else if (s.status === 'error') {
        clearInterval(pollRef.current)
        setCoachStatus('error')
      }
    }, 1000)
  }

  const handleSendChat = async () => {
    const msg = chatInput.trim()
    if (!msg || chatLoading) return
    setChatInput('')
    setChatMessages(prev => [...prev, { role: 'user', content: msg }])
    setChatLoading(true)
    try {
      const res = await api.coachChat(msg)
      setChatMessages(prev => [...prev, { role: 'assistant', content: res.reply }])
    } catch {
      setChatMessages(prev => [...prev, { role: 'assistant', content: 'Error — please try again.' }])
    } finally {
      setChatLoading(false)
    }
  }

  const agg = overview?.aggregate || {}
  const trend = overview?.trend || {}
  const hasTrend = Object.keys(trend).length > 0
  const noData = !agg.total_tournaments

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#0a1628', overflow: 'hidden' }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: '16px',
        padding: '14px 24px',
        borderBottom: '1px solid #1e3a5f',
        background: '#0d1f38',
        flexShrink: 0,
      }}>
        <button onClick={onBack} style={{
          background: 'none', border: '1px solid #1e3a5f', borderRadius: '8px',
          padding: '6px 12px', color: '#4a7fb5', cursor: 'pointer', fontSize: '0.8rem',
        }}>
          ← Home
        </button>
        <span style={{ fontSize: '1rem', fontWeight: '700', color: '#e2e8f0' }}>🤖 AI Coach</span>
        {noData && (
          <span style={{ marginLeft: 'auto', fontSize: '0.75rem', color: '#f59e0b' }}>
            No analyzed tournaments yet — analyze some MTTs first
          </span>
        )}
      </div>

      {/* Body */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {/* Left stats panel */}
        <div style={{
          width: '220px', flexShrink: 0,
          borderRight: '1px solid #1e3a5f',
          padding: '20px 16px',
          overflowY: 'auto',
          background: '#0d1f38',
        }}>
          <div style={{ fontSize: '0.65rem', color: '#4a7fb5', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '14px', fontWeight: '700' }}>
            Performance
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <StatCard label="MTTs Analyzed" value={agg.total_tournaments || 0} sub={agg.date_range || ''} />
            <StatCard label="VPIP" value={`${agg.avg_vpip || 0}%`} trend={hasTrend ? trend.vpip_change : undefined} sub="Voluntarily put in pot" />
            <StatCard label="PFR" value={`${agg.avg_pfr || 0}%`} trend={hasTrend ? trend.pfr_change : undefined} sub="Pre-flop raise" />
            <StatCard label="Win Rate" value={`${agg.overall_win_rate || 0}%`} trend={hasTrend ? trend.win_rate_change : undefined} sub="Hands won" />
            <StatCard label="Avg M-Ratio" value={agg.avg_m || 0} sub="Stack depth" />
          </div>

          {hasTrend && (
            <div style={{ marginTop: '20px', padding: '12px', background: '#0a1628', borderRadius: '8px', border: '1px solid #1e3a5f' }}>
              <div style={{ fontSize: '0.62rem', color: '#4a7fb5', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '8px' }}>
                Trend (vs prev 3)
              </div>
              {[
                ['VPIP', trend.vpip_change],
                ['PFR', trend.pfr_change],
                ['Win %', trend.win_rate_change],
              ].map(([label, val]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span style={{ fontSize: '0.72rem', color: '#4a7fb5' }}>{label}</span>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: val > 0 ? '#22c55e' : val < 0 ? '#ef4444' : '#4a7fb5' }}>
                    {val > 0 ? '+' : ''}{val}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right main area */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* Coach Me button area */}
          <div style={{
            padding: '20px 24px 16px',
            borderBottom: '1px solid #1e3a5f',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
          }}>
            <button
              onClick={handleCoachMe}
              disabled={coachStatus === 'running' || noData}
              style={{
                padding: '10px 28px',
                borderRadius: '10px',
                border: 'none',
                background: coachStatus === 'running' || noData
                  ? '#1e3a5f'
                  : 'linear-gradient(135deg, #22c55e, #16a34a)',
                color: coachStatus === 'running' || noData ? '#4a7fb5' : '#fff',
                fontSize: '0.9rem',
                fontWeight: '700',
                cursor: coachStatus === 'running' || noData ? 'not-allowed' : 'pointer',
                transition: 'all 0.2s',
              }}
            >
              {coachStatus === 'running' ? '⏳ Analyzing...' : '🤖 Coach Me'}
            </button>
            {coachStatus === 'running' && (
              <span style={{ fontSize: '0.8rem', color: '#4a7fb5' }}>
                Reviewing your tournament history...
              </span>
            )}
            {coachStatus === 'done' && (
              <span style={{ fontSize: '0.75rem', color: '#22c55e' }}>
                Analysis complete — chat below to ask follow-up questions
              </span>
            )}
          </div>

          {/* Scrollable content: coaching result + chat */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
            {/* Coaching response */}
            {coachResult && (
              <div style={{ marginBottom: '32px' }}>
                {parseCoachingResponse(coachResult).map((section, i) => (
                  <CoachingSection key={i} section={section} />
                ))}
              </div>
            )}

            {/* Idle state */}
            {coachStatus === 'idle' && !coachResult && !noData && (
              <div style={{ textAlign: 'center', padding: '60px 20px', color: '#2d4a6e' }}>
                <div style={{ fontSize: '3rem', marginBottom: '16px' }}>🤖</div>
                <div style={{ fontSize: '1rem', color: '#4a7fb5', marginBottom: '8px' }}>Ready to coach you</div>
                <div style={{ fontSize: '0.82rem' }}>Press "Coach Me" to get a full analysis of your game</div>
              </div>
            )}

            {/* Chat messages */}
            {chatMessages.map((msg, i) => (
              <ChatMessage key={i} role={msg.role} content={msg.content} />
            ))}
            {chatLoading && (
              <div style={{ color: '#4a7fb5', fontSize: '0.8rem', padding: '8px 0' }}>Coach is typing...</div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Chat input */}
          {(coachStatus === 'done' || chatMessages.length > 0) && (
            <div style={{
              padding: '16px 24px',
              borderTop: '1px solid #1e3a5f',
              flexShrink: 0,
              display: 'flex',
              gap: '10px',
            }}>
              <input
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSendChat()}
                placeholder="Ask your coach a question..."
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: '1px solid #1e3a5f',
                  background: '#0d1f38',
                  color: '#e2e8f0',
                  fontSize: '0.85rem',
                  outline: 'none',
                }}
              />
              <button
                onClick={handleSendChat}
                disabled={!chatInput.trim() || chatLoading}
                style={{
                  padding: '10px 20px',
                  borderRadius: '10px',
                  border: 'none',
                  background: chatInput.trim() && !chatLoading ? '#3b82f6' : '#1e3a5f',
                  color: chatInput.trim() && !chatLoading ? '#fff' : '#4a7fb5',
                  fontWeight: '700',
                  fontSize: '0.85rem',
                  cursor: chatInput.trim() && !chatLoading ? 'pointer' : 'not-allowed',
                }}
              >
                Send
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function CoachingSection({ section }) {
  const style = section.header ? SECTION_STYLES[section.header] : null
  if (!style) {
    return (
      <p style={{ color: '#94a3b8', fontSize: '0.85rem', lineHeight: '1.6', marginBottom: '12px' }}>
        {section.content}
      </p>
    )
  }
  return (
    <div style={{
      marginBottom: '16px',
      borderRadius: '12px',
      border: `1px solid ${style.border}30`,
      background: style.bg,
      overflow: 'hidden',
    }}>
      <div style={{
        padding: '10px 16px',
        borderBottom: `1px solid ${style.border}30`,
        background: `${style.bg}`,
      }}>
        <span style={{ fontSize: '0.7rem', fontWeight: '800', color: style.color, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
          {section.header}
        </span>
      </div>
      <div style={{ padding: '14px 16px', fontSize: '0.85rem', color: '#c8d8f0', lineHeight: '1.65', whiteSpace: 'pre-wrap' }}>
        {section.content}
      </div>
    </div>
  )
}
