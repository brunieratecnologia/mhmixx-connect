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
const MIN_INTERVAL_BETWEEN_REFRESH_MS = 60 * 1000 // mínimo 1 min entre refreshes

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
    // 400/401: o servidor recusou o token — a sessão realmente acabou.
    // 403 NÃO limpa: um 403 isolado (regra de coleção, instabilidade momentânea
    // do backend) não prova que o token é inválido, e derrubar o usuário por
    // isso era uma das causas de "caiu para /login de novo". Só 401/400 recusam
    // o token em si (PocketBase devolve 401 para token expirado/inválido no
    // auth-refresh).
    if (status === 400 || status === 401) {
      pb.authStore.clear()
      return { status: 'expired' }
    }
    // Falha de rede/DNS/timeout/5xx/403: NÃO limpar a sessão — o usuário tenta
    // de novo quando a conexão voltar (keepalive/visibilidade renovam).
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
  // Marca a hora do último refresh CONCLUÍDO, para o tick/visibilidade não
  // dispararem dois authRefresh concorrentes (o segundo invalida o token do
  // primeiro — com duas abas, era um caminho para derrubar a sessão).
  let lastRefreshAt = 0
  let inFlight = false
  const tick = async () => {
    if (stopped || inFlight || !pb.authStore.isValid) return
    inFlight = true
    try {
      const res = await refreshSession()
      if (res.status === 'expired') onExpire()
    } finally {
      lastRefreshAt = Date.now()
      inFlight = false
      // Reagenda a renovação proativa com base no NOVO "exp" do token.
      checkExpiry()
    }
  }
  const interval = window.setInterval(tick, REFRESH_INTERVAL_MS)
  const expiryTimer: { current: number | null } = { current: null }
  // Além do refresh periódico, renova de forma PROATIVA quando o token
  // localmente conhecido está perto de vencer (aba aberta por dias): o PocketBase
  // guarda "exp" no record após authRefresh. Sem isso, uma aba esquecida só
  // percebia a expiração quando alguma requisição já tinha falhado com 401.
  const checkExpiry = () => {
    if (stopped || !pb.authStore.isValid) return
    const exp = (pb.authStore.record as { exp?: number } | undefined)?.exp
    if (!exp) return
    const msLeft = exp * 1000 - Date.now()
    if (expiryTimer.current) window.clearTimeout(expiryTimer.current)
    if (msLeft <= 0) {
      // Expirou de verdade: valida com o servidor (o servidor decide).
      void tick()
    } else {
      // Vence antes do próximo tick de 12 h: agenda renovação 5 min antes.
      const maxDelay = Math.min(msLeft, REFRESH_INTERVAL_MS)
      const delay = Math.max(Math.min(maxDelay - 5 * 60 * 1000, maxDelay), 0)
      expiryTimer.current = window.setTimeout(() => {
        expiryTimer.current = null
        if (!stopped && pb.authStore.isValid) void tick()
      }, delay)
    }
  }
  checkExpiry()
  const onVisible = () => {
    if (document.visibilityState === 'visible') {
      // Evita dois refreshes concorrentes ao voltar para a aba logo após um tick.
      if (Date.now() - lastRefreshAt > MIN_INTERVAL_BETWEEN_REFRESH_MS) void tick()
    }
  }
  document.addEventListener('visibilitychange', onVisible)
  // Troca de token (login em qualquer aba, authRefresh concluído): reagenda a
  // renovação proativa para o novo "exp" — cobre o login feito DEPOIS do mount
  // do provider, que de outro modo só seria renovado no próximo tick de 12 h.
  const unsubStoreChange = pb.authStore.onChange(() => {
    if (!stopped) checkExpiry()
  })
  return () => {
    stopped = true
    window.clearInterval(interval)
    if (expiryTimer.current) window.clearTimeout(expiryTimer.current)
    document.removeEventListener('visibilitychange', onVisible)
    unsubStoreChange()
  }
}
