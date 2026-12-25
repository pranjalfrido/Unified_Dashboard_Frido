import { useState } from 'react'
import { ThumbsUp, ThumbsDown } from '@phosphor-icons/react'
import { supabase } from '../supabase.js'
import { sendRating } from './mockData.js'

// 👍 / 👎 under a NavAI answer: logged with the question and the answer (scrubbed on the connector) for the weekly review.
export default function AnswerRating({ question, answer, path = 'ask', className = '' }) {
  const [state, setState] = useState(null) // null | 'up' | 'down' | 'sending' | 'error'
  if (!question || !answer) return null
  const rate = async rating => {
    if (state && state !== 'error') return
    setState('sending')
    const { data } = await supabase.auth.getSession().catch(() => ({ data: null }))
    const ok = await sendRating({ rating, question, answer, path, callerToken: data?.session?.access_token })
    setState(ok ? rating : 'error')
  }
  if (state === 'up' || state === 'down') {
    return <div className={`af-rating af-rating-done ${className}`} data-testid="answer-rating-done">{state === 'up' ? 'Thanks!' : 'Thanks — flagged for review.'}</div>
  }
  return (
    <div className={`af-rating ${className}`} data-testid="answer-rating">
      <button type="button" className="af-action-btn" aria-label="Good answer" disabled={state === 'sending'} onClick={() => rate('up')}><ThumbsUp size={13} /></button>
      <button type="button" className="af-action-btn" aria-label="Wrong or unhelpful answer" disabled={state === 'sending'} onClick={() => rate('down')}><ThumbsDown size={13} /></button>
      {state === 'error' && <span className="af-rating-err">Couldn't save — try again</span>}
    </div>
  )
}
