'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronUp, ExternalLink } from 'lucide-react'
import { campusIssueUrl } from '@/lib/site'
import { MAX_AUTHOR_LENGTH, MAX_IDEA_LENGTH, validateAuthor, validateIdea } from '@/lib/ssn-requests/input'
import { savedCalled } from '@/lib/ssn-world/my-name'
import type { SheetProps } from './panels'
import { coveredBy } from './social-read'
import { button, focus } from './ui'

type RequestItem = {
  id: number
  idea: string
  author: string
  votes: number
  voted: boolean
  mine: boolean
  createdAt: string
}

type Sort = 'top' | 'newest'

const field = `min-h-11 w-full min-w-0 rounded-lg border border-white/30 bg-[#1b2228] px-3 text-base text-white placeholder:text-white/45 ${focus}`

function age(iso: string, now: number) {
  const minutes = Math.floor(Math.max(0, now - Date.parse(iso)) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

/** Keeps the panel above a phone's on-screen keyboard while typing. */
function useKeyboard(inside: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport
    const dialog = inside.current?.closest('dialog')
    if (!view || !dialog) return
    const fit = () => {
      const covered = coveredBy(window.innerHeight, view)
      dialog.style.marginBottom = covered ? `${covered}px` : ''
      dialog.style.maxHeight = dialog.style.height = covered ? `${Math.max(180, Math.round(view.height) - 12)}px` : ''
    }
    fit()
    view.addEventListener('resize', fit)
    view.addEventListener('scroll', fit)
    return () => {
      view.removeEventListener('resize', fit)
      view.removeEventListener('scroll', fit)
      dialog.style.marginBottom = dialog.style.maxHeight = dialog.style.height = ''
    }
  }, [inside])
}

