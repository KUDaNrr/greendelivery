// "This is a game" notice shown on every page, and the guest (look-around) mode flag.
const GUEST_KEY = 'gd-guest'
export const isGuest = () => localStorage.getItem(GUEST_KEY) === '1'
export const setGuest = (on: boolean) => (on ? localStorage.setItem(GUEST_KEY, '1') : localStorage.removeItem(GUEST_KEY))

export const DISCLAIMER =
  'GreenDelivery — игровой проект на сервере GreenTech RolePlay (CRMP). Компания, сотрудники, заказы, деньги и события ' +
  'вымышлены и существуют только в игре. Сайт не относится к реальной жизни и не оказывает реальных услуг, все совпадения случайны.'

export function Disclaimer({ compact }: { compact?: boolean }) {
  return <div className={'disclaimer' + (compact ? ' compact' : '')}>🎮 {DISCLAIMER}</div>
}
