// Sidebar — tournament list + hand list
import { useState } from 'react'

function ResultBadge({ result }) {
  if (!result) return null
  if (result === 'won') {
    return (
      <span style={{
        background: 'rgba(34, 197, 94, 0.2)',
        color: '#22c55e',
        border: '1px solid #166534',
        padding: '1px 5px',
        borderRadius: '3px',
        fontSize: '0.6rem',
        fontWeight: '800',
      }}>W</span>
    )
  }
  if (result?.startsWith('folded')) {
    return (
      <span style={{
        background: 'rgba(100, 116, 139, 0.2)',
        color: '#94a3b8',
        border: '1px solid #334155',
        padding: '1px 5px',
        borderRadius: '3px',
        fontSize: '0.6rem',
        fontWeight: '800',
      }}>F</span>
    )
  }
  return (
    <span style={{
      background: 'rgba(239, 68, 68, 0.2)',
      color: '#ef4444',
      border: '1px solid #7f1d1d',
      padding: '1px 5px',
      borderRadius: '3px',
      fontSize: '0.6rem',
      fontWeight: '800',
    }}>L</span>
  )
}

function CardText({ cards }) {
  if (!cards || cards.length === 0) return <span style={{ color: '#2d4a6e' }}>—</span>
  const SUIT_COLORS = { h: '#ef4444', d: '#ef4444', s: '#94a3b8', c: '#94a3b8' }
  return (
    <span style={{ fontFamily: 'monospace', fontSize: '0.72rem', fontWeight: '700', letterSpacing: '0.05em' }}>
      {cards.map((card, i) => {
        const suit = card[1]
        const color = SUIT_COLORS[suit] || '#94a3b8'
        return (
          <span key={i} style={{ color }}>
            {i > 0 ? ' ' : ''}{card}
          </span>
        )
      })}
    </span>
  )
}

