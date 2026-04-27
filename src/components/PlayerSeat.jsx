import { CardGroup } from './Card.jsx'

const POSITION_COLORS = {
  BTN: '#f59e0b',
  SB: '#3b82f6',
  BB: '#8b5cf6',
  UTG: '#ef4444',
  'UTG+1': '#f97316',
  'UTG+2': '#fb923c',
  HJ: '#22c55e',
  LJ: '#16a34a',
  CO: '#06b6d4',
  'BTN/SB': '#f59e0b',
}

export default function PlayerSeat({
  player,
  isHero,
  isButton,
  position,
  style,
  heroCards,
  showdownCards,
  isWinner,
  foldedStreet,
  isActive,
}) {
  if (!player) return null

  const posColor = POSITION_COLORS[position] || '#4a7fb5'
  const isFolded = !!foldedStreet

  // Determine cards to render
  let cardContent = null
  if (isHero && heroCards && heroCards.length > 0) {
    cardContent = <CardGroup cards={heroCards} faceDown={false} size="md" />
  } else if (showdownCards && showdownCards.length > 0) {
    cardContent = <CardGroup cards={showdownCards} faceDown={false} size="md" />
  } else if (!isFolded) {
    cardContent = <CardGroup cards={['back', 'back']} faceDown={true} size="md" />
  }

  return (
    <div style={{
      position: 'absolute',
      transform: 'translate(-50%, -50%)',
      ...style,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '3px',
      zIndex: 5,
    }}>
      {/* Cards — replaces the initials circle */}
      <div style={{
        position: 'relative',
        opacity: isFolded ? 0.35 : 1,
        transition: 'opacity 0.2s',
      }}>
        {cardContent}


        {/* Winner glow around cards */}
        {isWinner && !isFolded && cardContent && (
          <div style={{
            position: 'absolute',
            inset: '-3px',
            borderRadius: '6px',
            border: '2px solid #22c55e',
            boxShadow: '0 0 10px rgba(34,197,94,0.5)',
            pointerEvents: 'none',
          }} />
        )}
      </div>

      {/* Info box: position badge + name + stack */}
      <div style={{
        background: 'rgba(8, 18, 36, 0.88)',
        border: `1px solid ${isActive ? '#a855f7' : isHero ? '#1e4a8a' : '#1e3a5f'}`,
        boxShadow: isActive ? '0 0 10px rgba(168,85,247,0.5)' : '0 2px 8px rgba(0,0,0,0.6)',
        borderRadius: '6px',
        padding: '4px 7px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '2px',
        backdropFilter: 'blur(2px)',
        marginTop: '3px',
        minWidth: '106px',
      }}>
        {/* Position badge */}
        {position && (
          <div style={{
            background: posColor,
            color: '#000',
            fontSize: '0.65rem',
            fontWeight: '800',
            padding: '2px 6px',
            borderRadius: '3px',
            letterSpacing: '0.04em',
            alignSelf: 'center',
          }}>
            {position}
          </div>
        )}

        {/* Player name */}
        <div style={{
          fontSize: isHero ? '0.82rem' : '0.72rem',
          fontWeight: isHero ? '700' : '500',
          color: isHero ? '#93c5fd' : '#cbd5e1',
          whiteSpace: 'nowrap',
          textAlign: 'center',
        }}>
          {player.name}
        </div>

        {/* Stack */}
        <div style={{
          fontSize: '0.75rem',
          fontWeight: '600',
          color: isHero ? '#fbbf24' : '#94a3b8',
        }}>
          {player.chips?.toLocaleString() || '0'}
        </div>
      </div>
    </div>
  )
}
