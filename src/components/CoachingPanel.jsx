// CoachingPanel — displays Claude's analysis, parsed into sections

const STREET_HEADERS = ['PREFLOP', 'FLOP', 'TURN', 'RIVER']
const SECTION_HEADER_RE = /^(PREFLOP|FLOP|TURN|RIVER|COACHING SUMMARY)/i

const RATING_STYLES = {
  'BRILLIANT': { color: '#f0c040', emoji: '✅', label: 'BRILLIANT' },
  'GOOD':      { color: '#22c55e', emoji: '👍', label: 'GOOD' },
  'OKAY':      { color: '#f59e0b', emoji: '😐', label: 'OKAY' },
  'INACCURACY':{ color: '#f97316', emoji: '⚠️', label: 'INACCURACY' },
  'MISTAKE':   { color: '#ef4444', emoji: '❌', label: 'MISTAKE' },
  'BLUNDER':   { color: '#dc2626', emoji: '💀', label: 'BLUNDER' },
}

function detectRating(line) {
  const upper = line.toUpperCase()
  for (const [key, style] of Object.entries(RATING_STYLES)) {
    if (upper.includes(key)) return { key, ...style }
  }
  return null
}

function parseAnalysisText(text) {
  if (!text) return {}
  const sections = {}
  let currentSection = null
  let buffer = []

  const lines = text.split('\n')

  const flush = () => {
    if (currentSection !== null) {
      sections[currentSection] = buffer.join('\n').trim()
    }
  }

  for (const line of lines) {
    const trimmed = line.trim()
    const m = trimmed.match(/^(PREFLOP|FLOP|TURN|RIVER|COACHING SUMMARY)(\s*:)?/i)
    if (m) {
      flush()
      buffer = []
      currentSection = m[1].toUpperCase().replace(' ', '_')
      // Include the rest of the line after the header
      const rest = trimmed.slice(m[0].length).trim()
      if (rest) buffer.push(rest)
    } else {
      buffer.push(line)
    }
  }
  flush()

  return sections
}

function RatingBadge({ rating }) {
  if (!rating) return null
  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: '4px',
      background: `${rating.color}20`,
      border: `1px solid ${rating.color}`,
      color: rating.color,
      padding: '2px 8px',
      borderRadius: '4px',
      fontSize: '0.65rem',
      fontWeight: '800',
      letterSpacing: '0.05em',
    }}>
      {rating.emoji} {rating.label}
    </span>
  )
}