export default function Sidebar({
  tournaments,
  selectedTid,
  onSelectTournament,
  onDeleteTournament,
  tournament,
  handIndex,
  onSelectHand,
  onOpenAnalyze,
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [hoveredTid, setHoveredTid] = useState(null)

  const handleDelete = (e, tid) => {
    e.stopPropagation()
    setConfirmDeleteId(tid)
  }

  const handleConfirmDelete = (e, tid) => {
    e.stopPropagation()
    setConfirmDeleteId(null)
    onDeleteTournament(tid)
  }

  const handleCancelDelete = (e) => {
    e.stopPropagation()
    setConfirmDeleteId(null)
  }

  // Hands that are displayable (hero had cards dealt)
  const displayHands = tournament?.hands?.filter(h => h.hero_cards && h.hero_cards.length > 0) ?? []

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Analyze button */}
      <div style={{ padding: '10px 10px 6px 10px', flexShrink: 0 }}>
        <button
          onClick={onOpenAnalyze}
          style={{
            width: '100%',
            padding: '8px 12px',
            borderRadius: '7px',
            border: '1px solid #2563eb',
            background: 'linear-gradient(135deg, rgba(37, 99, 235, 0.2), rgba(30, 58, 95, 0.3))',
            color: '#93c5fd',
            fontSize: '0.78rem',
            fontWeight: '700',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            transition: 'all 0.15s ease',
            letterSpacing: '0.02em',
          }}
          onMouseOver={e => e.currentTarget.style.background = 'rgba(37, 99, 235, 0.3)'}
          onMouseOut={e => e.currentTarget.style.background = 'linear-gradient(135deg, rgba(37, 99, 235, 0.2), rgba(30, 58, 95, 0.3))'}
        >
          <span style={{ fontSize: '0.9rem' }}>+</span>
          Analyze New MTT
        </button>
      </div>

      {/* Section: Tournaments */}
      <div style={{
        padding: '6px 10px 4px 10px',
        fontSize: '0.58rem',
        color: '#4a7fb5',
        fontWeight: '700',
        letterSpacing: '0.1em',
        textTransform: 'uppercase',
        flexShrink: 0,
      }}>
        Tournaments
      </div>

      {/* Tournament list */}
      <div style={{
        flex: tournament ? '0 0 auto' : '1',
        maxHeight: tournament ? '180px' : 'none',
        overflowY: 'auto',
        borderBottom: tournament ? '1px solid #1e3a5f' : 'none',
      }}>
        {tournaments.length === 0 ? (
          <div style={{
            padding: '16px 12px',
            color: '#2d4a6e',
            fontSize: '0.75rem',
            textAlign: 'center',
          }}>
            No tournaments analyzed yet.
            <br />
            <span style={{ color: '#4a7fb5' }}>Click "Analyze New MTT" above.</span>
          </div>
        ) : (
          tournaments.map(t => {
            const isSelected = t.id === selectedTid
            const isHovered = hoveredTid === t.id
            const isConfirming = confirmDeleteId === t.id
            return (
              <div
                key={t.id}
                onClick={() => !isConfirming && onSelectTournament(t.id)}
                onMouseEnter={() => setHoveredTid(t.id)}
                onMouseLeave={() => { setHoveredTid(null); if (isConfirming) setConfirmDeleteId(null) }}
                style={{
                  padding: '8px 10px',
                  cursor: 'pointer',
                  borderLeft: `3px solid ${isSelected ? '#3b82f6' : 'transparent'}`,
                  background: isConfirming
                    ? 'rgba(239, 68, 68, 0.08)'
                    : isSelected
                    ? 'rgba(59, 130, 246, 0.1)'
                    : isHovered
                    ? 'rgba(255,255,255,0.04)'
                    : 'transparent',
                  borderBottom: '1px solid #0f1f35',
                  transition: 'all 0.1s ease',
                  position: 'relative',
                }}
              >
                {/* Tournament info */}
                <div style={{ paddingRight: isHovered || isConfirming ? '56px' : '0', transition: 'padding 0.1s' }}>
                  <div style={{
                    fontSize: '0.72rem',
                    fontWeight: '600',
                    color: isSelected ? '#93c5fd' : '#cbd5e1',
                    marginBottom: '2px',
                  }}>
                    {t.date}
                  </div>
                  <div style={{
                    fontSize: '0.65rem',
                    color: '#4a7fb5',
                    marginBottom: '3px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}>
                    {t.game_info}
                  </div>
                  <div style={{ display: 'flex', gap: '8px', fontSize: '0.6rem', color: '#2d4a6e' }}>
                    <span>{t.hand_count} hands</span>
                    <span>·</span>
                    <span style={{ color: '#22c55e' }}>{t.active_hand_count} played</span>
                    {t.vpip > 0 && (
                      <>
                        <span>·</span>
                        <span>VPIP {t.vpip}%</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Delete / confirm buttons — appear on hover */}
                {(isHovered || isConfirming) && (
                  <div style={{
                    position: 'absolute',
                    right: '8px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    display: 'flex',
                    gap: '4px',
                    alignItems: 'center',
                  }}>
                    {isConfirming ? (
                      <>
                        <button
                          onClick={e => handleConfirmDelete(e, t.id)}
                          title="Confirm delete"
                          style={{
                            padding: '2px 7px',
                            borderRadius: '4px',
                            border: '1px solid #ef4444',
                            background: 'rgba(239,68,68,0.2)',
                            color: '#ef4444',
                            fontSize: '0.6rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                          }}
                        >
                          Delete
                        </button>
                        <button
                          onClick={handleCancelDelete}
                          title="Cancel"
                          style={{
                            padding: '2px 6px',
                            borderRadius: '4px',
                            border: '1px solid #334155',
                            background: 'rgba(51,65,85,0.3)',
                            color: '#94a3b8',
                            fontSize: '0.6rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                          }}
                        >
                          ✕
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={e => handleDelete(e, t.id)}
                        title="Delete tournament"
                        style={{
                          padding: '3px 6px',
                          borderRadius: '4px',
                          border: '1px solid #1e3a5f',
                          background: 'rgba(239,68,68,0.05)',
                          color: '#64748b',
                          fontSize: '0.7rem',
                          cursor: 'pointer',
                          lineHeight: 1,
                          transition: 'all 0.1s',
                        }}
                        onMouseOver={e => { e.currentTarget.style.color = '#ef4444'; e.currentTarget.style.borderColor = '#ef4444' }}
                        onMouseOut={e => { e.currentTarget.style.color = '#64748b'; e.currentTarget.style.borderColor = '#1e3a5f' }}
                      >
                        🗑
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      {/* Section: Hands */}
      {tournament && (
        <>
          <div style={{
            padding: '8px 10px 4px 10px',
            fontSize: '0.58rem',
            color: '#4a7fb5',
            fontWeight: '700',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            flexShrink: 0,
          }}>
            Hands — {tournament.date}
          </div>

          <div style={{ flex: 1, overflowY: 'auto' }}>
            {displayHands.length === 0 ? (
              <div style={{ padding: '12px', color: '#2d4a6e', fontSize: '0.75rem' }}>
                No hands with cards
              </div>
            ) : (
              displayHands.map((hand, listIdx) => {
                // Find index in full hands array
                const fullIdx = tournament.hands.findIndex(h => h.hand_id === hand.hand_id)
                const isSelected = fullIdx === handIndex
                const hasAnalysis = hand.analysis_success && hand.analysis_text

                return (
                  <div
                    key={hand.hand_id}
                    onClick={() => onSelectHand(fullIdx)}
                    style={{
                      padding: '7px 10px',
                      cursor: 'pointer',
                      borderLeft: `3px solid ${isSelected ? '#3b82f6' : 'transparent'}`,
                      background: isSelected
                        ? 'rgba(59, 130, 246, 0.08)'
                        : 'transparent',
                      borderBottom: '1px solid #0a1628',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      transition: 'all 0.1s ease',
                    }}
                    onMouseOver={e => {
                      if (!isSelected) e.currentTarget.style.background = 'rgba(255,255,255,0.03)'
                    }}
                    onMouseOut={e => {
                      if (!isSelected) e.currentTarget.style.background = 'transparent'
                    }}
                  >
                    {/* Hand number */}
                    <span style={{
                      fontSize: '0.58rem',
                      color: '#2d4a6e',
                      minWidth: '22px',
                      textAlign: 'right',
                    }}>
                      #{listIdx + 1}
                    </span>

                    {/* Position */}
                    <span style={{
                      fontSize: '0.62rem',
                      fontWeight: '700',
                      color: isSelected ? '#93c5fd' : '#4a7fb5',
                      minWidth: '38px',
                    }}>
                      {hand.hero_position || '?'}
                    </span>

                    {/* Cards */}
                    <div style={{ flex: 1 }}>
                      <CardText cards={hand.hero_cards} />
                    </div>

                    {/* Analysis dot */}
                    {hasAnalysis && (
                      <div style={{
                        width: '5px',
                        height: '5px',
                        borderRadius: '50%',
                        background: '#3b82f6',
                        flexShrink: 0,
                      }} title="Analyzed" />
                    )}

                    {/* Result badge */}
                    <div style={{ flexShrink: 0 }}>
                      <ResultBadge result={hand.hero_result} />
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </>
      )}
    </div>
  )
}
