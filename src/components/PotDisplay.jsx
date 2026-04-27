export default function PotDisplay({ pot }) {
  if (!pot) return null

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      background: 'rgba(0,0,0,0.6)',
      border: '1px solid #2d4a6e',
      borderRadius: '20px',
      padding: '4px 14px',
      backdropFilter: 'blur(4px)',
    }}>
      <span style={{ fontSize: '0.9rem' }}>🏆</span>
      <span style={{
        fontSize: '0.85rem',
        fontWeight: '700',
        color: '#fbbf24',
        letterSpacing: '0.02em',
      }}>
        {pot.toLocaleString()}
      </span>
    </div>
  )
}
