import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useHHList } from '../../context/HHListContext'
import { hhUsesOrderDetailsDraft } from '../../lib/hhBrand'
import {
  compareHHCart,
  formatCreatedAt,
  hhCartCanVerify,
  hhCartStatusLabel,
  hhOrderVerifiedResult,
  hhStoredCartCompare,
  type HHCartCompareOrder,
  type HHChildOrder,
  type HHCompareRow,
  type HHLineItem,
} from '../../lib/hhSportswear'
import { skuRemovalMarks } from '../../lib/hhCartSkuNotice'
import { BackIcon, EyeIcon, Spinner } from '../labels/labelUi'
import { Tooltip } from '../Tooltip'
import { HHVerifiedSummary } from './hhUi'
import { HHStateCodeHelpButton } from './HHStateCodeHelp'

type SkuRules = { prefixes: string[]; suffixes: string[]; initials: string[] }

function VerifiedLabel({ result }: { result: 'match' | 'review' }) {
  return result === 'match' ? (
    <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
      Match
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-800 dark:bg-red-900/30 dark:text-red-300">
      Review
    </span>
  )
}

function VerifiedOpenButton({
  result,
  onClick,
}: {
  result: 'match' | 'review'
  onClick: () => void
}) {
  return (
    <Tooltip content="View order details vs B2B cart">
      <button
        type="button"
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onClick()
        }}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full py-0.5 pr-1 text-[var(--accent-100)] hover:bg-[var(--primary-100)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-200)] dark:text-[var(--accent-200)]"
      >
        <EyeIcon className="h-3.5 w-3.5 shrink-0" />
        <VerifiedLabel result={result} />
      </button>
    </Tooltip>
  )
}

function blockingMismatches(rows: HHCompareRow[]): HHCompareRow[] {
  return rows.filter((row) => !row.match && row.field !== 'orderNumber')
}

function summaryResult(row: HHCartCompareOrder): 'match' | 'review' | 'skip' | 'error' {
  if (row.error) return 'error'
  if (row.skipped) return 'skip'
  return blockingMismatches(row.rows).length === 0 ? 'match' : 'review'
}

const SHIP_FIELDS = ['name', 'address1', 'address2', 'city', 'state', 'zip', 'country']
const ORDER_FIELDS = ['po', 'orderNumber']

function groupedCompareRows(rows: HHCompareRow[]): Array<{ label: string; rows: HHCompareRow[] }> {
  const byField = new Map(rows.map((row) => [row.field, row]))
  const groups: Array<{ label: string; rows: HHCompareRow[] }> = []
  const ship = SHIP_FIELDS.map((field) => byField.get(field)).filter((row): row is HHCompareRow => Boolean(row))
  if (ship.length > 0) groups.push({ label: 'Ship-to', rows: ship })
  const order = ORDER_FIELDS.map((field) => byField.get(field)).filter((row): row is HHCompareRow => Boolean(row))
  if (order.length > 0) groups.push({ label: 'Order', rows: order })
  const items = rows.filter((row) => row.field.startsWith('sku:'))
  if (items.length > 0) groups.push({ label: 'Items', rows: items })
  const used = new Set([...SHIP_FIELDS, ...ORDER_FIELDS, ...items.map((row) => row.field)])
  const other = rows.filter((row) => !used.has(row.field))
  if (other.length > 0) groups.push({ label: 'Other', rows: other })
  return groups
}

function CheckGlyph({ match }: { match: boolean }) {
  return match ? (
    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" aria-label="Match">
      <svg className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M16.704 5.29a.75.75 0 010 1.06l-7.5 7.5a.75.75 0 01-1.06 0l-3.5-3.5a.75.75 0 111.06-1.06L8.67 12.19l6.97-6.97a.75.75 0 011.06 0z"
          clipRule="evenodd"
        />
      </svg>
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
      Review
    </span>
  )
}

function stateRowNote(row: HHCompareRow): string {
  const note = (row.note ?? '').trim()
  if (row.field !== 'state' || !note) return ''
  return row.match ? `Cart uses the abbreviation ${note}` : `Cart expects ${note}`
}

