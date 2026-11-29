import React, { createContext, useContext, useEffect, useState, useMemo } from 'react'
import pb from '@/lib/pocketbase/client'
import type { RecordModel } from 'pocketbase'

export type UserProfile = 'admin_geral' | 'gestor_unidade' | 'operador' | 'visualizador'

export interface ConnectUser extends RecordModel {
  email: string
  name: string
  profile: UserProfile
  unit_id?: string
  phone?: string
  active?: boolean
}

interface LoginOptions {
  /** "Manter conectado": gera authToken de 30 dias (duration=2592000). */
  keepLoggedIn?: boolean
}

interface AuthContextType {
  user: ConnectUser | null
  loading: boolean
  profile: UserProfile
  unitId?: string
  login: (
    email: string,
    pass: string,
    options?: LoginOptions,
  ) => Promise<{ success: boolean; error?: string }>
  logout: () => void
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<ConnectUser | null>(null)
  const [loading, setLoading] = useState<boolean>(true)

  const syncAuth = () => {
    if (pb.authStore.isValid && pb.authStore.record) {
      const rec = pb.authStore.record as ConnectUser
      setUser({
        ...rec,
        profile: (rec.profile as UserProfile) || 'visualizador',
      })
    } else {
      setUser(null)
    }
  }

  useEffect(() => {
    syncAuth()
    setLoading(false)

    return pb.authStore.onChange(() => {
      syncAuth()
    })
  }, [])

  const refreshUser = async () => {
    if (pb.authStore.isValid && pb.authStore.record?.id) {
      try {
        const updated = await pb.collection('users').getOne<ConnectUser>(pb.authStore.record.id)
        setUser({
          ...updated,
          profile: (updated.profile as UserProfile) || 'visualizador',
        })
      } catch (e) {
        console.error('Erro ao atualizar usuário:', e)
      }
    }
  }

  const login = async (email: string, pass: string, options?: LoginOptions) => {
    try {
      // PocketBase: duration do authToken em SEGUNDOS. 30 dias = 2592000 s
      // (limite máximo da coleção users foi elevado para 30 dias na migração 0005).
      const authData = await pb.collection('users').authWithPassword(email.trim(), pass, {
        ...(options?.keepLoggedIn ? { duration: 30 * 24 * 60 * 60 } : {}),
      })
      if (authData.record) {
        const u = authData.record as ConnectUser
        setUser({
          ...u,
          profile: (u.profile as UserProfile) || 'visualizador',
        })
      }
      return { success: true }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Falha ao autenticar. Verifique suas credenciais.'
      return { success: false, error: msg }
    }
  }

  const logout = () => {
    pb.authStore.clear()
    setUser(null)
  }

  const profile = useMemo<UserProfile>(() => user?.profile || 'visualizador', [user])
  const unitId = useMemo<string | undefined>(() => user?.unit_id, [user])

  return (
    <AuthContext.Provider value={{ user, loading, profile, unitId, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth deve ser usado dentro de um AuthProvider')
  }
  return context
}