/** Suggest something for the campus, and upvote ideas from everybody else. */
export default function Requests({ world }: SheetProps) {
  const root = useRef<HTMLDivElement>(null)
  useKeyboard(root)

  const [requests, setRequests] = useState<RequestItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [sort, setSort] = useState<Sort>('top')

  const [idea, setIdea] = useState('')
  const [author, setAuthor] = useState(() => savedCalled().slice(0, MAX_AUTHOR_LENGTH))
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [voting, setVoting] = useState<Record<number, boolean>>({})
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let gone = false
    fetch('/api/ssn/requests', { cache: 'no-store' })
      .then(async response => {
        const data = (await response.json().catch(() => null)) as { requests?: RequestItem[]; error?: string } | null
        if (gone) return
        if (!response.ok || !Array.isArray(data?.requests)) {
          setLoadError(data?.error || 'could not load ideas just now')
          return
        }
        setRequests(data.requests)
        setNow(Date.now())
      })
      .catch(() => {
        if (!gone) setLoadError('no signal. could not reach the list')
      })
      .finally(() => {
        if (!gone) setLoading(false)
      })
    return () => {
      gone = true
    }
  }, [attempt])

  const retry = () => {
    setLoading(true)
    setLoadError('')
    setAttempt(count => count + 1)
  }

  const shown = useMemo(() => {
    const copy = [...requests]
    if (sort === 'newest') {
      copy.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id)
    } else {
      copy.sort((a, b) => b.votes - a.votes || Date.parse(b.createdAt) - Date.parse(a.createdAt))
    }
    return copy
  }, [requests, sort])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (sending) return
    setError('')
    setNotice('')

    const checkedIdea = validateIdea(idea)
    if (checkedIdea.error) {
      setError(checkedIdea.error)
      return
    }
    const checkedAuthor = validateAuthor(author)
    if (checkedAuthor.error) {
      setError(checkedAuthor.error)
      return
    }

    setSending(true)
    try {
      const response = await fetch('/api/ssn/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idea: checkedIdea.idea, author: checkedAuthor.author }),
      })
      const data = (await response.json().catch(() => null)) as { request?: RequestItem; error?: string } | null
      if (!response.ok || !data?.request) {
        setError(data?.error || 'could not send your request. try again')
        return
      }
      setRequests(current => [data.request!, ...current.filter(item => item.id !== data.request!.id)])
      setNow(Date.now())
      setIdea('')
      setSort('newest')
      setNotice('sent. sanjai can see it now')
      world.stage.bus.emit('sound', { kind: 'paper', at: world.stage.player.position })
    } catch {
      setError('it did not get through. blame the signal, and try again')
    } finally {
      setSending(false)
    }
  }

  const toggleVote = async (item: RequestItem) => {
    if (voting[item.id]) return
    const nextVoted = !item.voted
    const previous = { votes: item.votes, voted: item.voted }

    setError('')
    setVoting(current => ({ ...current, [item.id]: true }))
    setRequests(current =>
      current.map(entry =>
        entry.id === item.id
          ? { ...entry, voted: nextVoted, votes: Math.max(0, entry.votes + (nextVoted ? 1 : -1)) }
          : entry,
      ),
    )

    try {
      const response = await fetch('/api/ssn/requests', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, voted: nextVoted }),
      })
      const data = (await response.json().catch(() => null)) as { id?: number; votes?: number; voted?: boolean; error?: string } | null
      if (!response.ok || typeof data?.votes !== 'number' || typeof data?.voted !== 'boolean') {
        throw new Error(data?.error || 'could not save your vote')
      }
      setRequests(current =>
        current.map(entry => (entry.id === item.id ? { ...entry, votes: data.votes!, voted: data.voted! } : entry)),
      )
    } catch (caught) {
      setRequests(current =>
        current.map(entry => (entry.id === item.id ? { ...entry, ...previous } : entry)),
      )
      setError(caught instanceof Error ? caught.message : 'could not save your vote')
    } finally {
      setVoting(current => {
        const next = { ...current }
        delete next[item.id]
        return next
      })
    }
  }

  const left = MAX_IDEA_LENGTH - Array.from(idea).length

  return (
    <div ref={root} className="grid gap-4">
      <form onSubmit={submit} className="grid gap-2.5 border-b border-white/15 pb-4">
        <div>
          <label htmlFor="ssn-request-idea" className="mb-1 block text-xs text-white/70">your idea</label>
          <textarea
            id="ssn-request-idea"
            value={idea}
            onChange={event => {
              setIdea(event.target.value.replace(/\n/g, ' '))
              if (error) setError('')
            }}
            rows={2}
            maxLength={MAX_IDEA_LENGTH}
            placeholder="add a cricket pitch, let us race buses..."
            autoComplete="off"
            aria-describedby="ssn-request-left"
            className={`${field} block resize-none py-2.5 leading-snug`}
          />
          <div className="mt-1 flex items-center justify-between gap-2 text-xs">
            <span className="text-white/60">everybody on campus can see and upvote it</span>
            <span id="ssn-request-left" className={`shrink-0 tabular-nums ${left < 25 ? 'text-[#ffcf4a]' : 'text-white/60'}`}>{left} left</span>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[9rem] flex-1">
            <span className="mb-1 block text-xs text-white/70">your name (optional)</span>
            <input
              id="ssn-request-author"
              value={author}
              onChange={event => {
                setAuthor(event.target.value)
                if (error) setError('')
              }}
              maxLength={MAX_AUTHOR_LENGTH}
              placeholder="someone on campus"
              autoComplete="nickname"
              className={field}
            />
          </label>
          <button type="submit" disabled={sending || !idea.trim()} className={`${button.main} shrink-0`}>
            {sending ? 'sending' : 'send request'}
          </button>
        </div>
        <p role="alert" className="text-xs leading-snug text-[#ffb0a5] empty:hidden">{error}</p>
        <p role="status" className="text-xs leading-snug text-[#a6efba] empty:hidden">{notice}</p>
      </form>

      <div className="grid gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-white/75">
            {loading ? 'looking up ideas…' : `${requests.length} ${requests.length === 1 ? 'idea' : 'ideas'}`}
          </h3>
          {requests.length > 1 && (
            <div role="group" aria-label="sort ideas" className="flex gap-1 text-xs">
              {(['top', 'newest'] as const).map(mode => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={sort === mode}
                  onClick={() => setSort(mode)}
                  className={`min-h-8 touch-manipulation rounded-md border px-2.5 transition-colors ${sort === mode ? 'border-[#ffcf4a] bg-[#ffcf4a] font-semibold text-neutral-950' : 'border-white/20 text-white/75 hover:bg-white/10'} ${focus}`}
                >
                  {mode}
                </button>
              ))}
            </div>
          )}
        </div>

        {loadError ? (
          <div role="alert" className="flex items-center gap-3 rounded-lg border border-white/15 bg-white/5 px-3 py-3 text-xs text-white/80">
            <p className="flex-1">{loadError}</p>
            <button type="button" onClick={retry} className={`${button.quiet} shrink-0 px-3`}>try again</button>
          </div>
        ) : !loading && shown.length === 0 ? (
          <p className="rounded-lg border border-dashed border-white/25 px-4 py-6 text-center text-xs text-white/70">
            nothing asked for yet. drop the first idea above
          </p>
        ) : (
          <ul className="grid gap-2">
            {shown.map(item => (
              <li key={item.id} className="flex items-start gap-2.5 rounded-lg border border-white/15 bg-white/[0.04] p-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-snug text-white [overflow-wrap:anywhere]">{item.idea}</p>
                  <p className="mt-1 text-xs text-white/60">
                    {item.author || 'someone on campus'} · {age(item.createdAt, now)}
                    {item.mine && <span className="ml-1.5 text-[#ffcf4a]">· yours</span>}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!!voting[item.id]}
                  aria-pressed={item.voted}
                  aria-label={`${item.voted ? 'remove vote' : 'upvote'}, ${item.votes}`}
                  onClick={() => void toggleVote(item)}
                  className={`grid min-h-11 min-w-11 shrink-0 touch-manipulation place-items-center content-center rounded-lg border px-2 py-1 text-xs font-semibold tabular-nums transition-colors ${item.voted ? 'border-[#ffcf4a] bg-[#ffcf4a]/15 text-[#ffcf4a]' : 'border-white/25 text-white/85 hover:bg-white/10'} ${focus}`}
                >
                  <ChevronUp size={15} aria-hidden="true" />
                  <span>{item.votes}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="flex items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs text-white/65">
        <span>want to build it yourself?</span>
        <a
          href={campusIssueUrl}
          target="_blank"
          rel="noopener"
          className={`inline-flex min-h-9 touch-manipulation items-center gap-1 rounded-md px-2 font-semibold text-[#ffcf4a] underline underline-offset-2 ${focus}`}
        >
          open on github<ExternalLink size={13} aria-hidden="true" />
        </a>
      </p>
    </div>
  )
}
