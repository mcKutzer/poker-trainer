// QuizSection — full quiz interface
import { useState, useEffect, useCallback } from 'react'
import { api } from '../api.js'
import QuizTable from './QuizTable.jsx'

const QUIZ_TYPES = [
  {
    id: 'action',
    icon: '🎯',
    label: "What's Your Action?",
    desc: 'Choose fold/call/raise/shove and learn the EV of each',
    hasDifficulty: true,
    accent: '#3b82f6',
  },
  {
    id: 'bet_sizing',
    icon: '📐',
    label: 'Bet Sizing',
    desc: 'Pick the optimal bet size for the situation',
    hasDifficulty: true,
    accent: '#f59e0b',
  },
  {
    id: 'range_reading',
    icon: '🔍',
    label: 'Range Reading',
    desc: "Identify villain's most likely range from their line",
    hasDifficulty: true,
    accent: '#a78bfa',
  },
  {
    id: 'preflop',
    icon: '🃏',
    label: 'Preflop Drill',
    desc: 'Open, fold, 3-bet, or shove? Build preflop instincts',
    hasDifficulty: false,
    accent: '#22c55e',
  },
  {
    id: 'pot_odds',
    icon: '🧮',
    label: 'Pot Odds',
    desc: 'Quick maths: are you getting the right price to call?',
    hasDifficulty: false,
    accent: '#ef4444',
  },
]

const DIFFICULTIES = [
  { id: 'easy',   label: 'Easy',     color: '#22c55e' },
  { id: 'medium', label: 'Medium',   color: '#f59e0b' },
  { id: 'hard',   label: 'Hard',     color: '#ef4444' },
  { id: 'pro',    label: 'Pro',      color: '#a78bfa' },
]

const VERDICT_STYLE = {
  best:    { color: '#22c55e', bg: 'rgba(34,197,94,0.1)',   border: '#15803d', label: '★ BEST'      },
  good:    { color: '#3b82f6', bg: 'rgba(59,130,246,0.1)',  border: '#1d4ed8', label: '✓ GOOD'      },
  okay:    { color: '#f59e0b', bg: 'rgba(245,158,11,0.1)', border: '#b45309', label: '~ OKAY'      },
  mistake: { color: '#ef4444', bg: 'rgba(239,68,68,0.1)',  border: '#b91c1c', label: '✗ MISTAKE'   },
  blunder: { color: '#dc2626', bg: 'rgba(220,38,38,0.12)', border: '#991b1b', label: '💀 BLUNDER'   },
}

