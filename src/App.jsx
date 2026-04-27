import { useState, useEffect, useCallback } from 'react'
import { api } from './api.js'
import Header from './components/Header.jsx'
import Sidebar from './components/Sidebar.jsx'
import PokerTable from './components/PokerTable.jsx'
import HandReplay from './components/HandReplay.jsx'
import CoachingPanel from './components/CoachingPanel.jsx'
import AnalyzeModal from './components/AnalyzeModal.jsx'
import HomeMenu from './components/HomeMenu.jsx'
import CoachSection from './components/CoachSection.jsx'
import QuizSection from './components/QuizSection.jsx'
import PracticeSection from './components/PracticeSection.jsx'

const HERO_NAME = 'MC Kutzer'

// Count all mandatory posts (antes + SB + BB) at the start of preflop actions.
// Navigation starts after all of them so:
//   - PokerTable opens with SB/BB chips already visible on the table
//   - The first Next click shows the UTG decision
//   - No posts ever appear in the action log
function getNumPosts(hand) {
  if (!hand) return 0
  const actions = hand.actions_preflop || []
  let i = 0
  while (i < actions.length && actions[i].action === 'post') i++
  return i
}

export default function App() {
  const [tournaments, setTournaments] = useState([])
  const [selectedTid, setSelectedTid] = useState(null)
  const [tournament, setTournament] = useState(null)
  const [handIndex, setHandIndex] = useState(0)
  const [street, setStreet] = useState(0)
  const [actionIndex, setActionIndex] = useState(0)
  const [showAnalyzeModal, setShowAnalyzeModal] = useState(false)
  const [loading, setLoading] = useState(false)
  const [currentSection, setCurrentSection] = useState('home')

  // Load tournament list on mount
  useEffect(() => {
    api.getTournaments().then(setTournaments).catch(console.error)
  }, [])

  // Select a tournament: fetch full data
  const selectTournament = useCallback(async (tid) => {
    if (tid === selectedTid) return
    setLoading(true)
    setSelectedTid(tid)
    setHandIndex(0)
    setStreet(0)
    setActionIndex(0)
    try {
      const data = await api.getTournament(tid)
      setTournament(data)
      // Auto-select first involved hand, skipping mandatory posts
      const firstIdx = (data.hands || []).findIndex(h => h.hero_involved)
      const idx = firstIdx >= 0 ? firstIdx : 0
      setHandIndex(idx)
      setActionIndex(getNumPosts(data.hands?.[idx]))
    } catch (err) {
      console.error('Failed to load tournament', err)
    } finally {
      setLoading(false)
    }
  }, [selectedTid])

  // Select a specific hand by index
  const selectHand = useCallback((index) => {
    setHandIndex(index)
    setStreet(0)
    setActionIndex(getNumPosts(tournament?.hands?.[index]))
  }, [tournament])

  // Get the current hand object
  const currentHand = tournament?.hands?.[handIndex] ?? null

  // Get action list for current street
  const getStreetActions = useCallback((hand, s) => {
    if (!hand) return []
    switch (s) {
      case 0: return hand.actions_preflop || []
      case 1: return hand.actions_flop || []
      case 2: return hand.actions_turn || []
      case 3: return hand.actions_river || []
      default: return []
    }
  }, [])

  // Navigate to previous hand (skip non-involved)
  const prevHand = useCallback(() => {
    if (!tournament?.hands) return
    let idx = handIndex - 1
    while (idx >= 0 && !tournament.hands[idx].hero_involved) {
      idx--
    }
    if (idx >= 0) {
      setHandIndex(idx)
      setStreet(0)
      setActionIndex(getNumPosts(tournament.hands[idx]))
    }
  }, [handIndex, tournament])

  // Navigate to next hand (skip non-involved)
  const nextHand = useCallback(() => {
    if (!tournament?.hands) return
    let idx = handIndex + 1
    while (idx < tournament.hands.length && !tournament.hands[idx].hero_involved) {
      idx++
    }
    if (idx < tournament.hands.length) {
      setHandIndex(idx)
      setStreet(0)
      setActionIndex(getNumPosts(tournament.hands[idx]))
    }
  }, [handIndex, tournament])

  // Street navigation
  const prevStreet = useCallback(() => {
    if (street > 0) {
      const newStreet = street - 1
      setStreet(newStreet)
      setActionIndex(getStreetActions(currentHand, newStreet).length)
    }
  }, [street, currentHand, getStreetActions])

  const nextStreet = useCallback(() => {
    if (!currentHand) return
    const streetData = [
      currentHand.board_flop?.length > 0,
      !!currentHand.board_turn,
      !!currentHand.board_river,
    ]
    // street 0=preflop always exists, 1=flop, 2=turn, 3=river
    const nextS = street + 1
    if (nextS === 1 && streetData[0]) {
      setStreet(1)
      setActionIndex(0)
    } else if (nextS === 2 && streetData[1]) {
      setStreet(2)
      setActionIndex(0)
    } else if (nextS === 3 && streetData[2]) {
      setStreet(3)
      setActionIndex(0)
    }
  }, [street, currentHand])

  // Action navigation
  const prevAction = useCallback(() => {
    const minIdx = street === 0 ? getNumPosts(currentHand) : 0
    if (actionIndex > minIdx) {
      setActionIndex(ai => ai - 1)
    } else if (street > 0) {
      // Go to previous street, last action
      const newStreet = street - 1
      setStreet(newStreet)
      setActionIndex(getStreetActions(currentHand, newStreet).length)
    }
  }, [actionIndex, street, currentHand, getStreetActions])

  const nextAction = useCallback(() => {
    const actions = getStreetActions(currentHand, street)
    if (actionIndex < actions.length) {
      setActionIndex(ai => ai + 1)
    } else {
      // Try to advance street
      nextStreet()
    }
  }, [actionIndex, street, currentHand, getStreetActions, nextStreet])

  // Keyboard navigation
  useEffect(() => {
    const handler = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
      if (e.key === 'ArrowRight') { e.preventDefault(); nextAction() }
      if (e.key === 'ArrowLeft') { e.preventDefault(); prevAction() }
      if (e.key === 'ArrowUp') { e.preventDefault(); prevHand() }
      if (e.key === 'ArrowDown') { e.preventDefault(); nextHand() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [nextAction, prevAction, prevHand, nextHand])

  // Delete a tournament from the DB and clear local state if it was selected
  const deleteTournament = useCallback(async (tid) => {
    try {
      const res = await api.deleteTournament(tid)
      if (res.error || res.detail) {
        console.error('Delete failed:', res)
        return
      }
      const updatedList = await api.getTournaments()
      setTournaments(updatedList)
      if (tid === selectedTid) {
        setSelectedTid(null)
        setTournament(null)
        setHandIndex(0)
        setStreet(0)
        setActionIndex(0)
      }
    } catch (err) {
      console.error('Delete error:', err)
    }
  }, [selectedTid])

  // When analysis completes, refresh tournament list and auto-select
  const handleAnalysisComplete = useCallback(async (tid) => {
    const updatedList = await api.getTournaments()
    setTournaments(updatedList)
    selectTournament(tid)
  }, [selectTournament])

  // Count involved hands for display
  const involvedHands = tournament?.hands?.filter(h => h.hero_involved) ?? []
  const currentInvolvedIndex = involvedHands.findIndex(
    h => h.hand_id === currentHand?.hand_id
  )

  if (currentSection === 'home') {
    return <HomeMenu onNavigate={setCurrentSection} />
  }

  if (currentSection === 'coach') {
    return <CoachSection onBack={() => setCurrentSection('home')} />
  }

  if (currentSection === 'quiz') {
    return <QuizSection onBack={() => setCurrentSection('home')} />
  }

  if (currentSection === 'practice') {
    return <PracticeSection onBack={() => setCurrentSection('home')} />
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', background: '#0a1628' }}>
      <Header heroName={HERO_NAME} onHome={() => setCurrentSection('home')} />

      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        {/* Left Sidebar */}
        <div style={{
          width: '280px',
          flexShrink: 0,
          borderRight: '1px solid #1e3a5f',
          overflowY: 'auto',
          background: '#0d1f38',
        }}>
          <Sidebar
            tournaments={tournaments}
            selectedTid={selectedTid}
            onSelectTournament={selectTournament}
            onDeleteTournament={deleteTournament}
            tournament={tournament}
            handIndex={handIndex}
            onSelectHand={selectHand}
            onOpenAnalyze={() => setShowAnalyzeModal(true)}
          />
        </div>

        {/* Center Column */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0 }}>
          <div style={{ flex: 1, overflow: 'hidden', padding: '12px 12px 0 12px' }}>
            {loading ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#4a7fb5', fontSize: '1.1rem' }}>
                Loading tournament data...
              </div>
            ) : (
              <PokerTable
                hand={currentHand}
                street={street}
                actionIndex={actionIndex}
                heroName={HERO_NAME}
              />
            )}
          </div>
          <div style={{ flexShrink: 0 }}>
            <HandReplay
              hand={currentHand}
              street={street}
              actionIndex={actionIndex}
              onPrevStreet={prevStreet}
              onNextStreet={nextStreet}
              onPrevAction={prevAction}
              onNextAction={nextAction}
              onPrevHand={prevHand}
              onNextHand={nextHand}
              currentInvolvedIndex={currentInvolvedIndex}
              totalInvolved={involvedHands.length}
            />
          </div>
        </div>

        {/* Right Coaching Panel */}
        <div style={{
          width: '360px',
          flexShrink: 0,
          borderLeft: '1px solid #1e3a5f',
          overflowY: 'auto',
          background: '#0d1f38',
        }}>
          <CoachingPanel
            hand={currentHand}
            street={street}
            tournament={tournament}
          />
        </div>
      </div>

      {showAnalyzeModal && (
        <AnalyzeModal
          onClose={() => setShowAnalyzeModal(false)}
          onAnalysisComplete={handleAnalysisComplete}
        />
      )}
    </div>
  )
}
