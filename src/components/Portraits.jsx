import { useState, useEffect, useContext } from 'react'
import {
  portraitStore,
  portraitSource,
  stockPortraits,
} from '../utils/portraits'
import { PortraitContext } from './portraitContext'
import Dialog from './Dialog'
import './seasons.css'

const base = import.meta.env.BASE_URL
const unavailable =
  'Portraits cannot be saved in this browser. You can still choose a built-in portrait for this visit.'

export default function Portraits({ children }) {
  const [state, setState] = useState({
    profiles: stockPortraits,
    current: stockPortraits[0],
  })
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    portraitStore()
      .then((saved) => {
        if (active) setState(saved)
      })
      .catch(() => {
        if (active) setError(unavailable)
      })
      .finally(() => {
        if (active) {
          setLoaded(true)
          setBusy(false)
        }
      })
    return () => {
      active = false
    }
  }, [])
  async function change(operation) {
    setBusy(true)
    try {
      setState(await portraitStore(operation))
      setError('')
      return true
    } catch {
      if (operation.add || operation.remove || operation.rename) {
        setError(
          'Could not save your changes. Check browser storage and try again.',
        )
      } else {
        setError(unavailable)
        setState((old) => ({
          ...old,
          current:
            old.profiles.find((p) => p.id === operation.select) || old.current,
        }))
      }
      return false
    } finally {
      setBusy(false)
    }
  }
  return (
    <PortraitContext.Provider value={{ ...state, busy, error, change }}>
      {loaded ? (
        children(state.current.id)
      ) : (
        <p role="status">Opening your journal…</p>
      )}
    </PortraitContext.Provider>
  )
}

async function readIcon(file) {
  if (!file?.size) return null
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size > 8 * 1024 * 1024
  )
    throw Error('Choose a PNG, JPEG or WebP up to 8 MB per picture.')
  const bitmap = await createImageBitmap(file)
  bitmap.close()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function ProfilePicker({ disabled }) {
  const { profiles, current, change, busy, error } = useContext(PortraitContext)
  const [open, setOpen] = useState(false)
  const [remove, setRemove] = useState(null)
  const [issue, setIssue] = useState('')
  const [reading, setReading] = useState(false)
  const close = () => {
    setOpen(false)
    setRemove(null)
    setIssue('')
  }
  async function add(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const label = form.get('label').trim()
    if (
      !label ||
      profiles.some((p) => p.label.toLowerCase() === label.toLowerCase())
    )
      return setIssue('Choose a name that isn’t already in the list.')
    setIssue('')
    setReading(true)
    try {
      const [calm, low, bright] = await Promise.all(
        ['calm', 'low', 'bright'].map((pose) => readIcon(form.get(pose))),
      )
      if (!calm) throw Error('Choose a main picture.')
      const id = crypto.randomUUID()
      if (
        await change({
          select: id,
          add: { id, label, images: { calm, low, bright } },
        })
      )
        close()
    } catch (e) {
      setIssue(
        e.name === 'Error'
          ? e.message
          : 'Unable to read that image. Try another picture.',
      )
    } finally {
      setReading(false)
    }
  }
  return (
    <>
      <button
        disabled={disabled}
        className="profile-trigger"
        aria-haspopup="dialog"
        aria-label={'Choose profile, currently ' + current.label}
        onClick={() => setOpen(true)}
      >
        <img src={portraitSource(current, 'calm', base)} alt="" />
        <span className="profile-name">
          {current.label === 'Original' ? 'Profile' : current.label}
        </span>{' '}
        <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <Dialog
          label="Choose a profile"
          className="profile-dialog"
          onClose={close}
        >
          <header>
            <h2>Choose a profile</h2>
            <button onClick={close}>Done</button>
          </header>
          <p>
            Each profile has its own journal on this device. Anyone with access
            to this browser can switch profiles.
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="portrait-list">
            {profiles.map((profile) => (
              <button
                key={profile.id}
                disabled={busy || reading}
                aria-pressed={current.id === profile.id}
                onClick={async () => {
                  if (await change({ select: profile.id })) close()
                }}
              >
                <img src={portraitSource(profile, 'calm', base)} alt="" />
                {current.id === profile.id ? '✓ ' : ''}
                {profile.label}
              </button>
            ))}
          </div>
          <details>
            <summary>Rename current profile</summary>
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                const label = new FormData(e.currentTarget).get('name').trim()
                if (
                  !label ||
                  profiles.some(
                    (p) =>
                      p.id !== current.id &&
                      p.label.toLowerCase() === label.toLowerCase(),
                  )
                ) {
                  setIssue('Please enter a unique name.')
                  return
                }
                if (await change({ rename: { id: current.id, label } })) close()
              }}
            >
              <label>
                Profile name
                <input
                  name="name"
                  defaultValue={current.label}
                  required
                  maxLength={30}
                />
              </label>
              <button disabled={busy}>Save name</button>
              {issue && <p role="alert">{issue}</p>}
            </form>
          </details>
          {current.images && (
            <div>
              {remove === current.id ? (
                <>
                  <p>Remove {current.label}’s pictures from this browser?</p>
                  <button
                    disabled={busy}
                    onClick={async () => {
                      await change({
                        add: { ...current, images: null, custom: true },
                      })
                      setRemove(null)
                    }}
                  >
                    Remove pictures
                  </button>{' '}
                  <button onClick={() => setRemove(null)}>Keep</button>
                </>
              ) : (
                <button
                  className="text-button"
                  onClick={() => setRemove(current.id)}
                >
                  Remove selected portrait
                </button>
              )}
            </div>
          )}
          <details>
            <summary>Add a family portrait</summary>
            <p>
              Saved in this browser only. For another device, share the picture
              file separately. Journal backups exclude portraits.
            </p>
            <form onSubmit={add}>
              <label>
                Display name
                <input
                  name="label"
                  required
                  maxLength={30}
                  autoComplete="off"
                />
              </label>
              <label>
                Main picture
                <input
                  type="file"
                  name="calm"
                  accept="image/png,image/jpeg,image/webp"
                  required
                />
              </label>
              <small>
                PNG, JPEG or WebP up to 8 MB each. A square picture works best.
              </small>
              <details>
                <summary>Optional expressions</summary>
                <p>
                  Without extra pictures, the main portrait stays the same as
                  progress changes.
                </p>
                <label>
                  Low
                  <input
                    type="file"
                    name="low"
                    accept="image/png,image/jpeg,image/webp"
                  />
                </label>
                <label>
                  On track
                  <input
                    type="file"
                    name="bright"
                    accept="image/png,image/jpeg,image/webp"
                  />
                </label>
              </details>
              {issue && <p role="alert">{issue}</p>}
              <button disabled={busy || reading} className="primary-action">
                {busy || reading ? 'Saving…' : 'Save and use portrait'}
              </button>
            </form>
          </details>
        </Dialog>
      )}
    </>
  )
}
