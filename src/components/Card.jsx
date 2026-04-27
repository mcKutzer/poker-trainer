// Card component — renders a single playing card
// card: string like "Ah", "Kd", "Ts", "2c"
// faceDown: boolean
// size: "sm" | "md" | "lg" | "xl"

const SUIT_SYMBOLS = { h: '♥', d: '♦', s: '♠', c: '♣' }
const SUIT_COLORS = { h: '#e53e3e', d: '#e53e3e', s: '#1a202c', c: '#1a202c' }

function parseCard(card) {
  if (!card || card.length < 2) return { rank: '?', suit: '?', suitSymbol: '?', color: '#666' }
  const rawRank = card[0]
  const suit = card[1]
  const rankMap = { T: '10', J: 'J', Q: 'Q', K: 'K', A: 'A' }
  const rank = rankMap[rawRank] || rawRank
  return {
    rank,
    suit,
    suitSymbol: SUIT_SYMBOLS[suit] || suit,
    color: SUIT_COLORS[suit] || '#1a202c',
  }
}

const SIZE_STYLES = {
  sm: { width: '32px', height: '48px', rankSize: '0.7rem', suitSize: '0.65rem', bigSuitSize: '1.1rem', cornerPadding: '2px 3px' },
  md: { width: '48px', height: '68px', rankSize: '0.85rem', suitSize: '0.75rem', bigSuitSize: '1.5rem', cornerPadding: '3px 4px' },
  lg: { width: '60px', height: '88px', rankSize: '1rem', suitSize: '0.85rem', bigSuitSize: '2rem', cornerPadding: '4px 5px' },
  xl: { width: '76px', height: '108px', rankSize: '1.2rem', suitSize: '1rem', bigSuitSize: '2.5rem', cornerPadding: '5px 7px' },
}

export function Card({ card, faceDown = false, size = 'md' }) {
  const s = SIZE_STYLES[size] || SIZE_STYLES.md

  if (faceDown) {
    return (
      <div style={{
        width: s.width,
        height: s.height,
        borderRadius: '6px',
        background: 'linear-gradient(150deg, #1a3a5c 0%, #0d1f38 50%, #0a1a30 100%)',
        border: '1.5px solid #2d4a6e',
        boxShadow: '0 2px 8px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.06)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        position: 'relative',
        overflow: 'hidden',
      }}>
        {/* Inner inset border — card-within-a-card effect */}
        <div style={{
          position: 'absolute',
          inset: '3px',
          borderRadius: '3px',
          border: '1px solid rgba(59,130,246,0.18)',
          pointerEvents: 'none',
        }} />
        {/* Faint suit watermark */}
        <div style={{
          fontSize: s.bigSuitSize,
          color: 'rgba(59,130,246,0.13)',
          userSelect: 'none',
          lineHeight: 1,
        }}>♠</div>
      </div>
    )
  }

  const { rank, suitSymbol, color } = parseCard(card)

  return (
    <div style={{
      width: s.width,
      height: s.height,
      borderRadius: '6px',
      background: '#ffffff',
      border: '1px solid #d1d5db',
      boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
      position: 'relative',
      flexShrink: 0,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
    }}>
      {/* Top-left rank + suit */}
      <div style={{
        padding: s.cornerPadding,
        lineHeight: 1.1,
        color,
      }}>
        <div style={{ fontSize: s.rankSize, fontWeight: '800', letterSpacing: '-0.02em' }}>
          {rank}
        </div>
        <div style={{ fontSize: s.suitSize, lineHeight: 1 }}>
          {suitSymbol}
        </div>
      </div>

      {/* Center suit symbol */}
      <div style={{
        position: 'absolute',
        bottom: '4px',
        left: 0,
        right: 0,
        textAlign: 'center',
        fontSize: s.bigSuitSize,
        color,
        lineHeight: 1,
        userSelect: 'none',
      }}>
        {suitSymbol}
      </div>

      {/* Bottom-right rank + suit (rotated) */}
      <div style={{
        padding: s.cornerPadding,
        lineHeight: 1.1,
        color,
        transform: 'rotate(180deg)',
        alignSelf: 'flex-end',
      }}>
        <div style={{ fontSize: s.rankSize, fontWeight: '800', letterSpacing: '-0.02em' }}>
          {rank}
        </div>
        <div style={{ fontSize: s.suitSize, lineHeight: 1 }}>
          {suitSymbol}
        </div>
      </div>
    </div>
  )
}

export function CardGroup({ cards = [], faceDown = false, size = 'md' }) {
  if (!cards || cards.length === 0) return null
  return (
    <div style={{ display: 'flex', gap: '4px', alignItems: 'center', flexWrap: 'nowrap' }}>
      {cards.map((card, i) => (
        <Card key={i} card={card} faceDown={faceDown} size={size} />
      ))}
    </div>
  )
}

export default Card
