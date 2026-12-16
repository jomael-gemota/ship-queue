import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { uspsStateEquivalents, uspsStateFocusName } from '../../lib/usState'

function StateCodeModal({ state, onClose }: { state: string; onClose: () => void }) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const focusRef = useRef<HTMLTableRowElement>(null)
  const focusName = uspsStateFocusName(state)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  useLayoutEffect(() => {
    const row = focusRef.current
    const scroller = scrollerRef.current
    if (!row || !scroller) return
    const rowRect = row.getBoundingClientRect()
    const scrollerRect = scroller.getBoundingClientRect()
    scroller.scrollTop += rowRect.top - scrollerRect.top - scroller.clientHeight / 2 + rowRect.height / 2
    row.focus({ preventScroll: true })
  }, [focusName])

  const rows = uspsStateEquivalents()

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/15 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="hh-state-codes-title"
        className="relative z-10 flex max-h-[min(90vh,40rem)] w-full max-w-md flex-col overflow-hidden rounded-xl border border-[var(--bg-300)] bg-[var(--bg-100)] shadow-xl dark:bg-[var(--bg-200)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--bg-300)] px-5 py-4">
          <div className="min-w-0">
            <h3 id="hh-state-codes-title" className="text-base font-semibold text-[var(--text-100)]">
              State abbreviations
            </h3>
            <p className="mt-1 text-xs leading-5 text-[var(--text-200)]">
              Helly Hansen carts use these codes. A spelled-out name on this list is sent as the code. Any other name stays as written and the cart goes to Review.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--text-200)] hover:bg-[var(--bg-200)] hover:text-[var(--text-100)]"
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
        <div ref={scrollerRef} className="min-h-0 flex-1 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-[var(--bg-100)] text-left text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-200)] dark:bg-[var(--bg-200)]">
              <tr>
                <th className="border-b border-[var(--bg-300)] px-5 py-2">Name</th>
                <th className="border-b border-[var(--bg-300)] px-5 py-2 text-right">Code</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const focused = row.name === focusName
                return (
                  <tr
                    key={`${row.code}-${row.name}`}
                    ref={focused ? focusRef : undefined}
                    tabIndex={focused ? -1 : undefined}
                    aria-current={focused ? 'true' : undefined}
                    className={
                      focused
                        ? 'bg-amber-100 outline outline-2 outline-offset-[-2px] outline-amber-500 dark:bg-amber-950/60 dark:outline-amber-400'
                        : 'odd:bg-[var(--bg-200)]/40'
                    }
                  >
                    <td className="px-5 py-1.5 text-[var(--text-100)]">{row.name}</td>
                    <td className="px-5 py-1.5 text-right font-mono text-[13px] font-medium text-[var(--text-100)]">
                      {row.code}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export function HHStateCodeHelpButton({ state }: { state: string }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        aria-label="State abbreviations the cart uses"
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          setOpen(true)
        }}
        className="inline-flex h-3.5 w-3.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-current text-[9px] font-bold leading-none"
      >
        ?
      </button>
      {open ? <StateCodeModal state={state} onClose={() => setOpen(false)} /> : null}
    </>
  )
}