function CompareValue({ value, mismatch }: { value: string; mismatch: boolean }) {
  const empty = value === '—'
  return (
    <span
      className={`inline-block max-w-full break-words font-mono text-[13px] leading-5 ${
        empty
          ? 'text-[var(--text-200)]'
          : mismatch
            ? 'rounded-md bg-white/80 px-1.5 py-0.5 font-medium text-red-800 ring-1 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900/60'
            : 'text-[var(--text-100)]'
      }`}
    >
      {value}
    </span>
  )
}

function RemovedSkuText({
  sellerSku,
  prefixLen,
  suffixLen,
  note,
}: {
  sellerSku: string
  prefixLen: number
  suffixLen: number
  note: string
}) {
  const prefix = sellerSku.slice(0, prefixLen)
  const middle = sellerSku.slice(prefixLen, sellerSku.length - suffixLen)
  const suffix = suffixLen > 0 ? sellerSku.slice(sellerSku.length - suffixLen) : ''
  const removedClass = 'text-red-600 dark:text-red-400'
  return (
    <Tooltip content={`${note}. The cart uses the rest of this SKU.`}>
      <span className="font-mono">
        {prefix ? <span className={removedClass}>{prefix}</span> : null}
        {middle}
        {suffix ? <span className={removedClass}>{suffix}</span> : null}
      </span>
    </Tooltip>
  )
}

function SkuFieldLabel({
  row,
  items,
  skuRules,
  orderDetails,
}: {
  row: HHCompareRow
  items: HHLineItem[]
  skuRules: SkuRules | null
  orderDetails: boolean
}) {
  if (!row.field.startsWith('sku:') || !skuRules) return row.label
  const marks = skuRemovalMarks(items, row.field.slice(4), {
    orderDetails,
    prefixes: skuRules.prefixes,
    suffixes: skuRules.suffixes,
    initials: skuRules.initials,
  })
  if (marks.length === 0) return row.label
  return (
    <span>
      SKU{' '}
      {marks.map((mark, index) => (
        <span key={mark.sellerSku}>
          {index > 0 ? ', ' : null}
          <RemovedSkuText {...mark} />
        </span>
      ))}
    </span>
  )
}

