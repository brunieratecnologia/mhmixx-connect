// Sessão persistente: por que ela caía e como é mantida agora.
//
// Sintoma relatado: o usuário marca "Manter conectado por 30 dias", mas ao
// reabrir o app (ou voltar a uma aba esquecida) aparece /login. A migração 0005
// já elevou a duração do authToken para 30 dias e o Login passa
// duration=2592000 — a expiração do token NÃO era a causa. Causas reais:
//
// 1. Nada validava/renovava a sessão: o app nunca chamava authRefresh. Tokens
//    gerados ANTES da migração 0005 (limite antigo: 14 dias) seguiam expirando,
//    e após expirar o app caía silenciosamente para /login no meio do uso.
// 2. Sem keepalive, a aba aberta há dias continuava com o mesmo token até que
//    alguma requisição falhasse com 401 — e a única reação era o ProtectedRoute
//    mandar para /login.
//
// O que este módulo faz:
// - Valida a sessão ao abrir o app com authRefresh: token válido é RENOVADO (o
//   relógio de expiração recomeça a cada uso) e o usuário atualizado entra no
//   estado; token inválido é descartado de uma vez (sem sessão fantasma).
// - Renova periodicamente (a cada 12 h) e sempre que a aba volta a ficar
//   visível, para quem deixa o app aberto por dias.
// - A persistência local do token é a padrão do SDK PocketBase JS
//   (LocalAuthStore → localStorage), que sobrevive a fechar o navegador.

import pb from '@/lib/pocketbase/client'
import type { ConnectUser } from '@/contexts/AuthContext'

const REFRESH_INTERVAL_MS = 12 * 60 * 60 * 1000 // 12 horas

/** Sessão válida no authStore? (token presente e ainda não expirado localmente) */
export function hasLocalSession(): boolean {
  return pb.authStore.isValid
}

/**
 * Valida e renova a sessão com o servidor.
 * - ok: token renovado; devolve o registro atualizado do usuário.
 * - expired: sessão não existe mais no servidor (token expirado/revogado) —
 *   o authStore já foi limpo.
 * - offline: não deu para falar com o servidor (rede); mantém a sessão local
 *   para não derrubar o usuário por instabilidade de conexão.
 */
export async function refreshSession(): Promise<
  { status: 'ok'; user: ConnectUser } | { status: 'expired' } | { status: 'offline' }
> {
  if (!pb.authStore.isValid) return { status: 'expired' }
  try {
    const auth = await pb.collection('users').authRefresh()
    return { status: 'ok', user: auth.record as ConnectUser }
  } catch (e) {
    const status = (e as { status?: number })?.status
    // 400/401/403: o servidor recusou o token — a sessão realmente acabou.
    if (status === 400 || status === 401 || status === 403) {
      pb.authStore.clear()
      return { status: 'expired' }
    }
    // Falha de rede/DNS/timeout: NÃO limpar a sessão — o usuário tenta de novo
    // quando a conexão voltar.
    return { status: 'offline' }
  }
}

/**
 * Agenda a renovação periódica. Devolve a função de limpeza (chamada no
 * unmount do provider). Renova em intervalos fixos e quando a aba volta a
 * ficar visível (usuário retornou depois de horas com a aba em segundo plano).
 */
export function startSessionKeepalive(onExpire: () => void): () => void {
  let stopped = false
  const tick = async () => {
    if (stopped || !pb.authStore.isValid) return
    const res = await refreshSession()
    if (res.status === 'expired') onExpire()
  }
  const interval = window.setInterval(tick, REFRESH_INTERVAL_MS)
  const onVisible = () => {
    if (document.visibilityState === 'visible') void tick()
  }
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    stopped = true
    window.clearInterval(interval)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
