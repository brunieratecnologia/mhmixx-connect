import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useUnit } from '@/contexts/UnitContext'
import { logAudit } from '@/lib/audit'
import { formatPhoneDisplay } from '@/lib/phone'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Layers,
  Search,
  Filter,
  RefreshCw,
  XCircle,
  Eye,
  Clock,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Loader2,
  Building,
  Info,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'

export interface QueueItem {
  id: string
  schedule?: string
  message?: string
  contact?: string
  recipient_name: string
  recipient_phone: string
  unit?: string
  sector?: string
  message_title: string
  content_snapshot: string
  scheduled_at: string
  status:
    | 'programado'
    | 'pendente'
    | 'processando'
    | 'aceito'
    | 'enviado'
    | 'entregue'
    | 'falhou'
    | 'cancelado'
  attempts: number
  max_attempts: number
  last_error?: string
  sent_at?: string
  delivered_at?: string
  execution_log?: any
  created: string
  expand?: {
    unit?: { name: string }
    sector?: { name: string }
  }
}

export default function Fila() {
  const { profile } = useAuth()
  const { units } = useUnit()

  const [items, setItems] = useState<QueueItem[]>([])
  const [loading, setLoading] = useState(true)

  // Filtros
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [unitFilter, setUnitFilter] = useState('all')

  // Modal de Detalhes
  const [selectedItem, setSelectedItem] = useState<QueueItem | null>(null)

  const canCancel = profile !== 'visualizador'

  const fetchQueue = async () => {
    setLoading(true)
    try {
      const records = await pb.collection('queue_items').getFullList<QueueItem>({
        sort: '-scheduled_at',
        expand: 'unit,sector',
      })
      setItems(records)
    } catch (e) {
      console.error('Erro ao carregar fila:', e)
    } finally {
      setLoading(false)
    }
  }

  // Real-time PocketBase subscription
  useEffect(() => {
    fetchQueue()

    pb.collection('queue_items').subscribe('*', (e) => {
      if (e.action === 'create') {
        setItems((prev) => [e.record as unknown as QueueItem, ...prev])
      } else if (e.action === 'update') {
        setItems((prev) =>
          prev.map((item) => (item.id === e.record.id ? (e.record as unknown as QueueItem) : item)),
        )
      } else if (e.action === 'delete') {
        setItems((prev) => prev.filter((item) => item.id !== e.record.id))
      }
    })

    return () => {
      pb.collection('queue_items').unsubscribe('*')
    }
  }, [])

  const filteredItems = items.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) return false
    if (unitFilter !== 'all' && item.unit !== unitFilter) return false

    if (search.trim()) {
      const q = search.toLowerCase()
      const matchName = item.recipient_name?.toLowerCase().includes(q)
      const matchPhone = item.recipient_phone?.includes(q)
      const matchTitle = item.message_title?.toLowerCase().includes(q)
      const matchContent = item.content_snapshot?.toLowerCase().includes(q)
      if (!matchName && !matchPhone && !matchTitle && !matchContent) return false
    }

    return true
  })

  const handleCancelItem = async (item: QueueItem) => {
    if (!canCancel) return
    if (!confirm(`Deseja cancelar o disparo da mensagem para ${item.recipient_name}?`)) return

    try {
      await pb.collection('queue_items').update(item.id, {
        status: 'cancelado',
        last_error: 'Cancelado manualmente pelo operador no painel',
      })
      await logAudit('cancel', 'queue_items', item.id, { recipient: item.recipient_name })
      await fetchQueue()
    } catch (err: unknown) {
      alert('Erro ao cancelar: ' + (err instanceof Error ? err.message : String(err)))
    }
  }

  const getStatusBadge = (status: QueueItem['status']) => {
    switch (status) {
      case 'programado':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#BDA3D2]/30 text-[#45205F]">
            Programado
          </span>
        )
      case 'pendente':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
            Pendente
          </span>
        )
      case 'processando':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 animate-pulse">
            Processando
          </span>
        )
      case 'aceito':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">
            Aceito Provedor
          </span>
        )
      case 'enviado':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#783FA1]/20 text-[#783FA1]">
            Enviado
          </span>
        )
      case 'entregue':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
            Entregue
          </span>
        )
      case 'falhou':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
            Falhou
          </span>
        )
      case 'cancelado':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-200 text-gray-700">
            Cancelado
          </span>
        )
      default:
        return <span>{status}</span>
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-[#302338] flex items-center gap-2">
            <Layers className="size-5 text-[#783FA1]" />
            Fila de Envio (Persistente no Backend)
          </h2>
          <p className="text-xs text-[#302338]/70 mt-0.5">
            Ocorrências programadas, reserva atômica para o executor Maestro e garantia de
            idempotência.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={fetchQueue}
          disabled={loading}
          className="border-[#BDA3D2]/50 text-[#45205F] hover:bg-[#BDA3D2]/20 self-start sm:self-auto text-xs"
        >
          <RefreshCw className={`size-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar Fila
        </Button>
      </div>

      {/* Barra de Filtros e Busca */}
      <div className="bg-[#FFFDF8] p-4 rounded-2xl border border-[#BDA3D2]/30 shadow-sm flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 size-4 text-[#783FA1]/60" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por destinatário, telefone ou mensagem..."
            className="pl-9 bg-[#F7F1E5]/40 border-[#BDA3D2]/40 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Filtro Status */}
          <div className="flex items-center gap-1.5 bg-[#F7F1E5] px-2.5 py-1.5 rounded-lg border border-[#BDA3D2]/40 text-xs">
            <Filter className="size-3.5 text-[#783FA1]" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-transparent font-medium text-[#302338] focus:outline-none cursor-pointer"
              aria-label="Filtrar por status"
            >
              <option value="all">Todos os Status</option>
              <option value="programado">Programado</option>
              <option value="pendente">Pendente</option>
              <option value="processando">Processando</option>
              <option value="aceito">Aceito pelo provedor</option>
              <option value="enviado">Enviado</option>
              <option value="entregue">Entregue</option>
              <option value="falhou">Falhou</option>
              <option value="cancelado">Cancelado</option>
            </select>
          </div>

          {/* Filtro Unidade */}
          <div className="flex items-center gap-1.5 bg-[#F7F1E5] px-2.5 py-1.5 rounded-lg border border-[#BDA3D2]/40 text-xs">
            <Building className="size-3.5 text-[#783FA1]" />
            <select
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              className="bg-transparent font-medium text-[#302338] focus:outline-none cursor-pointer"
              aria-label="Filtrar por unidade"
            >
              <option value="all">Todas as Unidades</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Tabela da Fila */}
      <div className="bg-[#FFFDF8] rounded-2xl border border-[#BDA3D2]/30 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#302338]/70 flex items-center justify-center gap-2">
            <Loader2 className="size-4 animate-spin text-[#783FA1]" />
            Carregando fila em tempo real...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-semibold text-[#302338]">Nenhuma ocorrência na fila.</p>
            <p className="text-xs text-[#302338]/60">
              Ocorrências são geradas automaticamente a partir dos agendamentos ativos.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#BDA3D2]/20 bg-[#F7F1E5]/50 text-[#302338]/80 font-semibold">
                  <th scope="col" className="p-3.5 pl-5">
                    Destinatário / WhatsApp
                  </th>
                  <th scope="col" className="p-3.5">
                    Título da Mensagem
                  </th>
                  <th scope="col" className="p-3.5">
                    Programado Para
                  </th>
                  <th scope="col" className="p-3.5">
                    Status
                  </th>
                  <th scope="col" className="p-3.5">
                    Tentativas
                  </th>
                  <th scope="col" className="p-3.5 pr-5 text-right">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#BDA3D2]/15">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-[#F7F1E5]/40 transition-colors">
                    <td className="p-3.5 pl-5">
                      <div className="font-bold text-[#45205F]">{item.recipient_name}</div>
                      <div className="text-[11px] font-mono text-[#302338]/70">
                        {formatPhoneDisplay(item.recipient_phone)}
                      </div>
                      {item.expand?.unit && (
                        <div className="text-[10px] text-[#783FA1]">{item.expand.unit.name}</div>
                      )}
                    </td>
                    <td className="p-3.5 max-w-[200px]">
                      <div className="font-semibold text-[#302338] truncate">
                        {item.message_title}
                      </div>
                      <div className="text-[11px] text-[#302338]/60 truncate font-sans">
                        {item.content_snapshot}
                      </div>
                    </td>
                    <td className="p-3.5 font-mono text-[11px] text-[#302338]">
                      {item.scheduled_at}
                    </td>
                    <td className="p-3.5">{getStatusBadge(item.status)}</td>
                    <td className="p-3.5 font-mono text-[11px]">
                      {item.attempts || 0} / {item.max_attempts || 3}
                    </td>
                    <td className="p-3.5 pr-5 text-right space-x-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedItem(item)}
                        className="h-7 text-xs text-[#783FA1] hover:text-[#45205F]"
                        title="Ver detalhes e log"
                      >
                        <Eye className="size-3 mr-1" />
                        Detalhes
                      </Button>

                      {canCancel &&
                        (item.status === 'programado' || item.status === 'pendente') && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleCancelItem(item)}
                            className="h-7 text-xs text-rose-600 hover:text-rose-700"
                            title="Cancelar disparo"
                          >
                            <XCircle className="size-3 mr-1" />
                            Cancelar
                          </Button>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Detalhes do Item da Fila */}
      <Dialog open={!!selectedItem} onOpenChange={(open) => !open && setSelectedItem(null)}>
        <DialogContent className="bg-[#FFFDF8] border-[#BDA3D2]/40 max-w-lg text-[#302338]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#45205F] flex items-center justify-between">
              <span>Detalhes da Ocorrência na Fila</span>
              {selectedItem && getStatusBadge(selectedItem.status)}
            </DialogTitle>
          </DialogHeader>

          {selectedItem && (
            <div className="space-y-3.5 py-2 text-xs">
              <div className="p-3 bg-[#F7F1E5] rounded-xl space-y-1.5 border border-[#BDA3D2]/30">
                <div className="flex justify-between">
                  <span className="text-[#302338]/60">Destinatário:</span>
                  <span className="font-bold text-[#45205F]">{selectedItem.recipient_name}</span>
                </div>
                <div className="flex justify-between font-mono">
                  <span className="text-[#302338]/60">WhatsApp:</span>
                  <span className="font-semibold">
                    {formatPhoneDisplay(selectedItem.recipient_phone)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#302338]/60">Horário Programado:</span>
                  <span className="font-mono">{selectedItem.scheduled_at}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#302338]/60">Tentativas Realizadas:</span>
                  <span>
                    {selectedItem.attempts || 0} de {selectedItem.max_attempts || 3}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <span className="font-semibold block text-[#45205F]">Snapshot da Mensagem:</span>
                <div className="p-3 bg-white border border-[#BDA3D2]/40 rounded-xl whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto">
                  {selectedItem.content_snapshot}
                </div>
              </div>

              {selectedItem.last_error && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl space-y-1">
                  <span className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="size-3.5" />
                    Último Erro Registrado:
                  </span>
                  <p className="text-[11px] font-mono">{selectedItem.last_error}</p>
                </div>
              )}

              <div className="text-[11px] text-[#302338]/60 space-y-1 pt-1">
                <div>
                  ID da Ocorrência:{' '}
                  <code className="bg-gray-100 px-1 rounded">{selectedItem.id}</code>
                </div>
                <div>
                  Regras: idempotência ativa • limite de 3 tentativas • sem reenvio após resultado
                  indeterminado.
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              size="sm"
              onClick={() => setSelectedItem(null)}
              className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
