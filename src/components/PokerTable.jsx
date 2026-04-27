import { useState } from 'react'
import { Card } from './Card.jsx'
import PlayerSeat from './PlayerSeat.jsx'
import PotDisplay from './PotDisplay.jsx'
import VillainRangeModal from './VillainRangeModal.jsx'

// ── Position helpers ──────────────────────────────────────────────────────────

function getPositionLabels(numPlayers) {
  if (numPlayers === 2) return ['BTN/SB', 'BB']
  if (numPlayers === 3) return ['BTN', 'SB', 'BB']
  if (numPlayers === 4) return ['BTN', 'SB', 'BB', 'UTG']
  if (numPlayers === 5) return ['BTN', 'SB', 'BB', 'UTG', 'CO']
  if (numPlayers === 6) return ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO']
  if (numPlayers === 7) return ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'HJ', 'CO']
  if (numPlayers === 8) return ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'HJ', 'CO']
  if (numPlayers === 9) return ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO']
  const extra = Array.from({ length: numPlayers - 3 }, (_, i) => `EP${i + 1}`)
  return ['BTN', 'SB', 'BB', ...extra]
}

function getPlayerPosition(buttonSeat, playerSeat, allSeats) {
  const sorted = [...allSeats].sort((a, b) => a - b)
  const n = sorted.length
  if (n < 2) return 'BTN'
  let btnIdx = sorted.indexOf(buttonSeat)
  if (btnIdx === -1) {
    btnIdx = sorted.findIndex(s => s >= buttonSeat)
    if (btnIdx === -1) btnIdx = 0
  }
  const ordered = [...sorted.slice(btnIdx), ...sorted.slice(0, btnIdx)]
  const labels = getPositionLabels(n)
  const idx = ordered.indexOf(playerSeat)
  return idx >= 0 ? labels[idx] : '?'
}

// ── Seat + bet positioning ────────────────────────────────────────────────────

function calcSeatPosition(seatIndex, totalSeats, tableW, tableH) {
  const heroAngleDeg = 270
  const stepDeg = 360 / totalSeats
  const angleDeg = heroAngleDeg + stepDeg * seatIndex
  const angleRad = (angleDeg * Math.PI) / 180
  const rx = (tableW / 2) * 1.08
  const ry = (tableH / 2) * 1.05
  return {
    x: tableW / 2 + rx * Math.cos(angleRad),
    y: tableH / 2 + ry * Math.sin(angleRad),
  }
}

// Position the chip bet toward the table center
// Use a larger vertical factor so top/bottom players' chips move closer to the felt
function calcBetPosition(seatX, seatY, tableW, tableH) {
  const cx = tableW / 2
  const cy = tableH / 2
  return {
    x: seatX + (cx - seatX) * 0.38,
    y: seatY + (cy - seatY) * 0.55,
  }
}

// ── Dealer button ─────────────────────────────────────────────────────────────

function DealerButton({ x, y }) {
  return (
    <div style={{
      position: 'absolute',
      left: `${x}px`,
      top: `${y}px`,
      transform: 'translate(-50%, -50%)',
      width: '28px',
      height: '28px',
      borderRadius: '50%',
      background: 'radial-gradient(circle at 35% 35%, #fde68a, #f59e0b)',
      border: '2.5px solid #fff',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: '0.65rem',
      fontWeight: '900',
      color: '#000',
      zIndex: 8,
      boxShadow: '0 2px 8px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.4)',
      letterSpacing: '-0.02em',
      pointerEvents: 'none',
    }}>
      D
    </div>
  )
}

// ── Chip denomination logic ───────────────────────────────────────────────────

// Standard poker chip colors by denomination
const CHIP_DENOMS = [
  { value: 25000, color: '#ec4899' },  // pink  — 25K
  { value: 5000,  color: '#f97316' },  // orange — 5K
  { value: 1000,  color: '#eab308' },  // yellow — 1K
  { value: 500,   color: '#8b5cf6' },  // purple — 500
  { value: 100,   color: '#374151' },  // black  — 100
  { value: 25,    color: '#16a34a' },  // green  — 25
  { value: 5,     color: '#ef4444' },  // red    — 5
  { value: 1,     color: '#cbd5e1' },  // white  — 1
]

