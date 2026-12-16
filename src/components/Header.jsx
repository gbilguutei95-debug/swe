import { Link, NavLink } from 'react-router-dom'
import { ShoppingBag, UserRound, Wallet } from 'lucide-react'

export default function Header({ count, user, isAdmin, balance = 0, onSignOut }) {
  return (
    <header className="site-header">
      <div className="container nav">
        <Link className="logo" to="/">Skinsmn<span>.</span>shop</Link>
        <nav>
          <NavLink to="/" end>Зах зээл</NavLink>
          <NavLink to="/search">Skin хайх</NavLink>
          <NavLink to="/deposit">Цэнэглэх</NavLink>
          <NavLink to="/sell">Skin зарах</NavLink>
          {user && <NavLink to="/inventory">Миний skin</NavLink>}
          <a href="/#how">Хэрхэн ажиллах вэ?</a>
          <a href="/#faq">FAQ</a>
          {isAdmin && <NavLink to="/admin">Админ</NavLink>}
        </nav>
        <div className="nav-actions">
          <Link className="btn small balance-pill" to="/deposit" title="Дансны үлдэгдэл">
            <Wallet size={15} />
            <span key={balance} className="balance-num">{Number(balance).toLocaleString()} ₮</span>
          </Link>
          <Link className="cart-link" to="/cart">
            <ShoppingBag size={18} /> Сагс {count > 0 && <b className="cart-badge" key={count}>{count}</b>}
          </Link>
          {user ? (
            <>
              <Link className="btn small" to="/profile"><UserRound size={16} /> Профайл</Link>
              <button className="btn small" onClick={onSignOut}>Гарах</button>
            </>
          ) : (
            <Link className="btn small primary" to="/auth"><UserRound size={16} /> Нэвтрэх</Link>
          )}
        </div>
      </div>
    </header>
  )
}