import { useLocation } from 'react-router-dom'
import { HH_MISSING, formatHhBuyerInfo } from '../../lib/hhSportswear'
import type { HHChildOrder } from '../../lib/hhSportswear'
import { hhBrand, hhBrandFromPath } from '../../lib/hhBrand'
import { spelledOutStateFlag } from '../../lib/usState'
import { HHStateCodeHelpButton } from './HHStateCodeHelp'

function BuyerLine({
  value,
  className,
}: {
  value: string
  className: string
}) {
  const missing = value === HH_MISSING
  return (
    <p className={missing ? `${className} text-[var(--text-200)]` : className}>
      {value}
    </p>
  )
}

export function HHBuyerInfo({ order }: { order: HHChildOrder }) {
  const { pathname } = useLocation()
  const info = formatHhBuyerInfo(order)
  const hellyHansenCart = hhBrand(hhBrandFromPath(pathname)).draftMode === 'b2b'
  const stateFlag = hellyHansenCart ? spelledOutStateFlag(order) : null

  return (
    <div className="leading-5">
      <BuyerLine
        value={info.name}
        className="font-medium text-[var(--text-100)]"
      />
      {info.streetMissing ? (
        <p
          className="font-medium text-amber-700 dark:text-amber-300"
          title="No street address was fetched. Check the Amazon order before placing."
        >
          Missing street
        </p>
      ) : (
        <BuyerLine
          value={info.line1}
          className="text-[var(--text-100)]"
        />
      )}
      <BuyerLine
        value={info.locality}
        className="text-[var(--text-100)]"
      />
      {stateFlag ? (
        <p className="flex items-start gap-1 font-medium text-amber-700 dark:text-amber-300" title={stateFlag.title}>
          <span>{stateFlag.text}</span>
          <HHStateCodeHelpButton state={order.state} />
        </p>
      ) : null}
    </div>
  )
}