// Break an amount into a list of chip colors (up to 6 chips shown)
function getChipStack(amount) {
  const chips = []
  let remaining = amount
  for (const { value, color } of CHIP_DENOMS) {
    if (remaining <= 0) break
    if (remaining >= value) {
      const count = Math.floor(remaining / value)
      // Show at most 3 chips per denomination to keep it readable
      const show = Math.min(count, 3)
      for (let i = 0; i < show; i++) chips.push(color)
      remaining -= count * value
    }
    if (chips.length >= 6) break
  }
  return chips.slice(0, 6)
}

// ── Chip stack visual component ───────────────────────────────────────────────

function ChipStack({ chips }) {
  const SIZE = 20
  const RISE = 6   // px each chip rises above the previous

  return (
    <div style={{
      position: 'relative',
      width: `${SIZE + 4}px`,
      // height grows with stack
      height: `${SIZE + (chips.length - 1) * RISE}px`,
      flexShrink: 0,
    }}>
      {chips.map((color, i) => (
        <div key={i} style={{
          position: 'absolute',
          bottom: `${i * RISE}px`,
          left: '2px',
          width: `${SIZE}px`,
          height: `${SIZE}px`,
          borderRadius: '50%',
          background: color,
          border: '1.5px solid rgba(255,255,255,0.3)',
          boxShadow: [
            '0 1px 3px rgba(0,0,0,0.7)',
            `inset 0 1px 0 rgba(255,255,255,0.2)`,
          ].join(', '),
        }} />
      ))}
    </div>
  )
}

// ── Bet display: chips + amount label ────────────────────────────────────────

function BetDisplay({ amount, x, y }) {
  if (!amount || amount <= 0) return null
  const chips = getChipStack(amount)
  if (chips.length === 0) return null

  return (
    <div style={{
      position: 'absolute',
      left: `${x}px`,
      top: `${y}px`,
      transform: 'translate(-50%, -50%)',
      display: 'flex',
      alignItems: 'flex-end',
      gap: '4px',
      zIndex: 7,
      pointerEvents: 'none',
    }}>
      <ChipStack chips={chips} />
      <div style={{
        fontSize: '0.72rem',
        fontWeight: '800',
        color: '#fde68a',
        background: 'rgba(0,0,0,0.8)',
        padding: '2px 6px',
        borderRadius: '4px',
        whiteSpace: 'nowrap',
        border: '1px solid rgba(251,191,36,0.25)',
        marginBottom: '3px',
        letterSpacing: '0.02em',
      }}>
        {amount.toLocaleString()}
      </div>
    </div>
  )
}

// ── Running pot calculation ───────────────────────────────────────────────────

// Sum all chips committed in one street's actions (up to `limit`)
function streetPot(actions, limit) {
  const playerBets = {}
  for (const a of actions.slice(0, limit)) {
    const { player, action: act, amount = 0, to_amount } = a
    if (!player) continue
    if (act === 'raise' || act === 'all-in raise') {
      // to_amount = player's total committed this street
      playerBets[player] = to_amount != null ? to_amount : (playerBets[player] || 0) + amount
    } else if (act === 'bet' || act === 'all-in bet') {
      playerBets[player] = (playerBets[player] || 0) + amount
    } else if (act === 'call' || act === 'all-in call') {
      playerBets[player] = (playerBets[player] || 0) + amount
    } else if (act === 'post') {
      playerBets[player] = (playerBets[player] || 0) + amount
    }
  }
  return Object.values(playerBets).reduce((s, v) => s + v, 0)
}

