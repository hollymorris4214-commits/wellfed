import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

/**
 * Native modal semantics keep background content inert and Tab inside the dialog.
 * Keep `open` controlled by the caller; Escape requests `onClose` just like Cancel.
 */
export default function Dialog({
  open = true,
  onClose,
  children,
  label,
  labelledBy,
  className = '',
  initialFocusRef,
}) {
  const dialogRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const dialog = dialogRef.current
    if (!dialog) return undefined
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (!dialog.open) dialog.showModal()

    const target =
      initialFocusRef?.current ??
      dialog.querySelector('[data-autofocus], [autofocus]') ??
      dialog.querySelector(
        'input:not([disabled]), textarea:not([disabled]), select:not([disabled])',
      ) ??
      dialog.querySelector('button:not([disabled]), a[href]') ??
      dialog
    target.focus({ preventScroll: true })

    return () => {
      if (dialog.open) dialog.close()
      document.body.style.overflow = previousOverflow
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true })
      }
    }
  }, [open, initialFocusRef])

  if (!open) return null

  return createPortal(
    <dialog
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-modal="true"
      className={`wellfed-dialog ${className}`.trim()}
      onCancel={(event) => {
        event.preventDefault()
        onClose?.()
      }}
      ref={dialogRef}
      tabIndex={-1}
    >
      {children}
    </dialog>,
    document.body,
  )
}
