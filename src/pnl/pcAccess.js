import { createContext, useContext } from 'react'

// Product Cost sources the signed-in person may open (App.jsx works them out from permissionTree.productCostSources and
// passes them to ProductCostPage, which provides them here). Every source tab bar / chip row shows only these.
export const ALL_PC_SOURCES = ['overall', 'domestic', 'import', 'inhouse', 'packaging']
export const PcSourcesContext = createContext(ALL_PC_SOURCES)
export const usePcSources = () => useContext(PcSourcesContext) || ALL_PC_SOURCES
