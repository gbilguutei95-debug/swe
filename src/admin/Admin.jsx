import { NavLink, useParams, Navigate } from 'react-router-dom'
import { LayoutDashboard, Package, ClipboardList, Users as UsersIcon, Tag, ArrowLeftRight, BarChart3 } from 'lucide-react'
import Overview from './Overview'
import Products from './Products'
import Orders from './Orders'
import Users from './Users'
import Promos from './Promos'
import Trades from './Trades'
import Report from './Report'

const TABS = [
  ['overview', 'Хяналт', LayoutDashboard],
  ['orders', 'Захиалга', ClipboardList],
  ['trades', 'Зарах хүсэлт', ArrowLeftRight],
  ['report', 'Сарын тайлан', BarChart3],
  ['products', 'Бараа', Package],
  ['users', 'Хэрэглэгч', UsersIcon],
  ['promos', 'Promo', Tag],
]

export default function Admin({ cats, user, onProductsChange }) {
  const { tab = 'overview' } = useParams()
  if (!TABS.some(([id]) => id === tab)) return <Navigate to="/admin" replace />

  return (
    <main className="container admin-shell">
      <div className="page-heading"><span className="eyebrow">CONTROL CENTER</span><h1>Админ самбар</h1></div>
      <nav className="admin-tabs" aria-label="Админ цэс">
        {TABS.map(([id, label, Icon]) => (
          <NavLink key={id} to={id === 'overview' ? '/admin' : `/admin/${id}`} end className={() => (tab === id ? 'active' : '')}>
            <Icon size={16} /> {label}
          </NavLink>
        ))}
      </nav>
      {tab === 'overview' && <Overview />}
      {tab === 'orders' && <Orders />}
      {tab === 'trades' && <Trades />}
      {tab === 'report' && <Report />}
      {tab === 'products' && <Products cats={cats} onChange={onProductsChange} />}
      {tab === 'users' && <Users me={user} />}
      {tab === 'promos' && <Promos />}
    </main>
  )
}
