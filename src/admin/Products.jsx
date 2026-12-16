import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Eye, EyeOff, Boxes, Search, Pencil, Trash2, Upload, Save, X } from 'lucide-react'
import ProductCard from '../components/ProductCard'
import { getAllProducts, addProduct, updateProduct, deleteProduct, uploadProductImage } from '../lib/admin'
import { Flash, fmt } from './shared'

const empty = { name: '', category: '', price_mnt: '', stock: 1, image_url: '', rarity: '', wear: '', float_value: '', description: '' }
const wears = ['Factory New', 'Minimal Wear', 'Field-Tested', 'Well-Worn', 'Battle-Scarred', 'Standard']
const rarities = ['CONSUMER', 'INDUSTRIAL', 'MIL-SPEC', 'RESTRICTED', 'CLASSIFIED', 'COVERT', 'EXTRAORDINARY', 'MASTER']

export default function Products({ cats, onChange }) {
  const [form, setForm] = useState({ ...empty, category: cats[0]?.[0] || '' })
  const [editId, setEditId] = useState(null)
  const [list, setList] = useState(null)
  const [busy, setBusy] = useState(false), [uploading, setUploading] = useState(false)
  const [msg, setMsg] = useState({ text: '', error: false })
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const formRef = useRef(null), fileRef = useRef(null)

  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))
  const flash = (text, error = false) => setMsg({ text, error })
  const load = () => getAllProducts().then(setList).catch(e => { setList([]); flash(e.message, true) })
  useEffect(() => { load() }, [])
  const synced = async () => { await load(); onChange?.() }

  function reset() { setEditId(null); setForm({ ...empty, category: form.category || cats[0]?.[0] || '' }) }

  function startEdit(p) {
    setEditId(p.id)
    setForm({ name: p.name, category: p.category, price_mnt: p.price_mnt, stock: p.stock, image_url: p.image_url || '', rarity: p.rarity || '', wear: p.wear || '', float_value: p.float_value ?? '', description: p.description || '' })
    flash('')
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true); flash('')
    try {
      if (editId) { await updateProduct(editId, form); flash('Өөрчлөлт хадгалагдлаа.') }
      else {
        // Ижил нэр + wear + float-той бараа байвал давхар карт үүсгэхгүй, нөөцийг нь нэмнэ.
        const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
        const fl = (v) => (v === '' || v == null ? '' : Number(v).toFixed(6))
        const dup = (list || []).find(p => norm(p.name) === norm(form.name) && norm(p.wear) === norm(form.wear) && fl(p.float_value) === fl(form.float_value))
        if (dup) {
          const add = Math.max(1, Math.round(Number(form.stock) || 1))
          if (!confirm(`«${dup.name}» аль хэдийн байна (нөөц: ${dup.stock}).\nШинэ карт үүсгэхийн оронд нөөцийг +${add} болгож нэгтгэх үү?`)) { setBusy(false); return }
          await updateProduct(dup.id, { stock: (Number(dup.stock) || 0) + add, is_active: true })
          flash(`«${dup.name}» нөөц ${(Number(dup.stock) || 0) + add} болж нэмэгдлээ (давхар карт үүсгээгүй).`)
        } else {
          await addProduct(form); flash('Бараа нэмэгдлээ. Нүүр хуудсанд харагдана.')
        }
      }
      reset(); await synced()
    } catch (err) { flash(err.message, true) } finally { setBusy(false) }
  }

  async function pickFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true); flash('')
    try { const url = await uploadProductImage(file); setForm(f => ({ ...f, image_url: url })) }
    catch (err) { flash(err.message, true) } finally { setUploading(false) }
  }

  async function run(fn, ok) {
    flash('')
    try { await fn(); if (ok) flash(ok); await synced() } catch (err) { flash(err.message, true) }
  }

  const bump = (p, d) => run(() => updateProduct(p.id, { stock: Math.max(0, (Number(p.stock) || 0) + d) }))
  const toggle = (p) => run(() => updateProduct(p.id, { is_active: !p.is_active }))
  const remove = (p) => { if (confirm(`"${p.name}" барааг устгах уу?`)) run(() => deleteProduct(p.id), 'Бараа устгагдлаа.') }

  const rows = list || []
  const units = rows.reduce((s, p) => s + (Number(p.stock) || 0), 0)
  const value = rows.reduce((s, p) => s + (Number(p.stock) || 0) * (Number(p.price_mnt) || 0), 0)
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return rows.filter(p => {
      const s = Number(p.stock) || 0
      const okF = filter === 'all' || (filter === 'in' && p.is_active && s > 0) || (filter === 'out' && s <= 0) || (filter === 'hidden' && !p.is_active)
      const okQ = !t || [p.name, p.wear, p.category].some(v => (v || '').toLowerCase().includes(t))
      return okF && okQ
    })
  }, [rows, filter, q])

  const preview = { ...form, id: 'preview', price_mnt: Number(form.price_mnt) || 0, name: form.name || 'Бүтээгдэхүүний нэр' }

  return (
    <>
      <section className="panel" ref={formRef}>
        <div className="panel-head"><h3>{editId ? 'Бараа засах' : 'Шинэ бараа нэмэх'}</h3>{editId && <button className="btn small" type="button" onClick={reset}><X size={14} /> Болих</button>}</div>
        <div className="admin-form-grid">
          <form className="admin-form" onSubmit={submit}>
            <label>Нэр *<input required value={form.name} onChange={set('name')} placeholder="AK-47 | Redline" /></label>
            <div className="two">
              <label>Ангилал *<select required value={form.category} onChange={set('category')}>{cats.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
              <label>Үнэ (₮) *<input required type="number" min="0" step="1" value={form.price_mnt} onChange={set('price_mnt')} placeholder="385000" /></label>
            </div>
            <div className="two">
              <label>Төлөв (Wear)<input list="wear-list" value={form.wear} onChange={set('wear')} placeholder="Factory New" /></label>
              <label>Rarity<input list="rarity-list" value={form.rarity} onChange={set('rarity')} placeholder="COVERT" /></label>
            </div>
            <label>Float (заавал биш, 0–1)<input type="number" min="0" max="1" step="0.0001" value={form.float_value} onChange={set('float_value')} placeholder="0.0630" /></label>
            <datalist id="wear-list">{wears.map(w => <option key={w} value={w} />)}</datalist>
            <datalist id="rarity-list">{rarities.map(r => <option key={r} value={r} />)}</datalist>
            <div className="two">
              <label>Тоо ширхэг (Stock)<input type="number" min="0" step="1" value={form.stock} onChange={set('stock')} /></label>
              <label>Зураг (URL эсвэл upload)
                <div className="img-row">
                  <input type="url" value={form.image_url} onChange={set('image_url')} placeholder="https://..." />
                  <button type="button" className="btn small" disabled={uploading} onClick={() => fileRef.current?.click()}><Upload size={14} /> {uploading ? '...' : 'Upload'}</button>
                  <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickFile} />
                </div>
              </label>
            </div>
            <label>Тайлбар<textarea rows="3" value={form.description} onChange={set('description')} /></label>
            <button className="btn primary" disabled={busy}>{editId ? <Save size={16} /> : <Plus size={16} />} {busy ? 'Хадгалж байна...' : editId ? 'Өөрчлөлт хадгалах' : 'Бараа нэмэх'}</button>
            <Flash msg={msg} />
          </form>
          <div className="admin-preview">
            <small>НҮҮР ХУУДАСНД ЭНЭ ХЭЛБЭРЭЭР ХАРАГДАНА</small>
            <ProductCard product={preview} onAdd={() => {}} />
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="stock-header">
          <div>
            <h3 className="with-icon"><Boxes size={18} /> Барааны жагсаалт ({shown.length} / {rows.length})</h3>
            <p className="stock-meta">Нийт үлдэгдэл: <b>{units} ш</b> · Стокын үнэлгээ: <b>{fmt(value)}</b></p>
          </div>
          <div className="stock-controls">
            <label className="search compact"><Search size={15} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Хайх..." /></label>
            <div className="filters compact">
              {[['all', 'Бүгд'], ['in', 'Стоктой'], ['out', 'Дууссан'], ['hidden', 'Нуусан']].map(([id, l]) => <button key={id} type="button" className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>{l}</button>)}
            </div>
          </div>
        </div>
        {!list ? <div className="state">Ачаалж байна...</div> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Бараа</th><th>Ангилал</th><th>Wear</th><th>Үнэ</th><th>Сток</th><th>Төлөв</th><th>Үйлдэл</th></tr></thead>
              <tbody>
                {shown.map(p => {
                  const s = Number(p.stock) || 0
                  return (
                    <tr key={p.id} className={p.is_active ? '' : 'inactive'}>
                      <td><div className="prod-cell">{p.image_url ? <img src={p.image_url} alt="" /> : <span className="thumb">✦</span>}<b>{p.name}</b></div></td>
                      <td>{p.category}</td>
                      <td>{p.wear || '—'}</td>
                      <td>{fmt(p.price_mnt)}</td>
                      <td>
                        <div className="stepper">
                          <button type="button" aria-label="Хасах" onClick={() => bump(p, -1)} disabled={s <= 0}>−</button>
                          <span className={`stock-badge ${s > 0 ? 'ok' : 'empty'}`}>{s > 0 ? `${s} ш` : 'Дууссан'}</span>
                          <button type="button" aria-label="Нэмэх" onClick={() => bump(p, 1)}>+</button>
                        </div>
                      </td>
                      <td>{p.is_active ? 'Идэвхтэй' : 'Нуусан'}</td>
                      <td>
                        <div className="row-actions">
                          <button className="icon-btn" title="Засах" onClick={() => startEdit(p)}><Pencil size={14} /></button>
                          <button className="icon-btn" title={p.is_active ? 'Нуух' : 'Харуулах'} onClick={() => toggle(p)}>{p.is_active ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                          <button className="icon-btn danger" title="Устгах" onClick={() => remove(p)}><Trash2 size={14} /></button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {!shown.length && <tr><td colSpan="7" className="empty-cell">Тохирох бараа олдсонгүй.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}