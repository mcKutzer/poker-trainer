// VillainRangePanel — floating bottom-right panel, non-blocking

import { useState } from 'react'
import { api } from '../api.js'

const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2']
const STREET_NAMES = ['Preflop', 'Flop', 'Turn', 'River']
const CELL = 23  // px per matrix cell

function cellHandKey(i, j) {
  if (i === j) return `${RANKS[i]}${RANKS[i]}`
  if (i < j)  return `${RANKS[i]}${RANKS[j]}s`
  return `${RANKS[j]}${RANKS[i]}o`
}

function weightToColor(weight) {
  if (!weight || weight <= 0) return { bg: '#091527', border: '#0f1f3a' }
  if (weight >= 0.8) return { bg: 'rgba(34,197,94,0.85)',  border: '#16a34a' }
  if (weight >= 0.6) return { bg: 'rgba(132,204,22,0.75)', border: '#65a30d' }
  if (weight >= 0.4) return { bg: 'rgba(234,179,8,0.70)',  border: '#ca8a04' }
  if (weight >= 0.2) return { bg: 'rgba(249,115,22,0.65)', border: '#ea580c' }
  return { bg: 'rgba(239,68,68,0.30)', border: '#991b1b' }
}

function buildActionsSummary(hand, street, actionIndex) {
  const streetNames = ['Preflop', 'Flop', 'Turn', 'River']
  const lists = [
    hand.actions_preflop || [],
    hand.actions_flop    || [],
    hand.actions_turn    || [],
    hand.actions_river   || [],
  ]
  let summary = ''
  for (let s = 0; s <= street; s++) {
    const limit = s === street ? actionIndex : lists[s].length
    const actions = lists[s].slice(0, limit)
    if (!actions.length) continue
    summary += `${streetNames[s]}:\n`
    for (const a of actions) {
      const amt   = a.amount    ? ` ${a.amount.toLocaleString()}`         : ''
      const toAmt = a.to_amount ? ` (to ${a.to_amount.toLocaleString()})` : ''
      summary += `  ${a.player} [${a.position || '?'}]: ${a.action}${amt}${toAmt}\n`
    }
  }
  return summary || 'No actions yet.'
}

function HandMatrix({ hands, setHoveredHand }) {
  return (
    <div style={{ userSelect: 'none' }}>
      {/* Column headers */}
      <div style={{ display: 'flex', marginLeft: `${CELL}px` }}>
        {RANKS.map(r => (
          <div key={r} style={{
            width: `${CELL}px`, textAlign: 'center',
            fontSize: '0.5rem', color: '#4a7fb5', fontWeight: '700', flexShrink: 0,
          }}>{r}</div>
        ))}
      </div>

      {RANKS.map((_, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center' }}>
          {/* Row header */}
          <div style={{
            width: `${CELL}px`, textAlign: 'center',
            fontSize: '0.5rem', color: '#4a7fb5', fontWeight: '700', flexShrink: 0,
          }}>{RANKS[i]}</div>

          {RANKS.map((_, j) => {
            const key = cellHandKey(i, j)
            const weight = hands?.[key] ?? 0
            const { bg, border } = weightToColor(weight)
            return (
              <div
                key={key}
                onMouseEnter={() => setHoveredHand({ key, weight })}
                onMouseLeave={() => setHoveredHand(null)}
                style={{
                  width: `${CELL}px`, height: `${CELL}px`,
                  background: bg, border: `1px solid ${border}`,
                  borderRadius: '1px', flexShrink: 0, cursor: 'default',
                  transition: 'filter 0.1s ease',
                }}
              />
            )
          })}
        </div>
      ))}
    </div>
  )
}

function VillainPicker({ villains, onPick }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '4px 0' }}>
      <div style={{ fontSize: '0.65rem', color: '#64748b', marginBottom: '2px' }}>
        Select villain to analyze:
      </div>
      {villains.map(v => (
        <button key={v.name} onClick={() => onPick(v)} style={{
          background: 'rgba(59,130,246,0.08)', border: '1px solid #1e4a8a',
          borderRadius: '5px', padding: '7px 10px', cursor: 'pointer',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          color: '#e2e8f0',
        }}>
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: '700' }}>{v.name}</div>
            <div style={{ fontSize: '0.58rem', color: '#4a7fb5' }}>{v.position}</div>
          </div>
          <span style={{ fontSize: '0.65rem', color: '#fbbf24', fontWeight: '600' }}>
            {v.chips?.toLocaleString()}
          </span>
        </button>
      ))}
    </div>
  )
}

