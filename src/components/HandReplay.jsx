// HandReplay — street tabs, action log, navigation controls

const ACTION_COLORS = {
  fold: { bg: 'rgba(239, 68, 68, 0.15)', border: '#ef4444', text: '#fca5a5', label: 'Fold' },
  check: { bg: 'rgba(148, 163, 184, 0.12)', border: '#475569', text: '#94a3b8', label: 'Check' },
  call: { bg: 'rgba(234, 179, 8, 0.15)', border: '#ca8a04', text: '#fbbf24', label: 'Call' },
  'all-in call': { bg: 'rgba(234, 179, 8, 0.25)', border: '#d97706', text: '#fde68a', label: 'All-In Call' },
  bet: { bg: 'rgba(59, 130, 246, 0.15)', border: '#2563eb', text: '#93c5fd', label: 'Bet' },
  'all-in bet': { bg: 'rgba(59, 130, 246, 0.25)', border: '#1d4ed8', text: '#bfdbfe', label: 'All-In Bet' },
  raise: { bg: 'rgba(139, 92, 246, 0.15)', border: '#7c3aed', text: '#c4b5fd', label: 'Raise' },
  'all-in raise': { bg: 'rgba(139, 92, 246, 0.25)', border: '#6d28d9', text: '#ddd6fe', label: 'All-In Raise' },
  post: { bg: 'rgba(30, 58, 95, 0.5)', border: '#1e3a5f', text: '#4a7fb5', label: 'Post' },
}

function getActionStyle(action) {
  return ACTION_COLORS[action] || ACTION_COLORS.post
}

function formatAction(a) {
  const style = getActionStyle(a.action)
  let amountStr = ''
  if (a.action === 'raise' || a.action === 'all-in raise') {
    amountStr = a.to_amount ? ` → ${a.to_amount.toLocaleString()}` : a.amount ? ` ${a.amount.toLocaleString()}` : ''
  } else if (a.amount) {
    amountStr = ` ${a.amount.toLocaleString()}`
  }
  return { label: style.label + amountStr, style }
}

function ActionRow({ action, isCurrent, isPast }) {
  const { label, style } = formatAction(action)
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      padding: '4px 8px',
      borderRadius: '6px',
      background: isCurrent ? style.bg : isPast ? 'rgba(255,255,255,0.03)' : 'transparent',
      border: `1px solid ${isCurrent ? style.border : 'transparent'}`,
      opacity: isPast ? 1 : 0.4,
      transition: 'all 0.15s ease',
    }}>
      <span style={{
        fontSize: '0.7rem',
        fontWeight: isCurrent ? '700' : '500',
        color: isPast ? style.text : '#4a7fb5',
        minWidth: '80px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      }}>
        {action.player}
      </span>
      <span style={{
        fontSize: '0.7rem',
        fontWeight: '600',
        color: isPast ? style.text : '#4a7fb5',
        flex: 1,
      }}>
        {label}
      </span>
      {isCurrent && (
        <span style={{
          fontSize: '0.6rem',
          background: style.border,
          color: '#fff',
          padding: '1px 5px',
          borderRadius: '3px',
          fontWeight: '700',
        }}>
          ◄
        </span>
      )}
    </div>
  )
}

const STREET_NAMES = ['PREFLOP', 'FLOP', 'TURN', 'RIVER']