function CompareTable({
  rows,
  cartLabel,
  items,
  skuRules,
  orderDetails,
}: {
  rows: HHCompareRow[]
  cartLabel: string
  items: HHLineItem[]
  skuRules: SkuRules | null
  orderDetails: boolean
}) {
  const groups = groupedCompareRows(rows)
  return (
    <table className="w-full border-separate border-spacing-0 text-sm">
      <thead className="sticky top-0 z-[1] bg-[var(--bg-100)] text-left text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-200)] dark:bg-[var(--bg-100)] dark:text-[var(--text-200)]">
        <tr>
          <th className="border-b border-[var(--bg-300)] px-3 py-2.5 font-semibold">Field</th>
          <th className="border-b border-[var(--bg-300)] px-3 py-2.5 font-semibold">Order details</th>
          <th className="border-b border-[var(--bg-300)] px-1 py-2.5" aria-hidden="true" />
          <th className="border-b border-[var(--bg-300)] px-3 py-2.5 font-semibold">{cartLabel}</th>
          <th className="border-b border-[var(--bg-300)] px-3 py-2.5 font-semibold">
            <span className="sr-only">Check</span>
          </th>
        </tr>
      </thead>
      {groups.map((group) => (
        <tbody key={group.label}>
          <tr>
            <th
              colSpan={5}
              className="bg-[var(--bg-200)] px-3 py-1.5 text-left text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500 dark:bg-[var(--bg-200)] dark:text-[var(--text-200)]"
            >
              {group.label}
            </th>
          </tr>
          {group.rows.map((row) => (
            <tr
              key={row.field}
              className={
                row.match
                  ? 'bg-[var(--bg-100)]'
                  : 'bg-red-50/90 dark:bg-red-950/30'
              }
            >
              <td
                className={`whitespace-nowrap border-l-2 px-3 py-2.5 text-[13px] font-medium text-[var(--text-200)] dark:text-[var(--text-100)] ${
                  row.match ? 'border-transparent' : 'border-red-500'
                }`}
              >
                <SkuFieldLabel row={row} items={items} skuRules={skuRules} orderDetails={orderDetails} />
                {stateRowNote(row) ? (
                  <p
                    className={`mt-0.5 flex items-center gap-1 whitespace-normal text-[11px] font-medium ${
                      row.match ? 'text-amber-700 dark:text-amber-300' : 'text-red-700 dark:text-red-300'
                    }`}
                  >
                    <span>{stateRowNote(row)}</span>
                    <HHStateCodeHelpButton state={row.expected} />
                  </p>
                ) : null}
              </td>
              <td className="px-3 py-2.5">
                <CompareValue value={row.expected} mismatch={!row.match} />
              </td>
              <td className="px-1 py-2.5 text-center text-xs font-semibold text-[var(--text-200)]">
                {row.match ? '=' : '→'}
              </td>
              <td className="px-3 py-2.5">
                <CompareValue value={row.actual} mismatch={!row.match} />
              </td>
              <td className="whitespace-nowrap px-3 py-2.5 text-right">
                <CheckGlyph match={row.match} />
              </td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  )
}

function SummaryList({
  results,
  onOpenOrder,
}: {
  results: HHCartCompareOrder[]
  onOpenOrder: (row: HHCartCompareOrder) => void
}) {
  return (
    <ul className="divide-y divide-[var(--bg-300)]">
      {results.map((row) => {
        const result = summaryResult(row)
        const pip =
          result === 'match'
            ? 'bg-emerald-500'
            : result === 'review'
              ? 'bg-red-500'
              : 'bg-slate-400'
        return (
          <li key={row.id} className="flex items-center justify-between gap-3 px-3 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className={`h-2 w-2 shrink-0 rounded-full ${pip}`} aria-hidden="true" />
              <span className="truncate font-mono text-[13px] text-[var(--text-100)]">
                {row.orderId}
              </span>
            </div>
            {result === 'match' || result === 'review' ? (
              <VerifiedOpenButton result={result} onClick={() => onOpenOrder(row)} />
            ) : (
              <span className="max-w-[12rem] truncate text-right text-xs text-[var(--text-200)]">
                {row.error || row.skipped || '—'}
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function DetailBody({
  result,
  live,
  orderDetails = false,
  items,
  skuRules,
}: {
  result: HHCartCompareOrder
  live: boolean
  orderDetails?: boolean
  items: HHLineItem[]
  skuRules: SkuRules | null
}) {
  const mismatchCount = blockingMismatches(result.rows).length
  const matchedCount = result.rows.filter((row) => row.field !== 'orderNumber' && row.match).length
  const source = orderDetails ? 'the order details' : live ? 'the live cart' : 'the last check'
  return (
    <div>
      {result.error ? (
        <p className="px-3 py-2 text-sm text-red-600 dark:text-red-400">{result.error}</p>
      ) : result.skipped ? (
        <p className="px-3 py-2 text-sm text-[var(--text-200)]">
          {result.skipped}. Cart status: {hhCartStatusLabel(result.cartStatus)}.
        </p>
      ) : result.rows.length === 0 ? (
        <p className="px-3 py-2 text-sm text-[var(--text-200)]">
          {result.cartStatus === 'ready'
            ? 'Last check matched. Refresh to load field-by-field from the live cart.'
            : 'No fields to compare.'}
        </p>
      ) : (
        <>
          <div
            className={`mx-3 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5 ${
              mismatchCount > 0
                ? 'border-red-200 bg-red-50/80 dark:border-red-900/50 dark:bg-red-950/20'
                : 'border-emerald-200 bg-emerald-50/80 dark:border-emerald-900/40 dark:bg-emerald-950/20'
            }`}
          >
            <p
              className={`text-sm font-medium ${
                mismatchCount > 0 ? 'text-red-800 dark:text-red-300' : 'text-emerald-800 dark:text-emerald-300'
              }`}
            >
              {mismatchCount > 0
                ? `${mismatchCount} field${mismatchCount === 1 ? '' : 's'} differ from ${source}`
                : `All fields match ${source}`}
            </p>
            <p className="text-xs text-[var(--text-200)]">
              {matchedCount} matched
              {mismatchCount > 0
                ? ' · Place Order blocked until this matches'
                : ' · Place Order will re-check first'}
            </p>
          </div>
          <div className="overflow-x-auto px-1 pb-1">
            <CompareTable
              rows={result.rows}
              cartLabel={orderDetails ? 'Drafted cart' : 'B2B cart'}
              items={items}
              skuRules={skuRules}
              orderDetails={orderDetails}
            />
          </div>
        </>
      )}
    </div>
  )
}

function CompareIcon({ className = '' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
      />
    </svg>
  )
}

function CompareModal({
  title,
  subtitle,
  busy,
  error,
  wide,
  onClose,
  onRefresh,
  onBack,
  children,
}: {
  title: string
  subtitle: string
  busy: boolean
  error: string | null
  wide?: boolean
  onClose: () => void
  onRefresh: () => void
  onBack?: () => void
  children: ReactNode
}) {
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/15 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="hh-compare-title"
        className={`relative z-10 flex max-h-[min(90vh,44rem)] w-full flex-col overflow-hidden rounded-xl border border-[var(--bg-300)] bg-[var(--bg-100)] dark:bg-[var(--bg-200)] shadow-xl ${
          wide ? 'max-w-3xl' : 'max-w-lg'
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--bg-300)] px-6 py-4 dark:border-[var(--bg-300)]">
          <div className="flex min-w-0 items-start gap-2">
            {onBack ? (
              <button
                type="button"
                onClick={onBack}
                className="mt-0.5 inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-[var(--bg-200)] hover:text-[var(--text-200)] dark:hover:text-[var(--text-100)]"
                aria-label="Back to batch"
              >
                <BackIcon className="h-4 w-4" />
              </button>
            ) : null}
            <div className="min-w-0">
              <h3 id="hh-compare-title" className="text-base font-semibold text-[var(--text-100)]">
                {title}
              </h3>
              <p className="mt-1 text-xs text-[var(--text-200)]">{subtitle}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onRefresh}
              disabled={busy}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--bg-300)] bg-[var(--bg-100)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-200)] hover:bg-[var(--primary-100)] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[var(--bg-300)] dark:bg-[var(--bg-200)] dark:text-[var(--text-200)]"
            >
              {busy ? <Spinner className="h-3.5 w-3.5" /> : null}
              {busy ? 'Checking…' : 'Refresh'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--text-200)] transition-colors hover:bg-[var(--bg-200)] hover:text-[var(--text-200)] dark:hover:text-[var(--text-100)]"
              aria-label="Close"
            >
              <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M4.22 4.22a.75.75 0 011.06 0L10 8.94l4.72-4.72a.75.75 0 111.06 1.06L11.06 10l4.72 4.72a.75.75 0 11-1.06 1.06L10 11.06l-4.72 4.72a.75.75 0 11-1.06-1.06L8.94 10 4.22 5.28a.75.75 0 010-1.06z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {error ? <p className="px-3 pb-2 text-sm text-red-600 dark:text-red-400">{error}</p> : null}
          {children}
        </div>
      </div>
    </div>,
    document.body,
  )
}

function lastCheckedSubtitle(orders: HHChildOrder[], live: boolean, orderDetails: boolean): string {
  if (orderDetails) return 'Portal draft · Refresh to check again'
  if (live) return 'Live Helly Hansen cart · Refresh to check again'
  const times = orders.map((order) => order.verifiedAt).filter((value): value is string => Boolean(value))
  if (times.length === 0) return 'Last saved result · Refresh to check the live cart'
  const latest = times.reduce((max, value) => (value > max ? value : max))
  return `Last check ${formatCreatedAt(latest)} · Refresh to check the live cart`
}

function useCompareModal(groupId: string, orderId?: string) {
  const { setGroups, brand } = useHHList()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [results, setResults] = useState<HHCartCompareOrder[] | null>(null)
  const [live, setLive] = useState(false)

  const close = () => {
    setOpen(false)
    setBusy(false)
    setError(null)
    setResults(null)
    setLive(false)
  }

  const runCompare = (childId?: string) => {
    const targetId = childId ?? orderId
    setBusy(true)
    setError(null)
    compareHHCart(brand, groupId, targetId)
      .then((res) => {
        setGroups((current) => current.map((group) => (group.id === res.data.id ? res.data : group)))
        setResults((current) => {
          if (!targetId || !current || current.length === 0) return res.compare
          const incoming = new Map(res.compare.map((row) => [row.id, row]))
          return current.map((row) => incoming.get(row.id) ?? row)
        })
        setLive(true)
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to compare order details to the live B2B cart')
      })
      .finally(() => setBusy(false))
  }

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  return { open, setOpen, close, busy, error, results, setResults, live, runCompare }
}

export function HHVerifyCompare({
  groupId,
  orders,
  size = 'md',
  trigger,
}: {
  groupId: string
  orders: HHChildOrder[]
  size?: 'sm' | 'md'
  trigger?: ReactNode
}) {
  const { brand, skuRules } = useHHList()
  const orderDetails = hhUsesOrderDetailsDraft(brand)
  const { open, setOpen, close, busy, error, results, setResults, live, runCompare } = useCompareModal(groupId)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  if (orders.length === 0) return null

  const title = orderDetails ? 'Order details vs drafted cart' : 'Order details vs B2B cart'
  const sizing = size === 'sm' ? 'px-1.5 py-1' : 'p-2'
  const iconSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'
  const shown = results ?? orders.map(hhStoredCartCompare)
  const selected = selectedId ? shown.find((row) => row.id === selectedId) : undefined
  const selectedOrder = selectedId ? orders.find((order) => order.id === selectedId) : undefined

  const handleClose = () => {
    setSelectedId(null)
    close()
  }

  const openModal = () => {
    setSelectedId(null)
    setResults(orders.map(hhStoredCartCompare))
    setOpen(true)
  }

  const button = (
    <button
      type="button"
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        openModal()
      }}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={title}
      className={
        trigger
          ? 'inline-flex max-w-full cursor-pointer items-center rounded-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-200)]'
          : `inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--bg-300)] bg-[var(--bg-100)] text-slate-500 hover:bg-[var(--primary-100)] hover:text-[var(--accent-200)] dark:border-[var(--bg-300)] dark:bg-[var(--bg-200)] dark:text-[var(--text-200)] dark:hover:bg-[var(--primary-100)] dark:hover:text-[var(--accent-200)] transition-colors ${sizing}`
      }
    >
      {trigger ?? <CompareIcon className={iconSize} />}
    </button>
  )

  return (
    <>
      {trigger ? button : <Tooltip content={title}>{button}</Tooltip>}

      {open ? (
        <CompareModal
          title={title}
          subtitle={
            selectedOrder
              ? `${selectedOrder.orderId} · ${lastCheckedSubtitle([selectedOrder], live, orderDetails)}`
              : lastCheckedSubtitle(orders, live, orderDetails)
          }
          busy={busy}
          error={error}
          wide={Boolean(selected)}
          onClose={handleClose}
          onBack={selected ? () => setSelectedId(null) : undefined}
          onRefresh={() => runCompare(selectedId ?? undefined)}
        >
          {selected ? (
            <DetailBody
              result={selected}
              live={live}
              orderDetails={orderDetails}
              items={selectedOrder?.items ?? []}
              skuRules={skuRules}
            />
          ) : (
            <SummaryList results={shown} onOpenOrder={(row) => setSelectedId(row.id)} />
          )}
        </CompareModal>
      ) : null}
    </>
  )
}

export function HHBatchVerifiedCell({
  groupId,
  orders,
}: {
  groupId: string
  orders: HHChildOrder[]
}) {
  const summary = <HHVerifiedSummary orders={orders} />
  const canOpen = orders.some(
    (order) => hhOrderVerifiedResult(order) != null || hhCartCanVerify(order.cartStatus),
  )
  if (!canOpen) return summary
  return (
    <HHVerifyCompare groupId={groupId} orders={orders} trigger={summary} />
  )
}

export function HHVerifiedCell({
  groupId,
  order,
}: {
  groupId: string
  order: HHChildOrder
}) {
  const verified = hhOrderVerifiedResult(order)
  const { brand, skuRules } = useHHList()
  const orderDetails = hhUsesOrderDetailsDraft(brand)
  const { open, setOpen, close, busy, error, results, live, runCompare } = useCompareModal(groupId, order.id)

  if (!verified) {
    return <span className="text-[var(--text-200)]">—</span>
  }

  const detail = results?.[0] ?? hhStoredCartCompare(order)

  return (
    <>
      <VerifiedOpenButton result={verified} onClick={() => setOpen(true)} />

      {open ? (
        <CompareModal
          title={orderDetails ? 'Order details vs drafted cart' : 'Order details vs B2B cart'}
          subtitle={`${order.orderId} · ${lastCheckedSubtitle([order], live, orderDetails)}`}
          busy={busy}
          error={error}
          wide
          onClose={close}
          onRefresh={runCompare}
        >
          <DetailBody result={detail} live={live} orderDetails={orderDetails} items={order.items} skuRules={skuRules} />
        </CompareModal>
      ) : null}
    </>
  )
}
