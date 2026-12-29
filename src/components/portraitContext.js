import { createContext } from 'react'
import { stockPortraits } from '../utils/portraits'
export const PortraitContext = createContext({ current: stockPortraits[0] })
