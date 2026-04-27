// QuizTable — static poker table visual for quiz scenarios
// Reuses the same oval table + Card aesthetic as PokerTable
import { Card, CardGroup } from './Card.jsx'

const TABLE_W = 660
const TABLE_H = 310

function calcSeatPos(index, total) {
  const heroAngle = 270
  const step = 360 / total
  const angle = ((heroAngle + step * index) * Math.PI) / 180
  const rx = (TABLE_W / 2) * 1.06
  const ry = (TABLE_H / 2) * 1.0
  return {
    x: TABLE_W / 2 + rx * Math.cos(angle),
    y: TABLE_H / 2 + ry * Math.sin(angle),
  }
}

function getPositionLabels(n) {
  if (n === 2) return ['BTN/SB', 'BB']
  if (n === 3) return ['BTN', 'SB', 'BB']
  if (n === 4) return ['BTN', 'SB', 'BB', 'UTG']
  if (n === 5) return ['BTN', 'SB', 'BB', 'UTG', 'CO']
  if (n === 6) return ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO']
  if (n === 7) return ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'HJ', 'CO']
  if (n === 8) return ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'HJ', 'CO']
  return ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO']
}

function PlayerDot({ x, y, label, isHero, isActive, stackBb }) {
  return (
    <div style={{
      position: 'absolute',
      left: `${x}px`,
      top: `${y}px`,
      transform: 'translate(-50%, -50%)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '3px',
    }}>
      <div style={{
        width: isHero ? '38px' : '30px',
        height: isHero ? '38px' : '30px',
        borderRadius: '50%',
        background: isHero
          ? 'radial-gradient(circle at 35% 35%, #3b82f6, #1d4ed8)'
          : isActive
          ? 'radial-gradient(circle at 35% 35%, #f59e0b, #b45309)'
          : 'radial-gradient(circle at 35% 35%, #1e3a5f, #0d1f38)',
        border: `2px solid ${isHero ? '#60a5fa' : isActive ? '#fbbf24' : '#2d4a6e'}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '0.55rem',
        fontWeight: '700',
        color: '#fff',
        boxShadow: isHero ? '0 0 12px rgba(59,130,246,0.5)' : 'none',
      }}>
        {isHero ? 'YOU' : label.substring(0, 3)}
      </div>
      <div style={{
        fontSize: '0.6rem',
        fontWeight: '700',
        color: isHero ? '#60a5fa' : '#4a7fb5',
        background: '#0a1628',
        padding: '1px 4px',
        borderRadius: '3px',
        whiteSpace: 'nowrap',
      }}>
        {label}{stackBb ? ` · ${stackBb}bb` : ''}
      </div>
    </div>
  )
}

export default function QuizTable({ question }) {
  if (!question) return null

  const {
    hero_cards = [],
    board_flop = null,
    board_turn = null,
    board_river = null,
    num_players = 6,
    position = 'BTN',
    pot = 0,
    effective_stack_bb = 0,
    villain_line = null,
    street = 'preflop',
  } = question

  // Build seat order: hero at index 0 (bottom), rest clockwise
  const allLabels = getPositionLabels(num_players)
  const heroIdx = allLabels.indexOf(position)
  const orderedLabels = heroIdx >= 0
    ? [...allLabels.slice(heroIdx), ...allLabels.slice(0, heroIdx)]
    : allLabels

  // Board cards to show
  const boardCards = [
    ...(board_flop || []),
    ...(board_turn ? [board_turn] : []),
    ...(board_river ? [board_river] : []),
  ]

  return (
    <div style={{
      position: 'relative',
      width: `${TABLE_W}px`,
      height: `${TABLE_H}px`,
      flexShrink: 0,
      margin: '0 auto',
    }}>
      {/* Table felt */}
      <div style={{
        position: 'absolute',
        left: '8%', right: '8%',
        top: '10%', bottom: '10%',
        borderRadius: '50%',
        background: 'radial-gradient(ellipse at center, #1a5c38 0%, #14532d 50%, #0f3d22 100%)',
        border: '6px solid #92400e',
        boxShadow: '0 0 0 3px #78350f, 0 8px 32px rgba(0,0,0,0.7), inset 0 2px 12px rgba(0,0,0,0.4)',
      }} />

      {/* Player seats */}
      {orderedLabels.map((label, i) => {
        const pos = calcSeatPos(i, num_players)
        return (
          <PlayerDot
            key={i}
            x={pos.x} y={pos.y}
            label={label}
            isHero={i === 0}
            isActive={i === 1 && villain_line}
            stackBb={i === 0 ? effective_stack_bb : null}
          />
        )
      })}

      {/* Villain action badge */}
      {villain_line && (
        <div style={{
          position: 'absolute',
          left: '50%',
          top: '18%',
          transform: 'translateX(-50%)',
          background: 'rgba(245, 158, 11, 0.15)',
          border: '1px solid #b45309',
          borderRadius: '6px',
          padding: '3px 10px',
          fontSize: '0.7rem',
          color: '#fbbf24',
          fontWeight: '600',
          whiteSpace: 'nowrap',
        }}>
          {villain_line}
        </div>
      )}

      {/* Center: pot + board */}
      <div style={{
        position: 'absolute',
        left: '50%', top: '50%',
        transform: 'translate(-50%, -50%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '8px',
      }}>
        {/* Pot */}
        <div style={{
          fontSize: '0.75rem',
          color: '#fbbf24',
          fontWeight: '700',
          background: 'rgba(0,0,0,0.4)',
          padding: '2px 10px',
          borderRadius: '12px',
          border: '1px solid rgba(245,158,11,0.3)',
        }}>
          Pot: {pot.toLocaleString()}
        </div>

        {/* Board cards */}
        {boardCards.length > 0 && (
          <CardGroup cards={boardCards} size="md" />
        )}

        {street === 'preflop' && (
          <div style={{ fontSize: '0.65rem', color: '#4a7fb5' }}>PREFLOP</div>
        )}
      </div>

      {/* Hero cards at bottom */}
      {hero_cards.length > 0 && (
        <div style={{
          position: 'absolute',
          left: '50%',
          bottom: '-4px',
          transform: 'translateX(-50%)',
          display: 'flex',
          gap: '4px',
        }}>
          <CardGroup cards={hero_cards} size="lg" />
        </div>
      )}
    </div>
  )
}