export default function QuizSection({ onBack }) {
  const [selectedType, setSelectedType] = useState(null)
  const [difficulty, setDifficulty] = useState('medium')
  const [question, setQuestion] = useState(null)
  const [questionId, setQuestionId] = useState(null)
  const [loading, setLoading] = useState(false)
  const [answered, setAnswered] = useState(null)   // id of chosen option
  const [counts, setCounts] = useState({})

  useEffect(() => {
    api.getQuizTypes().then(d => setCounts(d.counts || {})).catch(() => {})
  }, [])

  const loadQuestion = useCallback(async (type, diff, excludeId = null) => {
    setLoading(true)
    setQuestion(null)
    setAnswered(null)
    try {
      const res = await api.getQuizQuestion(type, diff, excludeId)
      setQuestion(res.question)
      setQuestionId(res.id)
    } catch {
      setQuestion(null)
    } finally {
      setLoading(false)
    }
  }, [])

  const handleSelectType = (type) => {
    setSelectedType(type)
    setQuestion(null)
    setAnswered(null)
  }

  const handleStart = () => {
    if (!selectedType) return
    loadQuestion(selectedType.id, selectedType.hasDifficulty ? difficulty : 'medium')
  }

  const handleAnswer = (optionId) => {
    if (answered) return
    setAnswered(optionId)
    // Update count in background
    setCounts(prev => {
      const diff = question.difficulty || 'medium'
      const key = selectedType.id
      const prevCount = (prev[key]?.[diff] || 0) + 1
      return { ...prev, [key]: { ...(prev[key] || {}), [diff]: prevCount } }
    })
  }

  const handleNext = () => {
    loadQuestion(selectedType.id, selectedType.hasDifficulty ? difficulty : 'medium', questionId)
  }

  const currentType = QUIZ_TYPES.find(t => t.id === selectedType?.id)

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#0a1628', overflow: 'hidden' }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: '16px',
        padding: '14px 24px', borderBottom: '1px solid #1e3a5f',
        background: '#0d1f38', flexShrink: 0,
      }}>
        <button onClick={onBack} style={{
          background: 'none', border: '1px solid #1e3a5f', borderRadius: '8px',
          padding: '6px 12px', color: '#4a7fb5', cursor: 'pointer', fontSize: '0.8rem',
        }}>← Home</button>
        <span style={{ fontSize: '1rem', fontWeight: '700', color: '#e2e8f0' }}>🧠 Quiz</span>
        {currentType && question && (
          <span style={{ fontSize: '0.75rem', color: currentType.accent, marginLeft: '8px' }}>
            {currentType.label}
            {question.difficulty && ` · ${question.difficulty.charAt(0).toUpperCase() + question.difficulty.slice(1)}`}
          </span>
        )}
      </div>

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {/* Left sidebar */}
        <div style={{
          width: '240px', flexShrink: 0,
          borderRight: '1px solid #1e3a5f',
          background: '#0d1f38',
          overflowY: 'auto',
          padding: '16px 12px',
          display: 'flex', flexDirection: 'column', gap: '6px',
        }}>
          <div style={{ fontSize: '0.62rem', color: '#2d4a6e', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: '700', marginBottom: '8px', paddingLeft: '4px' }}>
            Quiz Types
          </div>

          {QUIZ_TYPES.map(type => {
            const isSelected = selectedType?.id === type.id
            const totalCount = Object.values(counts[type.id] || {}).reduce((a, b) => a + b, 0)
            return (
              <button
                key={type.id}
                onClick={() => handleSelectType(type)}
                style={{
                  width: '100%', textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${isSelected ? type.accent + '60' : '#1e3a5f'}`,
                  background: isSelected ? type.accent + '12' : 'transparent',
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '3px' }}>
                  <span style={{ fontSize: '1rem' }}>{type.icon}</span>
                  <span style={{ fontSize: '0.78rem', fontWeight: '700', color: isSelected ? type.accent : '#c8d8f0' }}>
                    {type.label}
                  </span>
                </div>
                <div style={{ fontSize: '0.65rem', color: '#4a7fb5', lineHeight: '1.3', paddingLeft: '24px' }}>
                  {type.desc}
                </div>
                {totalCount > 0 && (
                  <div style={{ fontSize: '0.6rem', color: '#2d4a6e', paddingLeft: '24px', marginTop: '4px' }}>
                    {totalCount} question{totalCount !== 1 ? 's' : ''} in bank
                  </div>
                )}
              </button>
            )
          })}
        </div>

        {/* Main area */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '24px 32px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>

          {/* No type selected */}
          {!selectedType && (
            <div style={{ textAlign: 'center', marginTop: '80px', color: '#2d4a6e' }}>
              <div style={{ fontSize: '3rem', marginBottom: '16px' }}>🧠</div>
              <div style={{ fontSize: '1.1rem', color: '#4a7fb5', marginBottom: '8px' }}>Select a quiz type to get started</div>
              <div style={{ fontSize: '0.82rem' }}>Questions are generated on demand and stored for reuse</div>
            </div>
          )}

          {/* Type selected, no question yet */}
          {selectedType && !question && !loading && (
            <div style={{ textAlign: 'center', marginTop: '60px', maxWidth: '420px', width: '100%' }}>
              <div style={{ fontSize: '2.5rem', marginBottom: '16px' }}>{currentType?.icon}</div>
              <h2 style={{ margin: '0 0 8px', color: '#e2e8f0', fontSize: '1.3rem' }}>{currentType?.label}</h2>
              <p style={{ color: '#4a7fb5', fontSize: '0.85rem', marginBottom: '28px' }}>{currentType?.desc}</p>

              {selectedType.hasDifficulty && (
                <div style={{ marginBottom: '24px' }}>
                  <div style={{ fontSize: '0.7rem', color: '#4a7fb5', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    Select Difficulty
                  </div>
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                    {DIFFICULTIES.map(d => (
                      <button
                        key={d.id}
                        onClick={() => setDifficulty(d.id)}
                        style={{
                          padding: '8px 16px', borderRadius: '8px', border: `1px solid ${difficulty === d.id ? d.color : '#1e3a5f'}`,
                          background: difficulty === d.id ? d.color + '20' : 'transparent',
                          color: difficulty === d.id ? d.color : '#4a7fb5',
                          cursor: 'pointer', fontWeight: '700', fontSize: '0.8rem',
                          transition: 'all 0.15s',
                        }}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                onClick={handleStart}
                style={{
                  padding: '12px 36px', borderRadius: '10px', border: 'none',
                  background: `linear-gradient(135deg, ${currentType?.accent}, ${currentType?.accent}cc)`,
                  color: '#fff', fontSize: '1rem', fontWeight: '700', cursor: 'pointer',
                }}
              >
                Start Quiz
              </button>
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div style={{ textAlign: 'center', marginTop: '80px', color: '#4a7fb5' }}>
              <div style={{ fontSize: '2rem', marginBottom: '16px', animation: 'spin 1s linear infinite' }}>⏳</div>
              <div>Generating question...</div>
              <div style={{ fontSize: '0.75rem', color: '#2d4a6e', marginTop: '8px' }}>New questions are created by AI and saved for future players</div>
            </div>
          )}

          {/* Question */}
          {question && !loading && (
            <QuizCard
              question={question}
              answered={answered}
              onAnswer={handleAnswer}
              onNext={handleNext}
              accent={currentType?.accent || '#3b82f6'}
            />
          )}
        </div>
      </div>
    </div>
  )
}

function QuizCard({ question, answered, onAnswer, onNext, accent }) {
  const {
    scenario,
    options = [],
    best_option,
    explanations = {},
    key_concept,
    pot_odds_pct,
    required_equity_pct,
    hero_equity_pct,
    villain_bet,
  } = question

  return (
    <div style={{ width: '100%', maxWidth: '740px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Scenario description */}
      <div style={{
        background: '#0d1f38', border: '1px solid #1e3a5f',
        borderRadius: '12px', padding: '16px 20px',
      }}>
        <div style={{ fontSize: '0.62rem', color: '#4a7fb5', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '8px' }}>
          Scenario · {question.num_players}-handed · Blinds {question.blinds}{question.ante ? ` · Ante ${question.ante}` : ''}
        </div>
        <div style={{ fontSize: '0.9rem', color: '#e2e8f0', lineHeight: '1.5' }}>{scenario}</div>
        {villain_bet && (
          <div style={{ marginTop: '8px', fontSize: '0.82rem', color: '#fbbf24' }}>
            Villain bets {villain_bet.toLocaleString()} into a pot of {(question.pot || 0).toLocaleString()}
          </div>
        )}
        {pot_odds_pct && (
          <div style={{ marginTop: '6px', fontSize: '0.78rem', color: '#94a3b8' }}>
            Pot odds: {pot_odds_pct}% equity needed to call · Your equity: ~{hero_equity_pct}%
          </div>
        )}
      </div>

      {/* Table visual */}
      <QuizTable question={question} />

      {/* Answer options */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontSize: '0.7rem', color: '#4a7fb5', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '4px' }}>
          {answered ? 'Results' : 'What is your action?'}
        </div>
        {options.map(opt => {
          const explanation = explanations[opt.id]
          const verdict = explanation?.verdict || 'okay'
          const vstyle = VERDICT_STYLE[verdict] || VERDICT_STYLE.okay
          const isChosen = answered === opt.id
          const isBest = opt.id === best_option
          const showResult = !!answered

          return (
            <div key={opt.id}>
              <button
                onClick={() => !answered && onAnswer(opt.id)}
                style={{
                  width: '100%', textAlign: 'left',
                  padding: '12px 16px',
                  borderRadius: showResult ? '10px 10px 0 0' : '10px',
                  border: `1px solid ${
                    !showResult ? (isChosen ? accent : '#1e3a5f')
                    : isBest ? vstyle.border
                    : isChosen ? vstyle.border
                    : '#1e3a5f'
                  }`,
                  background: !showResult
                    ? (isChosen ? accent + '20' : '#0d1f38')
                    : (isBest || isChosen) ? vstyle.bg : '#0a1628',
                  cursor: answered ? 'default' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  transition: 'all 0.15s',
                }}
              >
                <span style={{ fontSize: '0.87rem', color: showResult ? (isBest || isChosen ? vstyle.color : '#4a7fb5') : '#c8d8f0', fontWeight: (isBest && showResult) ? '700' : '500' }}>
                  {opt.label}
                </span>
                {showResult && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {explanation?.ev_note && (
                      <span style={{ fontSize: '0.7rem', color: '#4a7fb5' }}>{explanation.ev_note}</span>
                    )}
                    <span style={{
                      fontSize: '0.65rem', fontWeight: '800',
                      padding: '2px 8px', borderRadius: '4px',
                      background: vstyle.bg, color: vstyle.color,
                      border: `1px solid ${vstyle.border}40`,
                    }}>
                      {vstyle.label}
                    </span>
                    {isChosen && opt.id !== best_option && (
                      <span style={{ fontSize: '0.7rem', color: '#f59e0b' }}>← Your pick</span>
                    )}
                    {isChosen && opt.id === best_option && (
                      <span style={{ fontSize: '0.7rem', color: '#22c55e' }}>← Your pick ✓</span>
                    )}
                  </div>
                )}
              </button>

              {/* Explanation panel */}
              {showResult && (isBest || isChosen) && explanation?.text && (
                <div style={{
                  padding: '10px 16px',
                  background: vstyle.bg,
                  border: `1px solid ${vstyle.border}40`,
                  borderTop: 'none',
                  borderRadius: '0 0 10px 10px',
                  fontSize: '0.8rem',
                  color: '#c8d8f0',
                  lineHeight: '1.55',
                }}>
                  {explanation.text}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Key concept + Next button */}
      {answered && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {key_concept && (
            <div style={{
              padding: '12px 16px',
              background: 'rgba(59,130,246,0.08)',
              border: '1px solid #1d4ed840',
              borderRadius: '10px',
              fontSize: '0.82rem',
              color: '#93c5fd',
            }}>
              <span style={{ fontWeight: '700', color: '#3b82f6' }}>Key concept: </span>
              {key_concept}
            </div>
          )}
          <button
            onClick={onNext}
            style={{
              padding: '12px', borderRadius: '10px', border: 'none',
              background: `linear-gradient(135deg, ${accent}, ${accent}bb)`,
              color: '#fff', fontSize: '0.9rem', fontWeight: '700',
              cursor: 'pointer', alignSelf: 'flex-end', minWidth: '160px',
            }}
          >
            Next Question →
          </button>
        </div>
      )}
    </div>
  )
}
