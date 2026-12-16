export const REQ_LABEL = { pending: 'Хүлээгдэж буй', approved: 'Батлагдсан', rejected: 'Татгалзсан', cancelled: 'Цуцалсан' }
export const REQ_KIND = { pending: 'wait', approved: 'ok', rejected: 'bad', cancelled: 'mute' }
export const FUL_LABEL = {
  owned: 'Надад хадгалагдсан',
  withdraw_requested: 'Татах хүсэлт илгээсэн',
  withdrawn: 'Steam руу илгээсэн',
  sell_pending: 'Зарах хүсэлт хүлээгдэж буй',
  sold_back: 'Сайтад зарсан',
}
export const FUL_KIND = { owned: 'ok', withdraw_requested: 'wait', withdrawn: 'info', sell_pending: 'wait', sold_back: 'mute' }

export const Tag = ({ kind = 'mute', children }) => <span className={`tag tag-${kind}`}>{children}</span>
export const money = (n) => Number(n || 0).toLocaleString('mn-MN') + ' ₮'
export const dateShort = (d) => d ? new Date(d).toLocaleDateString('mn-MN') : ''
