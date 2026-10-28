export default function Loading() {
  return (
    <div style={{
      minHeight: 240,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}>
      <div style={{
        width: 28,
        height: 28,
        borderRadius: '50%',
        border: '3px solid #FFE0CC',
        borderTop: '3px solid #FF6B35',
        animation: 'spin 0.8s linear infinite',
      }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}
