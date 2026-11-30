import { useEffect, useState, useCallback } from 'react'
import pb from '@/lib/pocketbase/client'

/**
 * Dados de status da integração para a tela Integrações (coleção integrations_config).
 * Complementa os contadores de fila (pendentes, falhas, próximo envio) com uma
 * consulta direta à queue_items — sem alterar o backend.
 */

export interface ConnectorStatusData {
  id: string
  integration_key: string
  integration_key_created_at: string
  integration_key_rotated_at: string
  sending_paused: boolean
  sending_mode: 'testes' | 'producao'
  connector_heartbeat_at: string
  connector_status: 'online' | 'offline' | 'desconhecido'
  connector_version: string
  connector_machine: string
  connector_last_message_at: string
  connector_last_message_to: string
  connector_next_send_at: string
  connector_pending_count: number
  connector_failed_count: number
  connector_whatsapp_status:
    | 'conectado'
    | 'aguardando_qr'
    | 'desconectado'
    | 'inicializando'
    | 'desconhecido'
  connector_sender_phone: string
  // Campos legados do Maestro (mantidos para a seção reduzida)
  maestro_endpoint: string
  connection_status: string
  last_execution_at: string
  last_error: string
}

export interface QueueSummary {
  pendingCount: number
  failedCount: number
  nextScheduledAt: string
  nextRecipientName: string
}

export interface QueueCounts {
  programado: number
  pendente: number
  processando: number
  aceito: number
  enviado: number
  entregue: number
  falhou: number
  cancelado: number
}

export function useConnectorStatus() {
  const [data, setData] = useState<ConnectorStatusData | null>(null)
  const [queue, setQueue] = useState<QueueSummary>({
    pendingCount: 0,
    failedCount: 0,
    nextScheduledAt: '',
    nextRecipientName: '',
  })
  const [counts, setCounts] = useState<QueueCounts>({
    programado: 0,
    pendente: 0,
    processando: 0,
    aceito: 0,
    enviado: 0,
    entregue: 0,
    falhou: 0,
    cancelado: 0,
  })
  const [loading, setLoading] = useState(true)

  const fetchStatus = useCallback(async (): Promise<boolean> => {
    try {
      const rec = await pb
        .collection('integrations_config')
        .getFirstListItem<ConnectorStatusData>('key = "main"')
      setData(rec)
      return true
    } catch (e) {
      console.error('Erro ao buscar configuração do conector:', e)
      setData(null)
      return false
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchQueue = useCallback(async (): Promise<boolean> => {
    try {
      const pending = await pb.collection('queue_items').getList(1, 1, {
        filter: 'status = "programado"',
        sort: 'scheduled_at',
      })
      const failed = await pb.collection('queue_items').getList(1, 1, {
        filter: 'status = "falhou"',
        sort: '-scheduled_at',
      })
      setQueue({
        pendingCount: pending.totalItems,
        failedCount: failed.totalItems,
        nextScheduledAt: pending.items[0]?.scheduled_at || '',
        nextRecipientName: pending.items[0]?.recipient_name || '',
      })
      return true
    } catch (e) {
      console.error('Erro ao buscar resumo da fila:', e)
      return false
    }
  }, [])

  const fetchCounts = useCallback(async (): Promise<boolean> => {
    try {
      const all = await pb.collection('queue_items').getFullList({
        fields: 'id,status',
      })
      const c: QueueCounts = {
        programado: 0,
        pendente: 0,
        processando: 0,
        aceito: 0,
        enviado: 0,
        entregue: 0,
        falhou: 0,
        cancelado: 0,
      }
      for (const it of all as unknown as Array<{ status: string }>) {
        if (it.status && it.status in c) c[it.status as keyof QueueCounts]++
      }
      setCounts(c)
      return true
    } catch (e) {
      console.error('Erro ao contar itens da fila:', e)
      return false
    }
  }, [])

  // Busca os dados; devolve true somente se TODAS as consultas responderam.
  // A atualização manual (botão Atualizar status) tem estado de "busy" próprio:
  // enquanto roda, o botão fica desabilitado e com o ícone girando — feedback
  // de que o clique funcionou.
  const [refreshing, setRefreshing] = useState(false)
  const refresh = useCallback(async (): Promise<boolean> => {
    setRefreshing(true)
    try {
      const results = await Promise.all([fetchStatus(), fetchQueue(), fetchCounts()])
      return results.every(Boolean)
    } finally {
      setRefreshing(false)
    }
  }, [fetchStatus, fetchQueue, fetchCounts])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { data, queue, counts, loading, refreshing, refresh }
}
