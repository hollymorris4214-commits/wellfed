import { useSyncExternalStore } from 'react'

const query = '(max-width: 760px), (max-width: 950px) and (max-height: 500px)'
function subscribe(listener) {
  const media = window.matchMedia(query)
  media.addEventListener('change', listener)
  return () => media.removeEventListener('change', listener)
}
export const usePhone = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