function SectionBlock({ title, content, isActive, isStreet }) {
  if (!content) return null

  const lines = content.split('\n')
  const firstLine = lines[0] || ''
  const rating = detectRating(firstLine)

  return (
    <div style={{
      borderRadius: '8px',
      border: `1px solid ${isActive ? '#3b82f6' : '#1e3a5f'}`,
      background: isActive ? 'rgba(59, 130, 246, 0.06)' : 'rgba(255,255,255,0.02)',
      overflow: 'hidden',
      transition: 'all 0.2s ease',
    }}>
      {/* Section header */}
      <div style={{
        padding: '6px 12px',
        borderBottom: `1px solid ${isActive ? '#1e3a5f' : '#131f30'}`,
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        background: isActive ? 'rgba(59, 130, 246, 0.1)' : 'rgba(255,255,255,0.03)',
      }}>
        <span style={{
          fontSize: '0.65rem',
          fontWeight: '800',
          letterSpacing: '0.08em',
          color: isActive ? '#3b82f6' : '#4a7fb5',
          textTransform: 'uppercase',
        }}>
          {title}
        </span>
        {isActive && isStreet && (
          <span style={{
            fontSize: '0.55rem',
            background: '#3b82f6',
            color: '#fff',
            padding: '1px 5px',
            borderRadius: '3px',
            fontWeight: '700',
          }}>
            CURRENT
          </span>
        )}
        {rating && <RatingBadge rating={rating} />}
      </div>

      {/* Content */}
      <div style={{ padding: '8px 12px' }}>
        {lines.map((line, i) => {
          const lineRating = detectRating(line)
          return (
            <div key={i} style={{
              fontSize: '0.75rem',
              lineHeight: '1.55',
              color: lineRating ? lineRating.color : '#94a3b8',
              fontWeight: lineRating ? '600' : '400',
              marginBottom: i < lines.length - 1 && line.trim() === '' ? '6px' : '0',
            }}>
              {line || '\u00A0'}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function StatBadge({ label, value, color }) {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '2px',
      flex: 1,
    }}>
      <span style={{ fontSize: '0.65rem', color: '#4a7fb5', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {label}
      </span>
      <span style={{ fontSize: '0.9rem', fontWeight: '700', color: color || '#e2e8f0' }}>
        {value}
      </span>
    </div>
  )
}

export default function CoachingPanel({ hand, street, tournament }) {
  const sections = parseAnalysisText(hand?.analysis_text)
  const streetSectionKey = STREET_HEADERS[street] || 'PREFLOP'

  const resultColor = hand?.hero_result === 'won'
    ? '#22c55e'
    : hand?.hero_result?.startsWith('folded')
    ? '#94a3b8'
    : '#ef4444'

  const resultLabel = hand?.hero_result
    ? hand.hero_result.toUpperCase().replace(/_/g, ' ')
    : '—'

  const heroCards = hand?.hero_cards
    ? hand.hero_cards.join(' ')
    : '—'

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
    }}>
      {/* Sticky top section */}
      <div style={{
        position: 'sticky',
        top: 0,
        zIndex: 10,
        background: '#0d1f38',
        borderBottom: '2px solid #1e3a5f',
      }}>

      {/* Session stats bar */}
      {tournament && (
        <div style={{
          padding: '10px 12px',
          borderBottom: '1px solid #1e3a5f',
          background: '#0a1628',
        }}>
          <div style={{
            fontSize: '0.6rem',
            color: '#4a7fb5',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            marginBottom: '8px',
            fontWeight: '600',
          }}>
            Session Stats
          </div>
          <div style={{ display: 'flex', gap: '4px' }}>
            <StatBadge label="VPIP" value={`${tournament.vpip ?? 0}%`} color="#22c55e" />
            <StatBadge label="PFR" value={`${tournament.pfr ?? 0}%`} color="#3b82f6" />
            <StatBadge label="Avg M" value={tournament.avg_m ?? 0} color="#f59e0b" />
            <StatBadge label="Won" value={tournament.hands_won ?? 0} color="#22c55e" />
          </div>
        </div>
      )}

      {/* Hand header */}
      {hand && (
        <div style={{
          padding: '8px 12px',
          borderBottom: '1px solid #1e3a5f',
          background: 'rgba(255,255,255,0.02)',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '0.7rem', color: '#4a7fb5' }}>Cards:</span>
              <span style={{
                fontSize: '0.8rem',
                fontWeight: '700',
                color: '#e2e8f0',
                fontFamily: 'monospace',
              }}>
                {heroCards}
              </span>
            </div>
            <div style={{
              fontSize: '0.68rem',
              fontWeight: '700',
              color: resultColor,
              background: `${resultColor}18`,
              border: `1px solid ${resultColor}50`,
              padding: '2px 8px',
              borderRadius: '4px',
            }}>
              {resultLabel}
            </div>
          </div>
          <div style={{
            marginTop: '4px',
            fontSize: '0.68rem',
            color: '#4a7fb5',
          }}>
            {hand.hero_position} | {hand.hero_bb_stack}bb ({hand.hero_chips?.toLocaleString()}) | M={hand.hero_m_ratio}
          </div>
        </div>
      )}

      </div> {/* end sticky top section */}

      {/* Analysis sections */}
      <div style={{
        padding: '10px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      }}>
        {!hand && (
          <div style={{
            color: '#2d4a6e',
            fontSize: '0.85rem',
            textAlign: 'center',
            paddingTop: '40px',
          }}>
            No hand selected
          </div>
        )}

        {hand && !hand.analysis_text && (
          <div style={{
            background: 'rgba(30,58,95,0.3)',
            border: '1px solid #1e3a5f',
            borderRadius: '8px',
            padding: '12px',
            color: '#4a7fb5',
            fontSize: '0.8rem',
          }}>
            {hand.hero_result === 'folded_preflop'
              ? '✅ Preflop fold — no analysis needed'
              : 'No analysis available for this hand.'}
          </div>
        )}

        {hand?.analysis_text && (
          <>
            {STREET_HEADERS.map((header) => {
              const key = header.replace(' ', '_')
              const content = sections[key]
              if (!content) return null
              const isActive = header === streetSectionKey
              return (
                <SectionBlock
                  key={header}
                  title={header}
                  content={content}
                  isActive={isActive}
                  isStreet={true}
                />
              )
            })}

            {sections['COACHING_SUMMARY'] && (
              <SectionBlock
                title="Coaching Summary"
                content={sections['COACHING_SUMMARY']}
                isActive={false}
                isStreet={false}
              />
            )}
          </>
        )}

        {/* Overall tournament summary */}
        {tournament?.overall_summary && !hand?.analysis_text && (
          <div style={{
            background: 'rgba(34, 197, 94, 0.05)',
            border: '1px solid #166534',
            borderRadius: '8px',
            padding: '10px 12px',
          }}>
            <div style={{
              fontSize: '0.65rem',
              fontWeight: '800',
              color: '#22c55e',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              marginBottom: '8px',
            }}>
              Session Summary
            </div>
            <div style={{ fontSize: '0.75rem', color: '#86efac', lineHeight: '1.6' }}>
              {tournament.overall_summary}
            </div>
          </div>
        )}
      </div>

      {/* Overall summary (always shown at bottom if hand is selected) */}
      {hand && tournament?.overall_summary && (
        <div style={{
          borderTop: '1px solid #1e3a5f',
          padding: '8px 10px',
          flexShrink: 0,
          maxHeight: '120px',
          overflowY: 'auto',
          background: 'rgba(34, 197, 94, 0.04)',
        }}>
          <div style={{
            fontSize: '0.6rem',
            fontWeight: '800',
            color: '#22c55e',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            marginBottom: '4px',
          }}>
            Session Summary
          </div>
          <div style={{ fontSize: '0.68rem', color: '#86efac', lineHeight: '1.5' }}>
            {tournament.overall_summary}
          </div>
        </div>
      )}
    </div>
  )
}
