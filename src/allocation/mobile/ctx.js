// Courier allocation phone view: shared context, tokens and pill tones (kept out of component files).
import { createContext, useContext } from 'react'
import { C } from '../../utils.js'

export const M = C.m
export const AllocCtx = createContext(null)
export const useAlloc = () => useContext(AllocCtx)
export const PILL_TONE = { Good: 'good', Sure: 'good', Ready: 'good', Watch: 'watch', Likely: 'watch', Replace: 'bad', High: 'bad', Medium: 'watch', Low: 'neutral' }
