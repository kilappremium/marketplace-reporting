import SubNav from './SubNav'

export default function Placeholder({ title, items, note }) {
  return (
    <>
      {items ? <SubNav items={items} /> : null}
      <h1 className="text-page-title" style={{ margin: '0 0 8px' }}>{title}</h1>
      <p className="widget-card" style={{ padding: 16, fontSize: 13, color: 'var(--text-secondary)' }}>
        {note || 'Tabel sudah ada di Postgres. Form lengkap menyusul setelah tracker harian terisi dan migrasi sheet.'}
      </p>
    </>
  )
}
