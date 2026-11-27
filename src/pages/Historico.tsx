import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { useUnit } from '@/contexts/UnitContext'
import { formatPhoneDisplay } from '@/lib/phone'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  History as HistoryIcon,
  Search,
  Filter,
  RefreshCw,
  Building,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Eye,
  Loader2,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { QueueItem } from './Fila'

export default function Historico() {
  const { units } = useUnit()

  const [items, setItems] = useState<QueueItem[]>([])
  const [loading, setLoading] = useState(true)

  // Filtros
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [unitFilter, setUnitFilter] = useState('all')
  const [selectedItem, setSelectedItem] = useState<QueueItem | null>(null)

  const fetchHistory = async () => {
    setLoading(true)
    try {
      // Status terminais: enviado, entregue, falhou, cancelado
      const records = await pb.collection('queue_items').getFullList<QueueItem>({
        filter: `status = "enviado" || status = "entregue" || status = "falhou" || status = "cancelado"`,
        sort: '-scheduled_at',
        expand: 'unit,sector',
      })
      setItems(records)
    } catch (e) {
      console.error('Erro ao carregar histórico:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchHistory()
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-[#302338] flex items-center gap-2">
            <HistoryIcon className="size-5 text-[#783FA1]" />
            Histórico de Disparos Concluídos
          </h2>
          <p className="text-xs text-[#302338]/70 mt-0.5">
            Registro detalhado de mensagens com status terminal (enviado, entregue, falhou ou
            cancelado).
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={fetchHistory}
          disabled={loading}
          className="border-[#BDA3D2]/50 text-[#45205F] hover:bg-[#BDA3D2]/20 self-start sm:self-auto text-xs"
        >
          <RefreshCw className={`size-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar Histórico
        </Button>
      </div>

      {/* Filtros */}
      <div className="bg-[#FFFDF8] p-4 rounded-2xl border border-[#BDA3D2]/30 shadow-sm flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 size-4 text-[#783FA1]/60" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar no histórico..."
            className="pl-9 bg-[#F7F1E5]/40 border-[#BDA3D2]/40 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-[#F7F1E5] px-2.5 py-1.5 rounded-lg border border-[#BDA3D2]/40 text-xs">
            <Filter className="size-3.5 text-[#783FA1]" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-transparent font-medium text-[#302338] focus:outline-none cursor-pointer"
              aria-label="Filtrar por status"
            >
              <option value="all">Todos os Concluídos</option>
              <option value="entregue">Entregues</option>
              <option value="enviado">Enviados</option>
              <option value="falhou">Falhas</option>
              <option value="cancelado">Cancelados</option>
            </select>
          </div>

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

      {/* Tabela do Histórico */}
      <div className="bg-[#FFFDF8] rounded-2xl border border-[#BDA3D2]/30 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#302338]/70 flex items-center justify-center gap-2">
            <Loader2 className="size-4 animate-spin text-[#783FA1]" />
            Carregando histórico...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-semibold text-[#302338]">
              Nenhum registro histórico finalizado ainda.
            </p>
            <p className="text-xs text-[#302338]/60">
              Disparos concluídos aparecerão aqui após processamento do executor.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#BDA3D2]/20 bg-[#F7F1E5]/50 text-[#302338]/80 font-semibold">
                  <th scope="col" className="p-3.5 pl-5">
                    Destinatário
                  </th>
                  <th scope="col" className="p-3.5">
                    Título / Mensagem
                  </th>
                  <th scope="col" className="p-3.5">
                    Horário Programado
                  </th>
                  <th scope="col" className="p-3.5">
                    Status Final
                  </th>
                  <th scope="col" className="p-3.5">
                    Tentativas
                  </th>
                  <th scope="col" className="p-3.5 pr-5 text-right">
                    Ação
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
                    <td className="p-3.5">
                      {item.status === 'entregue' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 flex items-center gap-1 w-max">
                          <CheckCircle2 className="size-3" /> Entregue
                        </span>
                      )}
                      {item.status === 'enviado' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#783FA1]/20 text-[#783FA1] flex items-center gap-1 w-max">
                          <CheckCircle2 className="size-3" /> Enviado
                        </span>
                      )}
                      {item.status === 'falhou' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 flex items-center gap-1 w-max">
                          <AlertTriangle className="size-3" /> Falhou
                        </span>
                      )}
                      {item.status === 'cancelado' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-200 text-gray-700 flex items-center gap-1 w-max">
                          <XCircle className="size-3" /> Cancelado
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 font-mono text-[11px]">
                      {item.attempts || 0} / {item.max_attempts || 3}
                    </td>
                    <td className="p-3.5 pr-5 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedItem(item)}
                        className="h-7 text-xs text-[#783FA1] hover:text-[#45205F]"
                      >
                        <Eye className="size-3 mr-1" />
                        Detalhes
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Detalhes */}
      <Dialog open={!!selectedItem} onOpenChange={(open) => !open && setSelectedItem(null)}>
        <DialogContent className="bg-[#FFFDF8] border-[#BDA3D2]/40 max-w-lg text-[#302338]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#45205F]">
              Detalhe do Envio Histórico
            </DialogTitle>
          </DialogHeader>

          {selectedItem && (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 bg-[#F7F1E5] rounded-xl space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#302338]/60">Destinatário:</span>
                  <span className="font-bold text-[#45205F]">{selectedItem.recipient_name}</span>
                </div>
                <div className="flex justify-between font-mono">
                  <span className="text-[#302338]/60">WhatsApp:</span>
                  <span>{formatPhoneDisplay(selectedItem.recipient_phone)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#302338]/60">Status Final:</span>
                  <span className="font-bold uppercase text-[#783FA1]">{selectedItem.status}</span>
                </div>
                {selectedItem.sent_at && (
                  <div className="flex justify-between font-mono">
                    <span className="text-[#302338]/60">Data/Hora de Envio:</span>
                    <span>{new Date(selectedItem.sent_at).toLocaleString('pt-BR')}</span>
                  </div>
                )}
                {selectedItem.delivered_at && (
                  <div className="flex justify-between font-mono">
                    <span className="text-[#302338]/60">Data/Hora de Entrega:</span>
                    <span>{new Date(selectedItem.delivered_at).toLocaleString('pt-BR')}</span>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <span className="font-semibold block text-[#45205F]">Snapshot Enviado:</span>
                <div className="p-3 bg-white border border-[#BDA3D2]/40 rounded-xl whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto">
                  {selectedItem.content_snapshot}
                </div>
              </div>

              {selectedItem.last_error && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg space-y-1 font-mono text-[11px]">
                  <strong>Erro:</strong> {selectedItem.last_error}
                </div>
              )}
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