export default function HandReplay({
  hand,
  street,
  actionIndex,
  onPrevStreet,
  onNextStreet,
  onPrevAction,
  onNextAction,
  onPrevHand,
  onNextHand,
  currentInvolvedIndex,
  totalInvolved,
}) {
  if (!hand) {
    return (
      <div style={{
        borderTop: '1px solid #1e3a5f',
        padding: '12px 16px',
        color: '#4a7fb5',
        fontSize: '0.8rem',
        textAlign: 'center',
        background: '#0d1f38',
      }}>
        No hand selected
      </div>
    )
  }

  const streetActions = [
    hand.actions_preflop || [],
    hand.actions_flop || [],
    hand.actions_turn || [],
    hand.actions_river || [],
  ]

  const hasStreet = [
    true, // preflop always
    (hand.board_flop || []).length > 0,
    !!hand.board_turn,
    !!hand.board_river,
  ]

  // All posts (antes, SB, BB) are hidden from the action log.
  // SB/BB chips are visible on the table from the start because actionIndex
  // is initialised past all posts. First log entry is always UTG's decision.
  const rawActions = streetActions[street] || []
  const numPosts = street === 0 ? rawActions.filter(a => a.action === 'post').length : 0
  const currentActions = rawActions.filter(a => a.action !== 'post')
  // actionIndex indexes the raw array (posts included); subtract to get display index
  const displayActionIndex = actionIndex - numPosts

  return (
    <div style={{
      borderTop: '1px solid #1e3a5f',
      background: '#0b1a2f',
      display: 'flex',
      flexDirection: 'column',
    }}>
      {/* Street tabs */}
      <div style={{
        display: 'flex',
        borderBottom: '1px solid #1e3a5f',
        background: '#0d1f38',
      }}>
        {STREET_NAMES.map((name, i) => (
          <button
            key={i}
            onClick={() => {
              if (!hasStreet[i]) return
              if (i < street) onPrevStreet()
              else if (i > street) onNextStreet()
            }}
            disabled={!hasStreet[i]}
            style={{
              flex: 1,
              padding: '8px 4px',
              fontSize: '0.65rem',
              fontWeight: '700',
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              border: 'none',
              borderBottom: street === i ? '2px solid #3b82f6' : '2px solid transparent',
              background: street === i ? 'rgba(59, 130, 246, 0.1)' : 'transparent',
              color: !hasStreet[i]
                ? '#1e3a5f'
                : street === i
                ? '#3b82f6'
                : '#4a7fb5',
              cursor: hasStreet[i] ? 'pointer' : 'not-allowed',
              transition: 'all 0.15s ease',
            }}
          >
            {name}
          </button>
        ))}
      </div>

      {/* Action list + controls */}
      <div style={{ display: 'flex', gap: 0 }}>
        {/* Action log */}
        <div style={{
          flex: 1,
          padding: '6px 8px',
          maxHeight: '130px',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '2px',
        }}>
          {currentActions.length === 0 ? (
            <div style={{ color: '#2d4a6e', fontSize: '0.7rem', padding: '4px' }}>
              No actions this street
            </div>
          ) : (
            currentActions.map((action, i) => (
              <ActionRow
                key={i}
                action={action}
                isCurrent={i === displayActionIndex - 1}
                isPast={i < displayActionIndex}
              />
            ))
          )}
        </div>

        {/* Navigation controls */}
        <div style={{
          width: '140px',
          flexShrink: 0,
          borderLeft: '1px solid #1e3a5f',
          display: 'flex',
          flexDirection: 'column',
          padding: '8px',
          gap: '6px',
          justifyContent: 'center',
        }}>
          {/* Action navigation */}
          <div style={{ display: 'flex', gap: '4px' }}>
            <button
              onClick={onPrevAction}
              style={navBtnStyle}
              title="Previous action (←)"
            >
              ← Prev
            </button>
            <button
              onClick={onNextAction}
              style={{ ...navBtnStyle, background: 'rgba(59, 130, 246, 0.15)', borderColor: '#2d4a6e' }}
              title="Next action (→)"
            >
              Next →
            </button>
          </div>

          <div style={{
            fontSize: '0.6rem',
            color: '#1e3a5f',
            textAlign: 'center',
          }}>
            {displayActionIndex}/{currentActions.length} actions
          </div>

          {/* Hand navigation */}
          <div style={{ borderTop: '1px solid #1e3a5f', paddingTop: '6px' }}>
            <div style={{ display: 'flex', gap: '4px' }}>
              <button onClick={onPrevHand} style={navBtnStyle} title="Previous hand (↑)">
                ↑ Prev
              </button>
              <button onClick={onNextHand} style={navBtnStyle} title="Next hand (↓)">
                Next ↓
              </button>
            </div>
            <div style={{
              fontSize: '0.6rem',
              color: '#4a7fb5',
              textAlign: 'center',
              marginTop: '3px',
            }}>
              Hand {currentInvolvedIndex + 1} of {totalInvolved}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

const navBtnStyle = {
  flex: 1,
  padding: '5px 4px',
  fontSize: '0.62rem',
  fontWeight: '600',
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid #1e3a5f',
  borderRadius: '5px',
  color: '#4a7fb5',
  cursor: 'pointer',
  transition: 'all 0.15s ease',
}