function getRunningPot(hand, street, actionIndex) {
  const lists = [
    hand.actions_preflop || [],
    hand.actions_flop    || [],
    hand.actions_turn    || [],
    hand.actions_river   || [],
  ]

  // Fallback: if preflop has no post actions (old DB data before parser fix),
  // seed the pot with the blind structure so it's never 0 from the start.
  const hasPosts = lists[0].some(a => a.action === 'post')
  let pot = hasPosts ? 0 : (hand.small_blind || 0) + (hand.big_blind || 0) + (hand.ante || 0) * (hand.num_players || 1)

  for (let s = 0; s < street; s++) {
    pot += streetPot(lists[s], lists[s].length)   // completed streets: all actions
  }
  pot += streetPot(lists[street], actionIndex)     // current street: up to now
  return pot
}

// ── Current street bet calculation ────────────────────────────────────────────

function getCurrentBets(hand, street, actionIndex) {
  const streetActions = [
    hand.actions_preflop || [],
    hand.actions_flop    || [],
    hand.actions_turn    || [],
    hand.actions_river   || [],
  ]

  const bets = {}
  const actions = (streetActions[street] || []).slice(0, actionIndex)

  for (const a of actions) {
    const { player, action: act, amount = 0, to_amount } = a
    if (!player) continue

    if (act === 'fold') {
      delete bets[player]
    } else if (act === 'raise' || act === 'all-in raise') {
      // to_amount is the total they have put in this street
      bets[player] = to_amount != null ? to_amount : amount
    } else if (act === 'bet' || act === 'all-in bet') {
      bets[player] = amount
    } else if (act === 'call' || act === 'all-in call') {
      bets[player] = (bets[player] || 0) + amount
    } else if (act === 'post') {
      // Show SB/BB chips on the table but never show ante chips.
      // Antes are still counted in the pot via getRunningPot/streetPot.
      const isAnte = hand.ante > 0 && amount === hand.ante
      if (!isAnte) {
        bets[player] = (bets[player] || 0) + amount
      }
    }
    // check → no change
  }

  return bets  // { playerName: totalChipsInMiddle }
}

// ── Board card helper ─────────────────────────────────────────────────────────

function getBoardCards(hand, street) {
  const flop  = hand?.board_flop || []
  const turn  = hand?.board_turn
  const river = hand?.board_river
  if (street === 0) return []
  if (street === 1) return flop
  if (street === 2) return [...flop, ...(turn  ? [turn]  : [])]
  if (street === 3) return [...flop, ...(turn  ? [turn]  : []), ...(river ? [river] : [])]
  return []
}

// ── Main component ────────────────────────────────────────────────────────────

