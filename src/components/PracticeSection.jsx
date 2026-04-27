import { useState, useEffect, useRef } from 'react'
import { Card } from './Card.jsx'
import { api } from '../api.js'

// ── Seat position calculator ─────────────────────────────────────────────────
// Hero (index 0) sits at the bottom center, others go clockwise
function seatPos(i, total) {
  const rx = 270, ry = 110, cx = 330, cy = 150
  const angle = Math.PI / 2 + (2 * Math.PI * i) / total
  return { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) }
}

const POSITION_COLORS = {
  BTN: '#f59e0b', SB: '#3b82f6', BB: '#8b5cf6',
  UTG: '#ef4444', 'UTG+1': '#f97316', 'UTG+2': '#fb923c',
  HJ: '#22c55e', LJ: '#16a34a', CO: '#06b6d4', 'BTN/SB': '#f59e0b',
}

const DIFFICULTY_COLORS = {
  easy: '#22c55e', medium: '#3b82f6', hard: '#f59e0b', pro: '#ef4444',
}

const ACTION_COLORS = {
  fold: '#6b7280', check: '#94a3b8', call: '#3b82f6',
  bet: '#22c55e', raise: '#f59e0b',
}

// ── Sub-components ────────────────────────────────────────────────────────────

function PracticeSeat({ player, gameState, style }) {
  const isToAct = player.is_to_act
  const isFolded = player.status === 'folded'
  const isAllIn = player.status === 'all_in'
  const isHero = player.is_hero
  const isWinner = gameState?.hand_result?.winners?.includes(player.name)
  const posColor = POSITION_COLORS[player.position] || '#4a7fb5'
  const showCards = isHero || gameState?.status === 'hand_over'

  return (
    <div style={{
      position: 'absolute',
      transform: 'translate(-50%, -50%)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '2px',
      zIndex: 5,
      opacity: isFolded ? 0.4 : 1,
      transition: 'opacity 0.3s',
      ...style,
    }}>
      {/* Cards */}
      {!isFolded && player.hand && player.hand.length === 2 && (
        <div style={{ position: 'relative' }}>
          <div style={{ display: 'flex', gap: '3px' }}>
            {player.hand.map((c, i) => (
              <Card key={i} card={c} faceDown={c === '??' || (!showCards)} size={isHero ? 'md' : 'sm'} />
            ))}
          </div>
          {isWinner && (
            <div style={{
              position: 'absolute', inset: '-3px', borderRadius: '6px',
              border: '2px solid #22c55e',
              boxShadow: '0 0 12px rgba(34,197,94,0.6)',
              pointerEvents: 'none',
            }} />
          )}
        </div>
      )}

      {/* Seat info box */}
      <div style={{
        background: 'rgba(8,18,36,0.92)',
        border: `1.5px solid ${isToAct ? '#a855f7' : isHero ? '#1e4a8a' : '#1e3a5f'}`,
        boxShadow: isToAct ? '0 0 12px rgba(168,85,247,0.5)' : '0 2px 6px rgba(0,0,0,0.5)',
        borderRadius: '6px',
        padding: '3px 8px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '1px',
        minWidth: '90px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {player.is_dealer && (
            <span style={{
              background: '#f59e0b', color: '#000', fontSize: '0.55rem',
              fontWeight: '800', padding: '1px 4px', borderRadius: '50%',
              lineHeight: 1.4,
            }}>D</span>
          )}
          {player.position && (
            <span style={{
              background: posColor, color: '#000', fontSize: '0.6rem',
              fontWeight: '800', padding: '1px 5px', borderRadius: '3px',
            }}>{player.position}</span>
          )}
          {isAllIn && (
            <span style={{
              background: '#dc2626', color: '#fff', fontSize: '0.55rem',
              fontWeight: '700', padding: '1px 4px', borderRadius: '3px',
            }}>ALL-IN</span>
          )}
        </div>
        <div style={{
          fontSize: isHero ? '0.78rem' : '0.68rem',
          fontWeight: isHero ? '700' : '500',
          color: isHero ? '#93c5fd' : '#cbd5e1',
          whiteSpace: 'nowrap',
        }}>{player.name}</div>
        <div style={{ fontSize: '0.72rem', fontWeight: '600', color: '#fbbf24' }}>
          {player.chips.toLocaleString()}
        </div>
      </div>

      {/* Current bet chip */}
      {player.bet > 0 && (
        <div style={{
          background: '#1e3a5f', border: '1px solid #3b82f6',
          borderRadius: '12px', padding: '2px 8px',
          fontSize: '0.65rem', fontWeight: '700', color: '#60a5fa',
        }}>{player.bet.toLocaleString()}</div>
      )}

      {/* Thinking indicator */}
      {isToAct && !isHero && (
        <div style={{ fontSize: '0.7rem', color: '#a78bfa', fontWeight: '600' }}>
          thinking…
        </div>
      )}
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function PracticeSection({ onBack }) {
  const [gameState, setGameState] = useState(null)
  const [numPlayers, setNumPlayers] = useState(6)
  const [difficulty, setDifficulty] = useState('medium')
  const [raiseAmount, setRaiseAmount] = useState(40)
  const [isActing, setIsActing] = useState(false)
  const aiTimerRef = useRef(null)

  // Auto-advance AI turns
  useEffect(() => {
    if (!gameState || gameState.status !== 'ai_thinking') return
    aiTimerRef.current = setTimeout(async () => {
      try {
        const state = await api.practiceAdvanceAI()
        setGameState(state)
        if (state.min_raise) setRaiseAmount(state.min_raise)
      } catch (e) { console.error(e) }
    }, 500)
    return () => clearTimeout(aiTimerRef.current)
  }, [gameState])

  const startGame = async () => {
    try {
      const state = await api.newPracticeGame(numPlayers, difficulty)
      setGameState(state)
      setRaiseAmount(state.min_raise || 40)
    } catch (e) { console.error(e) }
  }

  const doAction = async (action) => {
    if (isActing) return
    setIsActing(true)
    try {
      const state = await api.practiceAction(action, action === 'raise' ? raiseAmount : 0)
      setGameState(state)
      if (state.min_raise) setRaiseAmount(state.min_raise)
    } catch (e) { console.error(e) }
    setIsActing(false)
  }

  const nextHand = async () => {
    try {
      const state = await api.practiceNextHand()
      setGameState(state)
      setRaiseAmount(state.min_raise || 40)
    } catch (e) { console.error(e) }
  }

  // ── Setup screen ────────────────────────────────────────────────────────────
  if (!gameState) {
    return (
      <div style={{
        minHeight: '100vh', background: '#0a1628',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', padding: '40px 20px',
      }}>
        <button onClick={onBack} style={{
          position: 'absolute', top: '20px', left: '20px',
          background: 'transparent', border: '1px solid #1e3a5f',
          color: '#4a7fb5', padding: '8px 16px', borderRadius: '8px',
          cursor: 'pointer', fontSize: '0.85rem',
        }}>← Back</button>

        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <div style={{ fontSize: '2.5rem', marginBottom: '8px' }}>🎯</div>
          <h1 style={{ margin: 0, fontSize: '2rem', fontWeight: '800', color: '#e2e8f0' }}>
            Practice Mode
          </h1>
          <p style={{ margin: '8px 0 0', color: '#4a7fb5' }}>
            Play against AI opponents and sharpen your game
          </p>
        </div>

        <div style={{
          background: '#0d1f38', border: '1px solid #1e3a5f',
          borderRadius: '16px', padding: '36px 40px', width: '420px',
          display: 'flex', flexDirection: 'column', gap: '28px',
        }}>
          {/* Table size */}
          <div>
            <div style={{ color: '#94a3b8', fontSize: '0.8rem', fontWeight: '600',
              letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: '10px' }}>
              Table Size
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              {[6, 8, 9].map(n => (
                <button key={n} onClick={() => setNumPlayers(n)} style={{
                  flex: 1, padding: '12px', borderRadius: '10px',
                  border: `1.5px solid ${numPlayers === n ? '#3b82f6' : '#1e3a5f'}`,
                  background: numPlayers === n ? 'rgba(59,130,246,0.15)' : 'transparent',
                  color: numPlayers === n ? '#60a5fa' : '#94a3b8',
                  cursor: 'pointer', fontWeight: '700', fontSize: '1rem',
                  transition: 'all 0.15s',
                }}>
                  {n}-max
                </button>
              ))}
            </div>
          </div>

          {/* Difficulty */}
          <div>
            <div style={{ color: '#94a3b8', fontSize: '0.8rem', fontWeight: '600',
              letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: '10px' }}>
              AI Difficulty
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {['easy', 'medium', 'hard', 'pro'].map(d => {
                const col = DIFFICULTY_COLORS[d]
                const active = difficulty === d
                return (
                  <button key={d} onClick={() => setDifficulty(d)} style={{
                    flex: 1, minWidth: '80px', padding: '10px',
                    borderRadius: '10px',
                    border: `1.5px solid ${active ? col : '#1e3a5f'}`,
                    background: active ? col + '20' : 'transparent',
                    color: active ? col : '#94a3b8',
                    cursor: 'pointer', fontWeight: '700',
                    textTransform: 'capitalize', transition: 'all 0.15s',
                  }}>
                    {d}
                  </button>
                )
              })}
            </div>
            <div style={{ color: '#4a7fb5', fontSize: '0.75rem', marginTop: '8px' }}>
              {difficulty === 'easy' && 'Tight passive bots — good for beginners'}
              {difficulty === 'medium' && 'Standard TAG play — most players'}
              {difficulty === 'hard' && 'Aggressive, solid ranges — challenging'}
              {difficulty === 'pro' && 'LAG play with wide 3-bet range — very tough'}
            </div>
          </div>

          <button onClick={startGame} style={{
            padding: '16px', borderRadius: '12px',
            background: 'linear-gradient(135deg, #166534, #15803d)',
            border: '1px solid #22c55e40',
            color: '#fff', fontWeight: '800', fontSize: '1.1rem',
            cursor: 'pointer', letterSpacing: '0.02em',
            boxShadow: '0 4px 15px rgba(34,197,94,0.2)',
            transition: 'all 0.15s',
          }}>
            Deal Cards ♠
          </button>
        </div>
      </div>
    )
  }

  // ── Game screen ─────────────────────────────────────────────────────────────
  const { players, community, pot, street, status, available_actions,
          call_amount, min_raise, max_raise, action_log, hand_result,
          big_blind, hand_num } = gameState
  const isHeroTurn = status === 'hero_turn'
  const isHandOver = status === 'hand_over'
  const diffColor = DIFFICULTY_COLORS[gameState.difficulty] || '#4a7fb5'
  const n = players.length

  const potPresets = [
    { label: `2.5x`, amount: Math.round(big_blind * 2.5) },
    { label: `½ Pot`, amount: Math.max(Math.round(pot * 0.5), min_raise) },
    { label: `Pot`, amount: Math.max(pot, min_raise) },
    { label: `All-in`, amount: max_raise },
  ]

  return (
    <div style={{
      height: '100vh', background: '#0a1628',
      display: 'flex', flexDirection: 'column', overflow: 'hidden',
    }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: '12px',
        padding: '10px 20px', borderBottom: '1px solid #1e3a5f',
        background: '#0d1f38', flexShrink: 0,
      }}>
        <button onClick={onBack} style={{
          background: 'transparent', border: '1px solid #1e3a5f',
          color: '#4a7fb5', padding: '6px 14px', borderRadius: '6px',
          cursor: 'pointer', fontSize: '0.8rem',
        }}>← Back</button>

        <span style={{ fontSize: '1.1rem' }}>🎯</span>
        <span style={{ fontWeight: '700', color: '#e2e8f0', fontSize: '1rem' }}>
          Practice Mode
        </span>
        <span style={{ color: '#4a7fb5', fontSize: '0.8rem' }}>
          Hand #{hand_num}
        </span>

        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{
            background: diffColor + '20', border: `1px solid ${diffColor}50`,
            color: diffColor, padding: '4px 12px', borderRadius: '20px',
            fontSize: '0.75rem', fontWeight: '700', textTransform: 'capitalize',
          }}>{gameState.difficulty}</span>
          <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>
            Blinds {big_blind / 2}/{big_blind}
          </span>
          <button onClick={() => setGameState(null)} style={{
            background: 'transparent', border: '1px solid #1e3a5f',
            color: '#4a7fb5', padding: '6px 14px', borderRadius: '6px',
            cursor: 'pointer', fontSize: '0.8rem',
          }}>New Game</button>
        </div>
      </div>

      {/* Main area */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

        {/* Left sidebar */}
        <div style={{
          width: '260px', flexShrink: 0, borderRight: '1px solid #1e3a5f',
          background: '#0d1f38', overflowY: 'auto', padding: '16px',
          display: 'flex', flexDirection: 'column', gap: '16px',
        }}>

          {/* Street indicator */}
          <div style={{
            background: '#0a1628', borderRadius: '8px', padding: '10px 14px',
            border: '1px solid #1e3a5f',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: '#94a3b8', fontSize: '0.75rem', textTransform: 'uppercase',
                fontWeight: '600', letterSpacing: '0.05em' }}>
                {street === 'showdown' ? 'Showdown' : street}
              </span>
              <span style={{
                background: '#1e3a5f', color: '#60a5fa',
                padding: '2px 10px', borderRadius: '20px', fontSize: '0.75rem', fontWeight: '700',
              }}>Pot: {pot.toLocaleString()}</span>
            </div>
          </div>

          {/* Hand result */}
          {isHandOver && hand_result && (
            <div style={{
              background: 'rgba(34,197,94,0.08)',
              border: '1px solid rgba(34,197,94,0.3)',
              borderRadius: '10px', padding: '14px',
            }}>
              <div style={{ color: '#22c55e', fontWeight: '700', fontSize: '0.9rem', marginBottom: '6px' }}>
                🏆 {hand_result.winners.join(', ')} wins {hand_result.pot.toLocaleString()}
              </div>
              {Object.entries(hand_result.hands || {}).map(([name, desc]) => (
                <div key={name} style={{ color: '#94a3b8', fontSize: '0.75rem' }}>
                  {name}: {desc}
                </div>
              ))}
            </div>
          )}

          {/* Action log */}
          <div>
            <div style={{ color: '#4a7fb5', fontSize: '0.7rem', fontWeight: '600',
              textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
              Action Log
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {action_log.length === 0 ? (
                <div style={{ color: '#1e3a5f', fontSize: '0.75rem' }}>No actions yet</div>
              ) : (
                [...action_log].reverse().map((a, i) => (
                  <div key={i} style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    padding: '4px 8px', borderRadius: '6px',
                    background: i === 0 ? 'rgba(59,130,246,0.08)' : 'transparent',
                  }}>
                    <span style={{ color: '#94a3b8', fontSize: '0.75rem', fontWeight: '500' }}>
                      {a.player.replace('MC Kutzer', 'Hero')}
                    </span>
                    <span style={{
                      color: ACTION_COLORS[a.action] || '#94a3b8',
                      fontSize: '0.75rem', fontWeight: '700',
                    }}>
                      {a.action}{a.amount > 0 ? ` ${a.amount.toLocaleString()}` : ''}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Player stacks */}
          <div>
            <div style={{ color: '#4a7fb5', fontSize: '0.7rem', fontWeight: '600',
              textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
              Stacks
            </div>
            {players.map(p => (
              <div key={p.index} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '4px 8px', borderRadius: '6px',
                background: p.is_hero ? 'rgba(59,130,246,0.06)' : 'transparent',
                opacity: p.status === 'folded' ? 0.45 : 1,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ color: p.is_hero ? '#93c5fd' : '#94a3b8',
                    fontSize: '0.75rem', fontWeight: p.is_hero ? '700' : '400' }}>
                    {p.name}
                  </span>
                  {p.status === 'folded' && (
                    <span style={{ color: '#4a7fb5', fontSize: '0.65rem' }}>folded</span>
                  )}
                </div>
                <span style={{ color: '#fbbf24', fontSize: '0.78rem', fontWeight: '600' }}>
                  {p.chips.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Center: table + controls */}
        <div style={{
          flex: 1, display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          padding: '20px', gap: '16px',
        }}>

          {/* Poker table */}
          <div style={{
            position: 'relative',
            width: '660px', height: '320px',
            flexShrink: 0,
          }}>
            {/* Table felt */}
            <div style={{
              position: 'absolute', inset: '0',
              borderRadius: '160px',
              background: 'radial-gradient(ellipse at 50% 40%, #1a5c2e 0%, #0f3d1e 60%, #0a2d15 100%)',
              border: '8px solid #3d1f08',
              boxShadow: '0 0 0 4px #2d1506, 0 8px 40px rgba(0,0,0,0.8), inset 0 2px 20px rgba(0,0,0,0.4)',
            }} />

            {/* Pot display */}
            {pot > 0 && (
              <div style={{
                position: 'absolute', left: '50%', top: '38%',
                transform: 'translate(-50%, -50%)',
                zIndex: 3,
                background: 'rgba(8,18,36,0.85)',
                border: '1px solid #1e4a8a',
                borderRadius: '20px', padding: '4px 14px',
                color: '#fbbf24', fontSize: '0.85rem', fontWeight: '700',
                whiteSpace: 'nowrap',
              }}>
                Pot: {pot.toLocaleString()}
              </div>
            )}

            {/* Community cards */}
            {community.length > 0 && (
              <div style={{
                position: 'absolute', left: '50%', top: '58%',
                transform: 'translate(-50%, -50%)',
                display: 'flex', gap: '6px', zIndex: 3,
              }}>
                {community.map((c, i) => (
                  <Card key={i} card={c} size="md" />
                ))}
              </div>
            )}

            {/* Street label in center when no community */}
            {community.length === 0 && (
              <div style={{
                position: 'absolute', left: '50%', top: '50%',
                transform: 'translate(-50%, -50%)',
                color: 'rgba(255,255,255,0.12)', fontSize: '1.2rem',
                fontWeight: '700', letterSpacing: '0.1em', textTransform: 'uppercase',
                zIndex: 2,
              }}>PREFLOP</div>
            )}

            {/* Player seats */}
            {players.map((player, i) => {
              const pos = seatPos(i, n)
              return (
                <PracticeSeat
                  key={i}
                  player={player}
                  gameState={gameState}
                  style={{ left: pos.x, top: pos.y }}
                />
              )
            })}
          </div>

          {/* Action controls */}
          <div style={{
            width: '660px', display: 'flex', flexDirection: 'column', gap: '12px',
          }}>
            {isHandOver ? (
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <button onClick={nextHand} style={{
                  padding: '14px 48px', borderRadius: '12px',
                  background: 'linear-gradient(135deg, #166534, #15803d)',
                  border: '1px solid #22c55e50',
                  color: '#fff', fontWeight: '800', fontSize: '1rem',
                  cursor: 'pointer', letterSpacing: '0.02em',
                  boxShadow: '0 4px 15px rgba(34,197,94,0.25)',
                }}>
                  Next Hand ▶
                </button>
              </div>
            ) : isHeroTurn ? (
              <>
                {/* Raise slider */}
                {available_actions.includes('raise') && (
                  <div style={{
                    background: '#0d1f38', border: '1px solid #1e3a5f',
                    borderRadius: '10px', padding: '12px 16px',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between',
                      alignItems: 'center', marginBottom: '8px' }}>
                      <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>Raise to</span>
                      <span style={{ color: '#fbbf24', fontWeight: '700', fontSize: '0.9rem' }}>
                        {raiseAmount.toLocaleString()}
                        <span style={{ color: '#4a7fb5', fontSize: '0.7rem', marginLeft: '4px' }}>
                          ({(raiseAmount / big_blind).toFixed(1)}bb)
                        </span>
                      </span>
                    </div>
                    <input type="range"
                      min={min_raise} max={max_raise}
                      step={big_blind}
                      value={raiseAmount}
                      onChange={e => setRaiseAmount(+e.target.value)}
                      style={{ width: '100%', accentColor: '#22c55e' }}
                    />
                    <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
                      {potPresets.map(preset => (
                        <button key={preset.label}
                          onClick={() => setRaiseAmount(Math.min(Math.max(preset.amount, min_raise), max_raise))}
                          style={{
                            flex: 1, padding: '5px', borderRadius: '6px',
                            background: 'transparent', border: '1px solid #1e3a5f',
                            color: '#94a3b8', fontSize: '0.7rem', cursor: 'pointer',
                            transition: 'all 0.1s',
                          }}
                          onMouseEnter={e => { e.target.style.borderColor = '#3b82f6'; e.target.style.color = '#60a5fa' }}
                          onMouseLeave={e => { e.target.style.borderColor = '#1e3a5f'; e.target.style.color = '#94a3b8' }}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Action buttons */}
                <div style={{ display: 'flex', gap: '10px' }}>
                  {available_actions.includes('fold') && (
                    <button onClick={() => doAction('fold')} disabled={isActing} style={{
                      flex: 1, padding: '14px', borderRadius: '10px',
                      background: 'rgba(220,38,38,0.1)',
                      border: '1.5px solid rgba(220,38,38,0.4)',
                      color: '#fca5a5', fontWeight: '700', fontSize: '1rem',
                      cursor: 'pointer', transition: 'all 0.15s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'rgba(220,38,38,0.2)' }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'rgba(220,38,38,0.1)' }}
                    >Fold</button>
                  )}
                  {available_actions.includes('check') && (
                    <button onClick={() => doAction('check')} disabled={isActing} style={{
                      flex: 2, padding: '14px', borderRadius: '10px',
                      background: 'rgba(59,130,246,0.1)',
                      border: '1.5px solid rgba(59,130,246,0.4)',
                      color: '#93c5fd', fontWeight: '700', fontSize: '1rem',
                      cursor: 'pointer', transition: 'all 0.15s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'rgba(59,130,246,0.2)' }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'rgba(59,130,246,0.1)' }}
                    >Check</button>
                  )}
                  {available_actions.includes('call') && (
                    <button onClick={() => doAction('call')} disabled={isActing} style={{
                      flex: 2, padding: '14px', borderRadius: '10px',
                      background: 'rgba(59,130,246,0.1)',
                      border: '1.5px solid rgba(59,130,246,0.4)',
                      color: '#93c5fd', fontWeight: '700', fontSize: '1rem',
                      cursor: 'pointer', transition: 'all 0.15s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'rgba(59,130,246,0.2)' }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'rgba(59,130,246,0.1)' }}
                    >Call {call_amount.toLocaleString()}</button>
                  )}
                  {available_actions.includes('raise') && (
                    <button onClick={() => doAction('raise')} disabled={isActing} style={{
                      flex: 2, padding: '14px', borderRadius: '10px',
                      background: 'rgba(34,197,94,0.12)',
                      border: '1.5px solid rgba(34,197,94,0.4)',
                      color: '#86efac', fontWeight: '700', fontSize: '1rem',
                      cursor: 'pointer', transition: 'all 0.15s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'rgba(34,197,94,0.22)' }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'rgba(34,197,94,0.12)' }}
                    >
                      {call_amount === 0 ? 'Bet' : 'Raise'} to {raiseAmount.toLocaleString()}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div style={{
                textAlign: 'center', color: '#4a7fb5',
                fontSize: '0.85rem', padding: '10px',
              }}>
                {status === 'ai_thinking' ? '⏳ AI is thinking…' : ''}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
