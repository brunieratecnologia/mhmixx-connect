import React, { createContext, useContext, useEffect, useState, useMemo } from 'react'
import pb from '@/lib/pocketbase/client'
import { hasLocalSession, refreshSession, startSessionKeepalive } from '@/lib/session'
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
  /** true enquanto a sessão salva está sendo validada com o servidor (boot). */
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
    // O token vive no localStorage (padrão do SDK PocketBase JS) e sobrevive a
    // fechar o navegador. Ao abrir o app, a sessão salva é VALIDADA com o
    // servidor (authRefresh): válida → renovada (o relógio de 30 dias recomeça)
    // e o usuário atualizado entra no estado; expirada → descartada de uma vez
    // (sem sessão fantasma que renderiza telas e depois cai para /login);
    // offline → mantém a sessão local e segue.
    syncAuth()

    let cancelled = false
    const boot = async () => {
      if (hasLocalSession()) {
        const res = await refreshSession()
        if (cancelled) return
        if (res.status === 'ok') {
          const u = res.user
          setUser({
            ...u,
            profile: (u.profile as UserProfile) || 'visualizador',
          })
        } else if (res.status === 'expired') {
          setUser(null)
        }
      }
      if (!cancelled) setLoading(false)
    }
    void boot()

    const unsubscribe = pb.authStore.onChange(() => {
      syncAuth()
    })

    // Renovação periódica (12 h + aba visível): se a sessão expirar com o app
    // aberto, limpa o estado e o ProtectedRoute encaminha para /login.
    const stopKeepalive = startSessionKeepalive(() => setUser(null))

    return () => {
      cancelled = true
      unsubscribe()
      stopKeepalive()
    }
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

  const value = useMemo(
    () => ({ user, loading, profile, unitId, login, logout, refreshUser }),
    [user, loading, profile, unitId],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth deve ser usado dentro de um AuthProvider')
  }
  return context
}