export default function PokerTable({ hand, street, actionIndex, heroName }) {
  const [showRangeModal, setShowRangeModal] = useState(false)
  const TABLE_W = 792
  const TABLE_H = 384

  if (!hand) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100%', flexDirection: 'column', gap: '16px',
      }}>
        <div style={{ fontSize: '3rem', opacity: 0.15 }}>♠</div>
        <div style={{ color: '#4a7fb5', fontSize: '1rem' }}>
          Select a tournament and hand to begin
        </div>
      </div>
    )
  }

  const players    = hand.players || []
  const allSeats   = players.map(p => p.seat)
  const heroSeat   = hand.hero_seat || 0

  // Position labels per seat
  const positionMap = {}
  allSeats.forEach(seat => {
    positionMap[seat] = getPlayerPosition(hand.button_seat, seat, allSeats)
  })

  // Hero first, then clockwise
  const heroIdx = players.findIndex(p => p.seat === heroSeat)
  const orderedPlayers = heroIdx >= 0
    ? [...players.slice(heroIdx), ...players.slice(0, heroIdx)]
    : players

  // Winners
  const winnerNames = new Set()
  ;(hand.winners || []).forEach(w => { if (w.player) winnerNames.add(w.player) })

  // Showdown cards
  const showdownMap = {}
  ;(hand.showdown || []).forEach(s => { showdownMap[s.player] = s.cards })

  const allStreetLists = [
    hand.actions_preflop || [],
    hand.actions_flop    || [],
    hand.actions_turn    || [],
    hand.actions_river   || [],
  ]

  // Last street that has any betting actions
  let lastStreetWithActions = 0
  for (let s = 0; s <= 3; s++) {
    if (allStreetLists[s].length > 0) lastStreetWithActions = s
  }

  // Are we at or past all betting actions?
  // This covers: end of hand (all actions done on last active street)
  // AND: navigating to flop/turn/river after a preflop all-in run-out
  const isAtEnd =
    street > lastStreetWithActions ||
    (street === lastStreetWithActions &&
      actionIndex >= allStreetLists[lastStreetWithActions].length)

  // Players who have gone all-in up to the current point in the replay
  // — their cards are tabled and stay visible for the rest of the hand
  const allInPlayers = new Set()
  for (let s = 0; s <= street; s++) {
    const limit = s === street ? actionIndex : allStreetLists[s].length
    allStreetLists[s].slice(0, limit).forEach(a => {
      if (a.action && a.action.startsWith('all-in')) allInPlayers.add(a.player)
    })
  }

  // Cards are revealed if we're at/past the end of betting, OR player went all-in
  const isShowdown = isAtEnd

  // Folded players up to current point
  const foldedPlayers = new Set()
  const streetLists = allStreetLists
  for (let s = 0; s <= street; s++) {
    const limit = s === street ? actionIndex : streetLists[s].length
    streetLists[s].slice(0, limit).forEach(a => {
      if (a.action === 'fold') foldedPlayers.add(a.player)
    })
  }

  // Current bets on table for this street
  const currentBets = getCurrentBets(hand, street, actionIndex)

  // Whose turn it is — the player in the next unseen action
  const streetActions = [
    hand.actions_preflop || [],
    hand.actions_flop    || [],
    hand.actions_turn    || [],
    hand.actions_river   || [],
  ]
  const activeActions = streetActions[street] || []
  const activePlayerName = actionIndex < activeActions.length
    ? activeActions[actionIndex]?.player
    : null

  const boardCards = getBoardCards(hand, street)
  const n = orderedPlayers.length

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>

      {/* Hand info bar — pinned to top */}
      <div style={{
        flexShrink: 0,
        display: 'flex',
        gap: '10px',
        fontSize: '0.68rem',
        color: '#4a7fb5',
        background: 'rgba(10,22,40,0.95)',
        padding: '6px 14px',
        borderBottom: '1px solid #1e3a5f',
        flexWrap: 'wrap',
        alignItems: 'center',
      }}>
        <span style={{ color: '#64748b' }}>Hand</span>
        <span style={{ color: '#93c5fd', fontWeight: 600 }}>#{hand.hand_id}</span>
        <span style={{ color: '#1e3a5f' }}>|</span>
        <span>Level {hand.level}</span>
        <span style={{ color: '#1e3a5f' }}>|</span>
        <span>Blinds {hand.small_blind}/{hand.big_blind}</span>
        {hand.ante > 0 && <>
          <span style={{ color: '#1e3a5f' }}>|</span>
          <span>Ante {hand.ante}</span>
        </>}
        <span style={{ color: '#1e3a5f' }}>|</span>
        <span>{hand.num_players}-handed</span>
      </div>

      {/* Table area */}
      <div style={{
        flex: 1,
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}>

        {/* Table oval */}
        <div style={{
          position: 'relative',
          width: `${TABLE_W}px`,
          height: `${TABLE_H}px`,
          borderRadius: '50%',
          background: 'radial-gradient(ellipse at center, #207d36 0%, #186028 45%, #0f3d1a 100%)',
          border: '4px solid #2d8a42',
          boxShadow: [
            '0 0 0 2px #0f3d1a',
            '0 0 0 6px #111c11',
            '0 12px 40px rgba(0,0,0,0.7)',
            'inset 0 1px 8px rgba(255,255,255,0.07)',
          ].join(', '),
          flexShrink: 0,
        }}>

          {/* Felt highlight */}
          <div style={{
            position: 'absolute', inset: 0, borderRadius: '50%',
            backgroundImage: 'radial-gradient(ellipse at 30% 30%, rgba(255,255,255,0.04) 0%, transparent 60%)',
            pointerEvents: 'none',
          }} />

          {/* Center: pot + board cards */}
          <div style={{
            position: 'absolute',
            top: '50%', left: '50%',
            transform: 'translate(-50%, -50%)',
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', gap: '8px',
          }}>
            <PotDisplay pot={getRunningPot(hand, street, actionIndex)} />
            {boardCards.length > 0 && (
              <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                {boardCards.map((card, i) => <Card key={i} card={card} size="md" />)}
              </div>
            )}
            {isAtEnd && (hand.showdown?.length > 0 || allInPlayers.size > 0) && (
              <div style={{
                fontSize: '0.58rem',
                fontWeight: '800',
                letterSpacing: '0.1em',
                color: '#f59e0b',
                background: 'rgba(245,158,11,0.12)',
                border: '1px solid rgba(245,158,11,0.3)',
                borderRadius: '4px',
                padding: '2px 8px',
              }}>
                SHOWDOWN
              </div>
            )}
          </div>

          {/* Player seats + bet displays */}
          {orderedPlayers.map((player, seatIdx) => {
            const { x, y } = calcSeatPosition(seatIdx, n, TABLE_W, TABLE_H)
            const betPos    = calcBetPosition(x, y, TABLE_W, TABLE_H)
            const isHero    = player.name === heroName
            const isButton  = player.seat === hand.button_seat
            const position  = positionMap[player.seat]
            const isWinner  = winnerNames.has(player.name)
            const showdownCards = showdownMap[player.name]
            const isFolded  = foldedPlayers.has(player.name)
            const betAmount = currentBets[player.name] || 0
            const isActive  = player.name === activePlayerName

            const cx = TABLE_W / 2
            const cy = TABLE_H / 2
            const dealerPos = {
              x: x + (cx - x) * 0.22,
              y: y + (cy - y) * 0.22,
            }

            return (
              <div key={player.seat}>
                <PlayerSeat
                  player={player}
                  isHero={isHero}
                  isButton={isButton}
                  position={position}
                  style={{ left: `${x}px`, top: `${y}px` }}
                  heroCards={isHero ? (hand.hero_cards || []) : null}
                  showdownCards={!isHero && (isShowdown || allInPlayers.has(player.name)) && showdownCards ? showdownCards : null}
                  isWinner={isWinner}
                  foldedStreet={isFolded ? 'yes' : null}
                  isActive={isActive}
                />
                {isButton && (
                  <DealerButton x={dealerPos.x} y={dealerPos.y} />
                )}
                <BetDisplay
                  amount={betAmount}
                  x={betPos.x}
                  y={betPos.y}
                />
              </div>
            )
          })}

        </div>
      </div>

      {/* Analyze Villain Range button — bottom-right of table area */}
      {hand && (
        <div style={{
          position: 'absolute',
          bottom: '14px',
          right: '18px',
          zIndex: 20,
        }}>
          <button
            onClick={() => setShowRangeModal(true)}
            style={{
              background: 'rgba(168,85,247,0.15)',
              border: '1px solid rgba(168,85,247,0.4)',
              borderRadius: '6px',
              padding: '5px 12px',
              color: '#c4b5fd',
              fontSize: '0.68rem',
              fontWeight: '700',
              cursor: 'pointer',
              letterSpacing: '0.03em',
              backdropFilter: 'blur(4px)',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={e => {
              e.target.style.background = 'rgba(168,85,247,0.3)'
              e.target.style.borderColor = 'rgba(168,85,247,0.7)'
              e.target.style.color = '#e9d5ff'
            }}
            onMouseLeave={e => {
              e.target.style.background = 'rgba(168,85,247,0.15)'
              e.target.style.borderColor = 'rgba(168,85,247,0.4)'
              e.target.style.color = '#c4b5fd'
            }}
          >
            🔍 Analyze Villain Range
          </button>
        </div>
      )}

      {/* Villain Range Modal */}
      {showRangeModal && (
        <VillainRangeModal
          hand={hand}
          street={street}
          actionIndex={actionIndex}
          heroName={heroName}
          positionMap={positionMap}
          foldedPlayers={foldedPlayers}
          onClose={() => setShowRangeModal(false)}
        />
      )}
    </div>
  )
}
