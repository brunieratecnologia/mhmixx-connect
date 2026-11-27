import React, { createContext, useContext, useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'

export interface Unit {
  id: string
  code: string
  name: string
  description?: string
  active?: boolean
}

interface UnitContextType {
  units: Unit[]
  selectedUnitId: string // 'all' or specific unit id
  setSelectedUnitId: (id: string) => void
  loadingUnits: boolean
  refreshUnits: () => Promise<void>
}

const UnitContext = createContext<UnitContextType | undefined>(undefined)

export const UnitProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, profile } = useAuth()
  const [units, setUnits] = useState<Unit[]>([])
  const [selectedUnitId, setSelectedUnitId] = useState<string>('all')
  const [loadingUnits, setLoadingUnits] = useState<boolean>(true)

  const fetchUnits = async () => {
    if (!pb.authStore.isValid) {
      setUnits([])
      setLoadingUnits(false)
      return
    }

    try {
      const records = await pb.collection('units').getFullList<Unit>({
        sort: 'code',
      })
      setUnits(records)

      // Se for gestor de unidade, fixa na unidade dele
      if (profile === 'gestor_unidade' && user?.unit_id) {
        setSelectedUnitId(user.unit_id)
      } else if (profile === 'admin_geral') {
        // default all
      } else if (user?.unit_id) {
        setSelectedUnitId(user.unit_id)
      }
    } catch (e) {
      console.error('Erro ao carregar unidades:', e)
    } finally {
      setLoadingUnits(false)
    }
  }

  useEffect(() => {
    fetchUnits()
  }, [user, profile])

  return (
    <UnitContext.Provider
      value={{
        units,
        selectedUnitId,
        setSelectedUnitId,
        loadingUnits,
        refreshUnits: fetchUnits,
      }}
    >
      {children}
    </UnitContext.Provider>
  )
}

export function useUnit() {
  const context = useContext(UnitContext)
  if (!context) {
    throw new Error('useUnit deve ser usado dentro de um UnitProvider')
  }
  return context
}
