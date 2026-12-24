import { createContext } from 'react'

// The previous-period summary of the Sales page ({ pr, prev, loading, failed }), shared with the phone / tablet channel tabs
// so each one reads its headline changes from the same source as the desktop headline card (SalesPage supplies it).
export const SalesPrevContext = createContext(null)
