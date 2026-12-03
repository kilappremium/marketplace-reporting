export function IconBubble({ icon: Icon }) {
  if (!Icon) return null
  return (
    <span className="icon-glyph" aria-hidden="true">
      <Icon size={16} strokeWidth={1.5} />
    </span>
  )
}