export default function VillainRangeModal({ hand, street, actionIndex, heroName, positionMap, foldedPlayers, onClose }) {
  const [selectedVillain, setSelectedVillain] = useState(null)
  const [loading, setLoading]       = useState(false)
  const [result, setResult]         = useState(null)
  const [error, setError]           = useState(null)
  const [hoveredHand, setHoveredHand] = useState(null)
  const [equity, setEquity]         = useState(null)
  const [equityLoading, setEquityLoading] = useState(false)

  const villains = (hand.players || [])
    .filter(p => p.name !== heroName && !foldedPlayers.has(p.name))
    .map(p => ({ ...p, position: positionMap[p.seat] || '?' }))

  const handlePick = async (villain) => {
    setSelectedVillain(villain)
    setLoading(true)
    setError(null)
    setResult(null)

    const board = []
    if (hand.board_flop?.length) board.push(...hand.board_flop)
    if (street >= 2 && hand.board_turn)  board.push(hand.board_turn)
    if (street >= 3 && hand.board_river) board.push(hand.board_river)

    try {
      const data = await api.analyzeVillainRange({
        villain_name:     villain.name,
        villain_position: villain.position,
        villain_chips:    villain.chips,
        hero_cards:       hand.hero_cards || [],
        hero_position:    hand.hero_position || '?',
        board_cards:      board,
        street_name:      STREET_NAMES[street],
        actions_summary:  buildActionsSummary(hand, street, actionIndex),
        small_blind:      hand.small_blind,
        big_blind:        hand.big_blind,
        ante:             hand.ante || 0,
        pot_total:        hand.pot_total || 0,
      })
      if (data.error) {
        setError(data.error)
      } else {
        setResult(data)
        // Kick off equity calculation
        setEquity(null)
        setEquityLoading(true)
        const board = []
        if (hand.board_flop?.length) board.push(...hand.board_flop)
        if (street >= 2 && hand.board_turn)  board.push(hand.board_turn)
        if (street >= 3 && hand.board_river) board.push(hand.board_river)
        api.calculateEquity({
          hero_cards:    hand.hero_cards || [],
          board_cards:   board,
          villain_range: data.hands || {},
        }).then(eq => setEquity(eq)).catch(() => {}).finally(() => setEquityLoading(false))
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  // Auto-pick single villain
  if (villains.length === 1 && !selectedVillain && !loading && !result && !error) {
    handlePick(villains[0])
  }

  // Matrix width: 13 cells + 1 header col
  const matrixW = CELL * 14

  return (
    <div style={{
      position: 'fixed',
      bottom: '80px',   // above the HandReplay bar
      right: '380px',   // left of the coaching panel
      zIndex: 50,
      width: `${matrixW + 24}px`,
      background: 'rgba(8,16,30,0.97)',
      border: '1px solid #1e3a5f',
      borderRadius: '10px',
      boxShadow: '0 8px 32px rgba(0,0,0,0.8)',
      backdropFilter: 'blur(8px)',
      overflow: 'hidden',
    }}>
      {/* Header */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        padding: '8px 12px',
        borderBottom: '1px solid #1e3a5f',
        background: 'rgba(168,85,247,0.08)',
      }}>
        <div>
          <span style={{ fontSize: '0.7rem', fontWeight: '800', color: '#c4b5fd', letterSpacing: '0.04em' }}>
            Villain Range
          </span>
          {selectedVillain && (
            <span style={{ fontSize: '0.58rem', color: '#4a7fb5', marginLeft: '6px' }}>
              {selectedVillain.name} · {selectedVillain.position}
            </span>
          )}
        </div>
        <button onClick={onClose} style={{
          background: 'none', border: 'none', cursor: 'pointer',
          color: '#4a7fb5', fontSize: '0.9rem', lineHeight: 1, padding: '2px 4px',
        }}>✕</button>
      </div>

      {/* Body */}
      <div style={{ padding: '10px 12px' }}>

        {/* Villain picker */}
        {!selectedVillain && !loading && villains.length > 1 && (
          <VillainPicker villains={villains} onPick={handlePick} />
        )}

        {villains.length === 0 && (
          <div style={{ fontSize: '0.7rem', color: '#4a7fb5', padding: '10px 0', textAlign: 'center' }}>
            No active villains.
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: '10px', padding: '14px 0',
          }}>
            <div style={{
              width: '18px', height: '18px', borderRadius: '50%', flexShrink: 0,
              border: '2px solid #1e3a5f', borderTop: '2px solid #a855f7',
              animation: 'spin 0.8s linear infinite',
            }} />
            <span style={{ fontSize: '0.68rem', color: '#4a7fb5' }}>
              Analyzing {selectedVillain?.name}'s range…
            </span>
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          </div>
        )}

        {/* Error */}
        {error && (
          <div style={{
            fontSize: '0.65rem', color: '#fca5a5', padding: '8px',
            background: 'rgba(239,68,68,0.1)', borderRadius: '5px',
          }}>
            {error}
          </div>
        )}

        {/* Result */}
        {result && !loading && (
          <>
            {/* Equity bar */}
            {(equityLoading || equity) && (
              <div style={{ marginBottom: '10px' }}>
                <div style={{
                  display: 'flex', justifyContent: 'space-between',
                  alignItems: 'center', marginBottom: '4px',
                }}>
                  <span style={{ fontSize: '0.6rem', fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Your Equity vs Range
                  </span>
                  {equityLoading && (
                    <span style={{ fontSize: '0.55rem', color: '#4a7fb5' }}>calculating…</span>
                  )}
                  {equity && !equityLoading && (
                    <span style={{
                      fontSize: '0.75rem', fontWeight: '800',
                      color: equity.equity >= 50 ? '#22c55e' : equity.equity >= 35 ? '#f59e0b' : '#ef4444',
                    }}>
                      {equity.equity}%
                    </span>
                  )}
                </div>

                {/* Segmented bar */}
                {equity && !equityLoading ? (
                  <div style={{
                    height: '18px', borderRadius: '4px', overflow: 'hidden',
                    display: 'flex', border: '1px solid #1e3a5f',
                  }}>
                    {equity.win > 0 && (
                      <div style={{
                        width: `${equity.win}%`, background: '#16a34a',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '0.5rem', fontWeight: '800', color: '#fff',
                        minWidth: equity.win > 8 ? undefined : '0',
                        overflow: 'hidden',
                      }}>
                        {equity.win > 8 ? `${equity.win}%` : ''}
                      </div>
                    )}
                    {equity.tie > 0 && (
                      <div style={{
                        width: `${equity.tie}%`, background: '#475569',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '0.5rem', fontWeight: '800', color: '#fff',
                        overflow: 'hidden',
                      }}>
                        {equity.tie > 6 ? `${equity.tie}%` : ''}
                      </div>
                    )}
                    {equity.lose > 0 && (
                      <div style={{
                        width: `${equity.lose}%`, background: '#b91c1c',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '0.5rem', fontWeight: '800', color: '#fff',
                        overflow: 'hidden',
                      }}>
                        {equity.lose > 8 ? `${equity.lose}%` : ''}
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{
                    height: '18px', borderRadius: '4px', background: '#0f1f3a',
                    border: '1px solid #1e3a5f', overflow: 'hidden', position: 'relative',
                  }}>
                    <div style={{
                      position: 'absolute', top: 0, left: '-100%',
                      width: '60%', height: '100%',
                      background: 'linear-gradient(90deg, transparent, rgba(168,85,247,0.3), transparent)',
                      animation: 'shimmer 1.2s infinite',
                    }} />
                    <style>{`@keyframes shimmer { to { left: 150%; } }`}</style>
                  </div>
                )}

                {/* Labels */}
                {equity && !equityLoading && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '3px' }}>
                    <span style={{ fontSize: '0.52rem', color: '#16a34a' }}>Win {equity.win}%</span>
                    <span style={{ fontSize: '0.52rem', color: '#64748b' }}>Tie {equity.tie}%</span>
                    <span style={{ fontSize: '0.52rem', color: '#ef4444' }}>Lose {equity.lose}%</span>
                  </div>
                )}
              </div>
            )}

            {/* Hover tooltip row */}
            <div style={{
              height: '18px', marginBottom: '5px',
              display: 'flex', alignItems: 'center', gap: '6px',
            }}>
              {hoveredHand ? (
                <>
                  <span style={{ fontSize: '0.68rem', fontWeight: '700', color: '#e2e8f0' }}>
                    {hoveredHand.key}
                  </span>
                  <span style={{ fontSize: '0.6rem', color: '#a855f7' }}>
                    {(hoveredHand.weight * 100).toFixed(0)}% likely
                  </span>
                </>
              ) : (
                <span style={{ fontSize: '0.58rem', color: '#334155' }}>Hover a cell</span>
              )}
            </div>

            {/* Matrix */}
            <HandMatrix hands={result.hands} setHoveredHand={setHoveredHand} />

            {/* Legend — compact inline */}
            <div style={{ display: 'flex', gap: '6px', marginTop: '8px', flexWrap: 'wrap' }}>
              {[
                ['≥80%', 'rgba(34,197,94,0.85)'],
                ['60%',  'rgba(132,204,22,0.75)'],
                ['40%',  'rgba(234,179,8,0.70)'],
                ['20%',  'rgba(249,115,22,0.65)'],
                ['<20%', 'rgba(239,68,68,0.30)'],
                ['0%',   '#091527'],
              ].map(([label, color]) => (
                <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                  <div style={{
                    width: '9px', height: '9px', borderRadius: '1px',
                    background: color, border: '1px solid rgba(255,255,255,0.1)',
                  }} />
                  <span style={{ fontSize: '0.5rem', color: '#475569' }}>{label}</span>
                </div>
              ))}
            </div>

            {/* Reasoning */}
            {result.reasoning && (
              <div style={{
                marginTop: '8px', paddingTop: '8px',
                borderTop: '1px solid #1e3a5f',
                fontSize: '0.62rem', color: '#94a3b8', lineHeight: '1.5',
              }}>
                <span style={{ color: '#a855f7', fontWeight: '700' }}>Coach: </span>
                {result.reasoning}
              </div>
            )}

            {/* Switch villain */}
            {villains.length > 1 && (
              <button
                onClick={() => { setSelectedVillain(null); setResult(null); setError(null); setEquity(null) }}
                style={{
                  marginTop: '8px', background: 'none', border: '1px solid #1e3a5f',
                  borderRadius: '4px', padding: '4px 10px',
                  color: '#4a7fb5', fontSize: '0.6rem', cursor: 'pointer',
                }}
              >
                ← Switch villain
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
