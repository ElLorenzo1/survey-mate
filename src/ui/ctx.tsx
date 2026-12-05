import { createContext, useContext } from 'react'
import { Job, Point } from '../model'
import { Mark } from '../providers/types'
export type Screen = 'home' | 'marks' | 'lot' | 'scan' | 'convert' | 'job' | 'points' | 'export' | 'settings' | 'reports'
export interface Ctx {
  job: Job | null; setJob: (j: Job | null) => void; update: (f: (j: Job) => Job) => void
  go: (s: Screen) => void; addPoints: (p: Point[], msg?: string) => void; addMark: (m: Mark) => void
  toast: (m: string) => void
}
export const AppCtx = createContext<Ctx>(null as any)
export const useApp = () => useContext(AppCtx)
