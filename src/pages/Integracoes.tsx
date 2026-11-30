import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { logAudit } from '@/lib/audit'
import { useConnectorStatus } from '@/hooks/useConnectorStatus'
import { buildConnectorFiles, isStoredHash } from '@/lib/connectorPackage'
import { loadStoredKey, saveStoredKey, clearStoredKey } from '@/lib/connectorKeyStore'
import { sha256Hex } from '@/lib/sha256'
import { createZip, downloadZip } from '@/lib/zip'
import { formatPhoneDisplay } from '@/lib/phone'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Usb,
  Smartphone,
  Clock,
  Send,
  CalendarClock,
  Hourglass,
  AlertTriangle,
  Download,
  KeyRound,
  Pause,
  Play,
  FlaskConical,
  Ban,
  ShieldAlert,
  RefreshCw,
  Workflow,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Info,
  Lock,
  Check,
  Rocket,
} from 'lucide-react'

function fmtDateTime(value?: string | null) {
  if (!value) return '—'
  const d = new Date(value)
  if (isNaN(d.getTime())) return value
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

function StatusBadge({
  ok,
  offline,
  children,
}: {
  ok?: boolean
  offline?: boolean
  children: React.ReactNode
}) {
  const cls = ok
    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
    : offline
      ? 'bg-red-50 text-red-700 border-red-300'
      : 'bg-amber-50 text-amber-800 border-amber-300'
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${cls}`}
    >
      {children}
    </span>
  )
}

function StatCard({
  icon,
  label,
  value,
  alert,
}: {
  icon: React.ReactNode
  label: string
  value: string
  alert?: boolean
}) {
  return (
    <div
      className="rounded-xl border p-4 flex flex-col gap-1 shadow-sm"
      style={{
        backgroundColor: '#FFFDF8',
        borderColor: alert ? 'rgba(220,38,38,0.35)' : 'rgba(189,163,210,0.3)',
      }}
    >
      <span className="text-[11px] font-semibold text-[#302338]/70 flex items-center gap-1.5">
        {icon}
        {label}
      </span>
      <span
        className={`text-sm font-bold leading-snug break-words ${alert ? 'text-red-700' : 'text-[#302338]'}`}
      >
        {value}
      </span>
    </div>
  )
}

export default function Integracoes() {
  const { data, queue, counts, loading, refreshing, refresh } = useConnectorStatus()
  const { unitId: authUnitId, profile } = useAuth()

  // Chave de integração (exibida uma única vez após gerar)
  const [newKey, setNewKey] = useState<string | null>(null)
  // Chave em TEXTO PURO desta sessão, usada para embutir no config.json do ZIP.
  // O backend guarda apenas o hash: a chave pura NUNCA pode ser recuperada depois.
  // Ela é gravada no localStorage do navegador na geração (connectorKeyStore) e
  // recarregada daqui — relogar NÃO perde mais a chave, o download nunca sai
  // "(sem chave)" se o admin baixou/gerou nesta máquina.
  const [packageKey, setPackageKey] = useState<string | null>(null)
  // Chave pura recuperada do localStorage (diferente da da sessão => divergência).
  const [storedKey, setStoredKey] = useState<string | null>(null)
  const [showKey, setShowKey] = useState(false)
  const [keyBusy, setKeyBusy] = useState(false)
  const [revokeOpen, setRevokeOpen] = useState(false)
  const [revokeBusy, setRevokeBusy] = useState(false)
  const [keyMsg, setKeyMsg] = useState<{ ok: boolean; text: string } | null>(null)

  // Pausa / retomada de envios
  const [pauseOpen, setPauseOpen] = useState(false)
  const [resumeOpen, setResumeOpen] = useState(false)
  const [pauseBusy, setPauseBusy] = useState(false)

  // Download do pacote do conector
  const [downloadBusy, setDownloadBusy] = useState(false)
  const [downloadMsg, setDownloadMsg] = useState<{ ok: boolean; text: string } | null>(null)

  // Envio de teste
  const [testOpen, setTestOpen] = useState(false)
  const [testBusy, setTestBusy] = useState(false)
  const [testContact, setTestContact] = useState('')
  const [testText, setTestText] = useState(
    'MHMIXX CONNECT v0.0.11 — mensagem de teste do conector local de WhatsApp. Se você recebeu esta mensagem, a integração está funcionando.',
  )
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [contacts, setContacts] = useState<Array<{ id: string; name: string; phone: string }>>([])
  // Carregamento dos contatos do modal de teste: estado visível em vez de lista
  // vazia silenciosa. Se a requisição falhar (sessão expirada, rede etc.), o
  // modal mostra uma mensagem de erro em PT-BR orientando a refazer o login.
  const [contactsLoading, setContactsLoading] = useState(false)
  const [contactsError, setContactsError] = useState<string | null>(null)
  const [contactsRetry, setContactsRetry] = useState(0)
  // "Atualizado!" temporário do botão Atualizar status (feedback de conclusão).
  const [refreshDone, setRefreshDone] = useState(false)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const hasKey = Boolean(data?.integration_key)

  // Verificação REAL de divergência: sha256(chave salva no localStorage) tem de
  // ser IGUAL ao hash ativo do backend. O backend guarda $security.sha256(raw),
  // o algoritmo aqui é o mesmo. Se o hash calculado divergir, a chave salva
  // já foi revogada/trocada em outro lugar — o download é bloqueado com aviso
  // para gerar nova chave.
  const [savedKeyMatchesServer, setSavedKeyMatchesServer] = useState<boolean | null>(null)
  useEffect(() => {
    let cancelled = false
    const saved = loadStoredKey()
    setStoredKey(saved)
    if (!saved) {
      setSavedKeyMatchesServer(null)
      return
    }
    const activeHash = data?.integration_key
    if (!activeHash) {
      setSavedKeyMatchesServer(null)
      return
    }
    if (saved === activeHash || isStoredHash(saved)) {
      // Estado dessincronizado (valor salvo É um hash): tratar como divergente.
      setSavedKeyMatchesServer(false)
      return
    }
    sha256Hex(saved)
      .then((hash) => {
        if (!cancelled) setSavedKeyMatchesServer(hash === activeHash)
      })
      .catch(() => {
        if (!cancelled) setSavedKeyMatchesServer(false)
      })
    return () => {
      cancelled = true
    }
  }, [data?.integration_key])

  // Divergência: chave salva localmente NÃO corresponde ao hash ativo.
  const keyMismatch = Boolean(hasKey && storedKey && savedKeyMatchesServer === false && !packageKey)
  // Chave pronta para embutir no pacote: a da sessão OU a salva que confere
  // com o hash do servidor.
  const effectiveKey = packageKey ?? (savedKeyMatchesServer ? storedKey : null)
  const keySourceIsSession = Boolean(packageKey)
  // Carrega a lista de contatos do modal. A chamada é tolerante a aborto
  // (getFullList usa AutoRefresh com AbortController; um descarte de render não
  // é erro e não pode aparecer como falha) e mostra o motivo REAL da falha —
  // "Verifique sua conexão" só aparece quando a requisição de fato não
  // respondeu, não para qualquer exceção do caminho.
  const loadTestContacts = useCallback(
    async (signal?: AbortSignal) => {
      setContactsLoading(true)
      setContactsError(null)
      // Filtro de unidade do perfil: gestor de unidade só vê os contatos da sua
      // unidade; administrador geral vê todos. O modal nunca assume mais do que
      // a regra da coleção (contacts.list = autenticado) devolve.
      const filter =
        profile === 'gestor_unidade' && authUnitId
          ? pb.filter('active = true && unit = {:unitId}', { unitId: authUnitId })
          : pb.filter('active = true')
      try {
        const recs = await pb.collection('contacts').getFullList<{
          id: string
          name: string
          phone: string
        }>({
          filter,
          sort: 'name',
          fields: 'id,name,phone',
          signal,
        })
        // CAUSA DO BUG "e.get is not a function" CORRIGIDA: o SDK PocketBase
        // deste projeto devolve os registros como objetos simples (mesmo padrão
        // de Contatos.tsx e useConnectorStatus.ts) — os campos se leem direto
        // (r.name, r.phone). O antigo r.get('name') é API de OUTRA versão do
        // SDK e não existe aqui, o que estourava no .map e caía no catch como
        // "Motivo: e.get is not a function" — mesmo com a requisição 200.
        setContacts(
          recs.map((r) => ({
            id: r.id,
            name: String(r.name ?? ''),
            phone: String(r.phone ?? ''),
          })),
        )
        setContactsLoading(false)
      } catch (e: unknown) {
        // Aborto (fechar o modal, re-render, nova tentativa): estado neutro,
        // NÃO é erro — o modal simplesmente continua de onde parou.
        if (signal?.aborted || (e as { name?: string })?.name === 'AbortError') {
          setContactsLoading(false)
          return
        }
        console.error('Erro ao carregar contatos do modal de teste:', e)
        setContacts([])
        const status = (e as { status?: number })?.status
        setContactsError(
          status === 401 || status === 403
            ? 'Sua sessão expirou. Faça login novamente para carregar os contatos.'
            : status === 0
              ? 'Não foi possível falar com o servidor. Verifique sua conexão e tente novamente.'
              : 'Não foi possível carregar os contatos. Motivo: ' +
                (e instanceof Error ? e.message : String(e)) +
                '. Tente novamente.',
        )
        setContactsLoading(false)
      }
    },
    [profile, authUnitId],
  )

  useEffect(() => {
    if (!testOpen) return
    const controller = new AbortController()
    void loadTestContacts(controller.signal)
    return () => controller.abort()
  }, [testOpen, contactsRetry, loadTestContacts])

  // Feedback do botão "Atualizar status": ícone girando + desabilitado durante a
  // chamada; ao concluir, o texto muda para "Atualizado!" (ou aviso de falha)
  // por alguns segundos — o usuário SABE que o clique funcionou e terminou.
  const busy = loading || refreshing
  const handleManualRefresh = async () => {
    if (busy) return
    setRefreshDone(false)
    setRefreshFailed(false)
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
    const ok = await refresh()
    if (ok) {
      setRefreshDone(true)
      refreshTimerRef.current = setTimeout(() => setRefreshDone(false), 3000)
    } else {
      setRefreshFailed(true)
      refreshTimerRef.current = setTimeout(() => setRefreshFailed(false), 6000)
    }
  }
  useEffect(() => {
    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
    }
  }, [])

  const senderPhone = useMemo(() => {
    const raw = data?.connector_sender_phone || ''
    if (!raw) return '—'
    return formatPhoneDisplay(raw) || raw
  }, [data?.connector_sender_phone])

  const connectorOnline = data?.connector_status === 'online'
  const waStatus = data?.connector_whatsapp_status || 'desconhecido'

  const waBadge = () => {
    switch (waStatus) {
      case 'conectado':
        return <StatusBadge ok>Conectado</StatusBadge>
      case 'aguardando_qr':
        return <StatusBadge>Aguardando QR Code</StatusBadge>
      case 'inicializando':
        return <StatusBadge>Inicializando</StatusBadge>
      case 'desconectado':
        return <StatusBadge offline>Desconectado</StatusBadge>
      default:
        return <StatusBadge offline>Sem informação</StatusBadge>
    }
  }

  const handleDownload = async () => {
    if (downloadBusy) return
    setDownloadBusy(true)
    setDownloadMsg(null)
    try {
      // CAUSA DO BUG CORRIGIDA: data.integration_key é o HASH guardado no backend
      // (o painel nunca recebe a chave pura de volta). Embutir o hash no
      // config.json fazia o conector enviar o hash no header X-Integration-Key e
      // o servidor comparar sha256(hash) com o hash guardado — heartbeat sempre
      // 401 ("Chave de integração inválida"). O pacote leva a chave PURA: primeiro
      // a da sessão (gerada agora); sem ela, a chave salva no localStorage que
      // confere com o hash ativo (WebCrypto) — o relogin não perde mais a chave.
      let candidate = packageKey ?? (savedKeyMatchesServer ? storedKey : null)
      // Blindagem final: se o valor da sessão for, por qualquer motivo, o MESMO
      // hash guardado no banco (ex.: estado dessincronizado após reload), o
      // config.json NÃO sai — embutir o hash faz o heartbeat falhar com 401.
      if (candidate && (candidate === data?.integration_key || isStoredHash(candidate))) {
        setDownloadBusy(false)
        setDownloadMsg({
          ok: false,
          text:
            'Bloqueio de segurança: o valor em memória corresponde ao hash do banco, não à chave ' +
            'pura. Gere uma nova chave na tela Integrações e baixe o pacote em seguida.',
        })
        return
      }
      if (hasKey && !candidate && storedKey && savedKeyMatchesServer === false) {
        // Chave salva localmente diverge do hash ativo (revogada/trocada alhures).
        setDownloadBusy(false)
        setDownloadMsg({
          ok: false,
          text:
            'A chave salva neste navegador não corresponde mais à chave ativa do servidor ' +
            '(provavelmente foi revogada ou trocada). Gere uma nova chave e baixe o pacote em seguida.',
        })
        return
      }
      const serverUrl = pb.baseUrl
      const files = buildConnectorFiles(serverUrl, candidate ?? undefined)
      const blob = await createZip(files)
      downloadZip(blob, 'mhmixx-conector-whatsapp.zip')
      setDownloadMsg({
        ok: true,
        text: candidate
          ? 'Pacote do conector gerado com a chave embutida no config.json! Verifique a pasta de downloads do navegador (mhmixx-conector-whatsapp.zip).'
          : 'Pacote do conector gerado SEM chave de integração. Verifique a pasta de downloads do navegador (mhmixx-conector-whatsapp.zip).',
      })
      logAudit('download_connector', 'integrations_config', data?.id || '', {
        files: files.map((f) => f.name),
      }).catch(() => undefined)
    } catch (e) {
      console.error('Erro ao gerar o pacote do conector:', e)
      setDownloadMsg({
        ok: false,
        text:
          'Não foi possível gerar o pacote do conector. ' +
          (e instanceof Error && e.message
            ? 'Motivo: ' + e.message
            : 'Tente novamente em instantes.'),
      })
    } finally {
      setDownloadBusy(false)
    }
  }

  const handleGenerateKey = async () => {
    if (keyBusy || !data) return
    setKeyBusy(true)
    setKeyMsg(null)
    try {
      // A chave em texto puro é gerada e guardada (apenas como hash) pelo backend,
      // via endpoint autenticado POST /backend/v1/mhmixx/connector/key. A pura vem
      // na resposta UMA ÚNICA vez; em seguida o backend guarda só o hash SHA-256
      // e registra a auditoria server-side.
      const res = await pb.send<{ integration_key: string }>('/backend/v1/mhmixx/connector/key', {
        method: 'POST',
      })
      const raw = String(res?.integration_key || '')
      if (!raw) throw new Error('O servidor não retornou a chave de integração.')
      setNewKey(raw)
      setPackageKey(raw)
      // A chave pura é persistida no localStorage DESTE navegador: relogar não
      // perde mais a chave — o download volta a sair com config.json mesmo
      // depois de sair e voltar (bug "(sem chave)").
      saveStoredKey(raw)
      setStoredKey(raw)
      setSavedKeyMatchesServer(true)
      setShowKey(true)
      setKeyMsg({
        ok: true,
        text:
          'Nova chave gerada com sucesso. Baixe o pacote do conector agora — a chave já vai ' +
          'embutida no config.json do ZIP (e não será exibida novamente).',
      })
      await refresh()
    } catch (e) {
      setKeyMsg({
        ok: false,
        text: 'Erro ao gerar a chave: ' + (e instanceof Error ? e.message : String(e)),
      })
    } finally {
      setKeyBusy(false)
    }
  }

  const handleRevokeKey = async () => {
    if (revokeBusy || !data) return
    setRevokeBusy(true)
    try {
      await pb.collection('integrations_config').update(data.id, {
        integration_key: '',
        integration_key_created_at: '',
        integration_key_rotated_at: new Date().toISOString(),
      })
      setNewKey(null)
      // A chave desta sessão deixa de valer: o pacote não pode mais sair com ela.
      setPackageKey(null)
      // Limpa também a chave salva no localStorage (revogada não serve para nada).
      clearStoredKey()
      setStoredKey(null)
      setSavedKeyMatchesServer(null)
      setKeyMsg({
        ok: true,
        text: 'Chave de integração revogada. O conector local deixará de autenticar.',
      })
      await logAudit('revoke_integration_key', 'integrations_config', data.id, {})
      await refresh()
    } catch (e) {
      setKeyMsg({
        ok: false,
        text: 'Erro ao revogar a chave: ' + (e instanceof Error ? e.message : String(e)),
      })
    } finally {
      setRevokeBusy(false)
      setRevokeOpen(false)
    }
  }

  const togglePause = async (pause: boolean) => {
    if (pauseBusy || !data) return
    setPauseBusy(true)
    try {
      await pb.collection('integrations_config').update(data.id, {
        sending_paused: pause,
      })
      setKeyMsg(null)
      await logAudit(pause ? 'pause_sending' : 'resume_sending', 'integrations_config', data.id, {})
      await refresh()
    } catch (e) {
      console.error('Erro ao alternar pausa de envios:', e)
    } finally {
      setPauseBusy(false)
      setPauseOpen(false)
      setResumeOpen(false)
    }
  }

  const handleSendTest = async () => {
    if (testBusy || !testContact) return
    setTestBusy(true)
    setTestFeedback(null)
    try {
      await pb.send('/backend/v1/mhmixx/connector/test', {
        method: 'POST',
        body: { contact_id: testContact, text: testText },
      })
      setTestFeedback({
        ok: true,
        text: 'Envio de teste registrado! Aguarde o conector local processá-lo.',
      })
      // A auditoria do envio de teste é registrada pelo próprio backend (/test).
      await refresh()
    } catch (e) {
      setTestFeedback({
        ok: false,
        text: 'Erro no envio de teste: ' + (e instanceof Error ? e.message : String(e)),
      })
    } finally {
      setTestBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#302338] flex items-center gap-2">
            <Usb className="size-5 text-[#783FA1]" />
            Integrações — Conector Local do WhatsApp
          </h2>
          <p className="text-xs text-[#302338]/70 mt-0.5">
            Status do conector Windows, chave de integração, pausa de envios e modo de operação.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={handleManualRefresh}
          disabled={busy}
          aria-live="polite"
          className={
            refreshDone
              ? 'border-emerald-400 text-emerald-800 bg-emerald-50 text-xs self-start sm:self-auto'
              : refreshFailed
                ? 'border-red-300 text-red-700 bg-red-50 text-xs self-start sm:self-auto'
                : 'border-[#BDA3D2]/50 text-[#45205F] text-xs self-start sm:self-auto'
          }
        >
          {refreshDone ? (
            <Check className="size-3.5 mr-1.5" />
          ) : (
            <RefreshCw className={`size-3.5 mr-1.5 ${busy ? 'animate-spin' : ''}`} />
          )}
          {busy
            ? 'Atualizando…'
            : refreshDone
              ? 'Atualizado!'
              : refreshFailed
                ? 'Falhou — tente de novo'
                : 'Atualizar status'}
        </Button>
      </div>

      {loading && !data ? (
        <div className="flex items-center justify-center p-12">
          <Loader2 className="size-8 animate-spin text-[#783FA1]" />
        </div>
      ) : (
        <>
          {/* 1) Status do conector local */}
          <div className="bg-[#FFFDF8] p-6 rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#BDA3D2]/20 pb-3">
              <h3 className="font-bold text-sm text-[#45205F] flex items-center gap-2">
                <Usb className="size-4 text-[#783FA1]" />
                Conector Local (Windows + whatsapp-web.js)
              </h3>
              <div className="flex items-center gap-2">
                {connectorOnline ? (
                  <StatusBadge ok>Online</StatusBadge>
                ) : (
                  <StatusBadge offline>Offline</StatusBadge>
                )}
                {data?.sending_mode === 'producao' ? (
                  <StatusBadge ok>
                    <Rocket className="size-3" /> Produção ativa
                  </StatusBadge>
                ) : (
                  <StatusBadge>Modo de testes</StatusBadge>
                )}
                {data?.sending_paused ? (
                  <StatusBadge offline>
                    <Pause className="size-3" /> Envios pausados
                  </StatusBadge>
                ) : null}
              </div>
            </div>

            {/* Grade de status */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <StatCard
                icon={<Usb className="size-3.5" />}
                label="Conector local"
                value={
                  connectorOnline
                    ? 'Online'
                    : data?.connector_status === 'offline'
                      ? 'Offline'
                      : 'Sem informação'
                }
                alert={connectorOnline !== true}
              />
              <StatCard
                icon={<Smartphone className="size-3.5" />}
                label="Conexão WhatsApp"
                value={
                  waStatus === 'conectado'
                    ? 'Conectado'
                    : waStatus === 'aguardando_qr'
                      ? 'Aguardando QR Code'
                      : waStatus === 'inicializando'
                        ? 'Inicializando'
                        : waStatus === 'desconectado'
                          ? 'Desconectado'
                          : 'Sem informação'
                }
                alert={waStatus !== 'conectado'}
              />
              <StatCard
                icon={<Smartphone className="size-3.5" />}
                label="Número remetente conectado"
                value={senderPhone}
              />
              <StatCard
                icon={<Clock className="size-3.5" />}
                label="Última comunicação (heartbeat)"
                value={fmtDateTime(data?.connector_heartbeat_at)}
              />
              <StatCard
                icon={<Send className="size-3.5" />}
                label="Última mensagem enviada"
                value={
                  data?.connector_last_message_at
                    ? `${fmtDateTime(data.connector_last_message_at)} para ${data.connector_last_message_to || '—'}`
                    : 'Nenhuma'
                }
              />
              <StatCard
                icon={<CalendarClock className="size-3.5" />}
                label="Próximo envio programado"
                value={
                  queue.nextScheduledAt || data?.connector_next_send_at
                    ? `${fmtDateTime(queue.nextScheduledAt || data?.connector_next_send_at)}${queue.nextRecipientName ? ` — ${queue.nextRecipientName}` : ''}`
                    : 'Nenhum'
                }
              />
              <StatCard
                icon={<Hourglass className="size-3.5" />}
                label="Mensagens pendentes"
                value={String(queue.pendingCount)}
              />
              <StatCard
                icon={<AlertTriangle className="size-3.5" />}
                label="Falhas"
                value={String(queue.failedCount)}
                alert={queue.failedCount > 0}
              />
            </div>

            {waStatus === 'aguardando_qr' && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 p-2.5 rounded-lg flex items-start gap-1.5">
                <Info className="size-3.5 mt-0.5 shrink-0" />
                O conector está aguardando a leitura do QR Code no computador Windows. Abra o
                WhatsApp no celular → Aparelhos conectados → Conectar aparelho.
              </p>
            )}

            {data?.connector_machine || data?.connector_version ? (
              <p className="text-[11px] text-[#302338]/60">
                Máquina: <strong>{data.connector_machine || '—'}</strong> · Versão do conector:{' '}
                <strong>{data.connector_version || '—'}</strong>
              </p>
            ) : null}
          </div>

          {/* 2) Chave de integração + download + pausa + teste + modo */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 2a) Chave de integração */}
            <div className="bg-[#FFFDF8] p-6 rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-[#BDA3D2]/20 pb-3">
                <h3 className="font-bold text-sm text-[#45205F] flex items-center gap-2">
                  <KeyRound className="size-4 text-[#783FA1]" />
                  Chave de integração
                </h3>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#BDA3D2]/20 text-[#45205F]">
                  Somente Administrador geral
                </span>
              </div>

              <p className="text-xs text-[#302338]/70">
                A chave autentica o conector local junto ao servidor (header{' '}
                <code className="font-mono">X-Integration-Key</code>). Ela é armazenada apenas como
                hash no backend e não pode ser recuperada — se perder, gere outra.
              </p>

              {newKey ? (
                <div className="space-y-2">
                  <Label htmlFor="new-key" className="text-xs font-semibold">
                    Nova chave (exibida apenas uma vez)
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="new-key"
                      readOnly
                      value={showKey ? newKey : '•'.repeat(64)}
                      className="bg-[#F7F1E5] border-[#BDA3D2]/50 text-xs font-mono"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowKey((s) => !s)}
                      aria-label={showKey ? 'Ocultar chave' : 'Mostrar chave'}
                      className="border-[#BDA3D2]/50 text-[#45205F] px-2.5"
                    >
                      {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => navigator.clipboard?.writeText(newKey)}
                      aria-label="Copiar chave"
                      className="border-[#BDA3D2]/50 text-[#45205F] px-2.5"
                    >
                      <Copy className="size-4" />
                    </Button>
                  </div>
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 p-2.5 rounded-lg">
                    Guarde a chave em local seguro. Ela não será exibida novamente após fechar esta
                    tela.
                  </p>
                </div>
              ) : (
                <div className="p-3 bg-[#F7F1E5] rounded-xl text-xs border border-[#BDA3D2]/30 text-[#302338]/80">
                  {hasKey
                    ? 'Uma chave de integração está ativa. Para trocar, gere uma nova (a anterior deixa de valer).'
                    : 'Nenhuma chave de integração ativa. Gere uma para que o conector local consiga autenticar.'}
                </div>
              )}

              {keyMsg && (
                <p
                  className={`text-[11px] p-2.5 rounded-lg border ${
                    keyMsg.ok
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                  role="status"
                >
                  {keyMsg.text}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleGenerateKey}
                  disabled={keyBusy}
                  className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold"
                >
                  {keyBusy ? (
                    <Loader2 className="size-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <KeyRound className="size-3.5 mr-1.5" />
                  )}
                  {hasKey ? 'Gerar nova chave' : 'Gerar chave'}
                </Button>
                {hasKey && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setRevokeOpen(true)}
                    disabled={revokeBusy}
                    className="border-red-300 text-red-700 hover:bg-red-50 text-xs font-semibold"
                  >
                    <Ban className="size-3.5 mr-1.5" />
                    Revogar chave
                  </Button>
                )}
              </div>
            </div>

            {/* 2b) Download do pacote + pausa + teste + modo */}
            <div className="space-y-6">
              {/* Download do pacote */}
              <div className="bg-[#FFFDF8] p-6 rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-[#BDA3D2]/20 pb-3">
                  <h3 className="font-bold text-sm text-[#45205F] flex items-center gap-2">
                    <Download className="size-4 text-[#783FA1]" />
                    Pacote do conector (Windows)
                  </h3>
                </div>
                <p className="text-xs text-[#302338]/70">
                  Baixe o ZIP com o conector pronto para Windows (index.js + scripts .bat +
                  LEIA-ME). Versão do pacote: <strong>v0.0.11</strong>.
                  {hasKey
                    ? effectiveKey
                      ? ' A chave de integração ativa já vai embutida no pacote (config.json) — não é preciso editar nada.'
                      : ' A chave ativa foi gerada em outra sessão/máquina e não está disponível aqui. Gere uma nova chave e baixe o pacote em seguida para que ele saia configurado.'
                    : ' Gere a chave de integração antes de baixar, para que o pacote já saia configurado.'}
                </p>
                {keyMismatch && (
                  <p
                    role="alert"
                    className="text-[11px] p-2.5 rounded-lg border bg-amber-50 text-amber-800 border-amber-200"
                  >
                    <strong>Aviso de divergência:</strong> a chave salva neste navegador não
                    corresponde à chave ativa do servidor (provavelmente revogada ou trocada em
                    outro lugar). O download sairia sem chave — gere uma nova chave na tela ao lado
                    antes de baixar.
                  </p>
                )}
                <Button
                  type="button"
                  size="sm"
                  onClick={handleDownload}
                  disabled={downloadBusy}
                  className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold"
                >
                  {downloadBusy ? (
                    <Loader2 className="size-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Download className="size-3.5 mr-1.5" />
                  )}
                  {hasKey && !effectiveKey
                    ? 'Baixar conector (sem chave)'
                    : 'Baixar conector (.zip)'}
                </Button>
                {downloadMsg && (
                  <p
                    role="status"
                    className={`text-[11px] p-2.5 rounded-lg border ${
                      downloadMsg.ok
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-red-50 text-red-700 border-red-200'
                    }`}
                  >
                    {downloadMsg.text}
                  </p>
                )}
              </div>

              {/* Pausar/retomar + modo */}
              <div className="bg-[#FFFDF8] p-6 rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-[#BDA3D2]/20 pb-3">
                  <h3 className="font-bold text-sm text-[#45205F] flex items-center gap-2">
                    <ShieldAlert className="size-4 text-[#783FA1]" />
                    Envios e modo de operação
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {data?.sending_paused ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setResumeOpen(true)}
                      disabled={pauseBusy}
                      className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                    >
                      <Play className="size-3.5 mr-1.5" />
                      Retomar envios
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setPauseOpen(true)}
                      disabled={pauseBusy}
                      className="border-amber-400 text-amber-800 hover:bg-amber-50 text-xs font-semibold"
                    >
                      <Pause className="size-3.5 mr-1.5" />
                      Pausar envios
                    </Button>
                  )}

                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setTestFeedback(null)
                      setTestOpen(true)
                    }}
                    disabled={Boolean(data?.sending_paused)}
                    className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold"
                  >
                    <FlaskConical className="size-3.5 mr-1.5" />
                    Enviar mensagem de teste
                  </Button>
                </div>

                {/* Modo de operação */}
                <div className="space-y-2 pt-2 border-t border-[#BDA3D2]/20">
                  <Label className="text-xs font-semibold text-[#45205F]">Modo de operação</Label>
                  <div className="grid grid-cols-2 gap-3">
                    <div
                      className={`p-3 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                        data?.sending_mode === 'producao'
                          ? 'border-gray-300 bg-gray-100 text-gray-400'
                          : 'border-[#783FA1] bg-[#783FA1]/10 text-[#45205F]'
                      }`}
                    >
                      <FlaskConical className="size-3.5" />
                      Modo de testes (padrão)
                    </div>
                    <div
                      className={`p-3 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                        data?.sending_mode === 'producao'
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                          : 'border-gray-300 bg-gray-100 text-gray-400'
                      }`}
                    >
                      {data?.sending_mode === 'producao' ? (
                        <>
                          <Rocket className="size-3.5" />
                          Modo de produção ativo
                        </>
                      ) : (
                        <>
                          <Lock className="size-3.5 text-gray-500" />
                          Modo de produção (bloqueado)
                        </>
                      )}
                    </div>
                  </div>
                  {data?.sending_mode === 'producao' ? (
                    <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 p-2.5 rounded-lg">
                      Homologação concluída: mensagens REAIS dos agendamentos são entregues pelo
                      conector local no horário programado (fuso de São Paulo). Itens já enviados
                      nunca são reenviados (idempotência por wa_message_id). O envio de teste
                      continua disponível aqui como verificação pontual.
                    </p>
                  ) : (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 p-2.5 rounded-lg">
                      No modo de testes, nenhuma mensagem real da fila é enviada — apenas o envio de
                      teste disparado aqui. O modo de produção permanecerá bloqueado até a completa
                      homologação da integração com o conector local, prevenindo disparos
                      indesejados.
                    </p>
                  )}
                </div>

                {/* Resumo da fila */}
                <div className="p-3 bg-[#F7F1E5] rounded-xl border border-[#BDA3D2]/30 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div>
                    <div className="text-base font-bold text-[#302338]">{counts.programado}</div>
                    <div className="text-[10px] text-[#302338]/60 font-semibold">Programadas</div>
                  </div>
                  <div>
                    <div className="text-base font-bold text-[#302338]">{counts.enviado}</div>
                    <div className="text-[10px] text-[#302338]/60 font-semibold">Enviadas</div>
                  </div>
                  <div>
                    <div className="text-base font-bold text-[#302338]">{counts.entregue}</div>
                    <div className="text-[10px] text-[#302338]/60 font-semibold">Entregues</div>
                  </div>
                  <div>
                    <div className="text-base font-bold text-red-700">{counts.falhou}</div>
                    <div className="text-[10px] text-[#302338]/60 font-semibold">Falhas</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 3) Adapta Maestro — seção reduzida e secundária */}
          <div className="bg-[#FFFDF8] p-6 rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#BDA3D2]/20 pb-3">
              <h3 className="font-bold text-sm text-[#45205F] flex items-center gap-2">
                <Workflow className="size-4 text-[#783FA1]" />
                Adapta Maestro (executor externo)
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300">
                NÃO CONFIGURADA
              </span>
            </div>
            <p className="text-xs text-[#302338]/70">
              Integração reservada para um executor externo (Adapta Maestro). Não é necessária para
              o funcionamento do conector local do WhatsApp.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-[#F7F1E5] rounded-xl border border-[#BDA3D2]/30">
                <div className="font-semibold text-[#45205F]">Endpoint</div>
                <div className="text-[11px] text-[#302338]/70 font-mono break-all">
                  {data?.maestro_endpoint || 'não configurado'}
                </div>
              </div>
              <div className="p-3 bg-[#F7F1E5] rounded-xl border border-[#BDA3D2]/30">
                <div className="font-semibold text-[#45205F]">Status da conexão</div>
                <div className="text-[11px] text-[#302338]/70">
                  {data?.connection_status || 'nao_configurada'}
                </div>
              </div>
              <div className="p-3 bg-[#F7F1E5] rounded-xl border border-[#BDA3D2]/30">
                <div className="font-semibold text-[#45205F]">Última execução</div>
                <div className="text-[11px] text-[#302338]/70">
                  {fmtDateTime(data?.last_execution_at)}
                </div>
              </div>
            </div>
            {data?.last_error ? (
              <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-lg">
                Último erro: {data.last_error}
              </p>
            ) : null}
          </div>
        </>
      )}

      {/* Confirmação de revogação de chave */}
      <AlertDialog open={revokeOpen} onOpenChange={setRevokeOpen}>
        <AlertDialogContent className="bg-[#FFFDF8] border-[#BDA3D2]/40">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[#302338]">
              Revogar a chave de integração?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-[#302338]/80">
              O conector local deixará de autenticar no servidor imediatamente e nenhuma mensagem
              será enviada até que uma nova chave seja gerada e configurada no computador do
              conector. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-[#BDA3D2]/50 text-[#45205F]">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRevokeKey}
              disabled={revokeBusy}
              className="bg-red-700 hover:bg-red-800 text-white"
            >
              {revokeBusy ? (
                <Loader2 className="size-3.5 mr-1.5 animate-spin" />
              ) : (
                <Ban className="size-3.5 mr-1.5" />
              )}
              Revogar chave
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirmação de pausa */}
      <AlertDialog open={pauseOpen} onOpenChange={setPauseOpen}>
        <AlertDialogContent className="bg-[#FFFDF8] border-[#BDA3D2]/40">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[#302338]">Pausar todos os envios?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#302338]/80">
              Nenhuma mensagem — nem mesmo a de teste — será entregue enquanto os envios estiverem
              pausados. A ação fica registrada na auditoria e pode ser desfeita com "Retomar
              envios".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-[#BDA3D2]/50 text-[#45205F]">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => togglePause(true)}
              disabled={pauseBusy}
              className="bg-amber-600 hover:bg-amber-700 text-white"
            >
              {pauseBusy ? (
                <Loader2 className="size-3.5 mr-1.5 animate-spin" />
              ) : (
                <Pause className="size-3.5 mr-1.5" />
              )}
              Pausar envios
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirmação de retomada */}
      <AlertDialog open={resumeOpen} onOpenChange={setResumeOpen}>
        <AlertDialogContent className="bg-[#FFFDF8] border-[#BDA3D2]/40">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[#302338]">Retomar os envios?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#302338]/80">
              O conector voltará a processar a fila normalmente (no modo de testes, apenas mensagens
              de teste).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-[#BDA3D2]/50 text-[#45205F]">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => togglePause(false)}
              disabled={pauseBusy}
              className="bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              {pauseBusy ? (
                <Loader2 className="size-3.5 mr-1.5 animate-spin" />
              ) : (
                <Play className="size-3.5 mr-1.5" />
              )}
              Retomar envios
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Dialog de envio de teste */}
      <Dialog open={testOpen} onOpenChange={setTestOpen}>
        <DialogContent className="bg-[#FFFDF8] border-[#BDA3D2]/40 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[#302338] flex items-center gap-2">
              <FlaskConical className="size-4 text-[#783FA1]" />
              Enviar mensagem de teste
            </DialogTitle>
            <DialogDescription className="text-[#302338]/80">
              Escolha um destinatário entre os contatos cadastrados. A mensagem entra na fila como
              teste e é entregue pelo conector local.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="test-contact" className="text-xs font-semibold">
                Destinatário
              </Label>
              {contactsLoading ? (
                <p
                  className="flex items-center gap-2 h-9 px-2 text-xs text-[#302338]/70"
                  role="status"
                >
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  Carregando contatos…
                </p>
              ) : contactsError ? (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-2 p-2.5 rounded-lg border bg-red-50 border-red-200 text-red-700 text-xs"
                >
                  <span>{contactsError}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setContactsRetry((n) => n + 1)}
                    className="h-6 px-2 text-[11px] text-[#45205F] hover:bg-red-100"
                  >
                    Tentar novamente
                  </Button>
                </div>
              ) : contacts.length === 0 ? (
                <p className="p-2.5 rounded-lg border bg-amber-50 border-amber-200 text-amber-800 text-xs">
                  Nenhum contato ativo encontrado{' '}
                  {profile === 'gestor_unidade' ? 'na sua unidade' : ''}. Cadastre contatos na tela
                  Contatos.
                </p>
              ) : (
                <select
                  id="test-contact"
                  value={testContact}
                  onChange={(e) => setTestContact(e.target.value)}
                  className="w-full h-9 rounded-md border border-[#BDA3D2]/50 bg-white px-2 text-xs text-[#302338]"
                >
                  <option value="">Selecione um contato…</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {formatPhoneDisplay(c.phone) || c.phone}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="test-text" className="text-xs font-semibold">
                Mensagem de teste
              </Label>
              <Textarea
                id="test-text"
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                rows={3}
                className="bg-white border-[#BDA3D2]/50 text-xs"
                maxLength={1000}
              />
            </div>

            {testFeedback && (
              <p
                role="status"
                className={`text-[11px] p-2.5 rounded-lg border ${
                  testFeedback.ok
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                {testFeedback.text}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setTestOpen(false)}
              className="border-[#BDA3D2]/50 text-[#45205F] text-xs"
            >
              Fechar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSendTest}
              disabled={testBusy || !testContact}
              className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold"
            >
              {testBusy ? (
                <Loader2 className="size-3.5 mr-1.5 animate-spin" />
              ) : (
                <Send className="size-3.5 mr-1.5" />
              )}
              Enviar teste
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
