import React, { useEffect, useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useUnit } from '@/contexts/UnitContext'
import {
  MessageSquareText,
  CalendarClock,
  Users2,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRight,
  Filter,
  RefreshCw,
  Building,
  TrendingUp,
  Layers,
} from 'lucide-react'
import { Button } from '@/components/ui/button'

interface DashboardStats {
  totalMessages: number
  activeSchedules: number
  activeContacts: number
  scheduledToday: number
  sentCompleted: number
  pendingQueue: number
  failedQueue: number
}

interface QueueStatusCount {
  status: string
  count: number
  label: string
  color: string
}

interface UpcomingScheduleItem {
  id: string
  name: string
  messageTitle: string
  frequency: string
  nextTime: string
  unitName: string
}

export default function Dashboard() {
  const { user, profile } = useAuth()
  const { units, selectedUnitId, setSelectedUnitId } = useUnit()

  const [period, setPeriod] = useState<'today' | '7days' | '30days'>('7days')
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState<DashboardStats>({
    totalMessages: 0,
    activeSchedules: 0,
    activeContacts: 0,
    scheduledToday: 0,
    sentCompleted: 0,
    pendingQueue: 0,
    failedQueue: 0,
  })

  const [queueDistribution, setQueueDistribution] = useState<QueueStatusCount[]>([])
  const [upcomingSchedules, setUpcomingSchedules] = useState<UpcomingScheduleItem[]>([])

  // Greeting in pt-BR
  const greeting = useMemo(() => {
    const hour = new Date().getHours()
    if (hour < 12) return 'Bom dia'
    if (hour < 18) return 'Boa tarde'
    return 'Boa noite'
  }, [])

  const currentDateFormatted = useMemo(() => {
    return new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'America/Sao_Paulo',
    }).format(new Date())
  }, [])

  const loadDashboardData = async () => {
    setLoading(true)
    try {
      // 1. Mensagens ativas
      const messagesCount = await pb.collection('messages').getList(1, 1, {
        filter: 'active = true',
      })

      // 2. Agendamentos ativos
      let schedFilter = 'active = true'
      if (selectedUnitId !== 'all') {
        schedFilter += ` && (unit_scope = "${selectedUnitId}" || unit_scope = "")`
      }
      const schedulesList = await pb.collection('schedules').getFullList({
        filter: schedFilter,
        expand: 'message,unit_scope',
      })

      // 3. Destinatários ativos (contatos)
      let contactFilter = 'active = true'
      if (selectedUnitId !== 'all') {
        contactFilter += ` && unit = "${selectedUnitId}"`
      }
      const contactsCount = await pb.collection('contacts').getList(1, 1, {
        filter: contactFilter,
      })

      // 4. Fila de envio (Queue Items)
      // Definir data de corte
      const todayStr = new Date().toISOString().split('T')[0]

      let queueFilterBase = ''
      if (selectedUnitId !== 'all') {
        queueFilterBase = `unit = "${selectedUnitId}"`
      }

      // Buscar itens da fila para cálculo real
      const queueList = await pb.collection('queue_items').getFullList({
        filter: queueFilterBase || undefined,
      })

      let scheduledTodayCount = 0
      let sentCount = 0
      let pendingCount = 0
      let failedCount = 0

      const statusMap: Record<string, number> = {
        programado: 0,
        pendente: 0,
        processando: 0,
        aceito: 0,
        enviado: 0,
        entregue: 0,
        falhou: 0,
        cancelado: 0,
      }

      for (const item of queueList) {
        const s = item.status
        if (statusMap[s] !== undefined) {
          statusMap[s] += 1
        }

        if (item.scheduled_at && item.scheduled_at.startsWith(todayStr)) {
          if (s === 'programado' || s === 'pendente') {
            scheduledTodayCount++
          }
        }

        if (s === 'enviado' || s === 'entregue') {
          sentCount++
        } else if (s === 'pendente' || s === 'processando') {
          pendingCount++
        } else if (s === 'falhou') {
          failedCount++
        }
      }

      setStats({
        totalMessages: messagesCount.totalItems,
        activeSchedules: schedulesList.length,
        activeContacts: contactsCount.totalItems,
        scheduledToday: scheduledTodayCount,
        sentCompleted: sentCount,
        pendingQueue: pendingCount,
        failedQueue: failedCount,
      })

      // Distribuição de status da fila
      setQueueDistribution([
        {
          status: 'programado',
          label: 'Programado',
          count: statusMap.programado,
          color: '#BDA3D2',
        },
        { status: 'pendente', label: 'Pendente', count: statusMap.pendente, color: '#EAB308' },
        {
          status: 'processando',
          label: 'Processando',
          count: statusMap.processando,
          color: '#3B82F6',
        },
        { status: 'enviado', label: 'Enviado', count: statusMap.enviado, color: '#783FA1' },
        { status: 'entregue', label: 'Entregue', count: statusMap.entregue, color: '#16A34A' },
        { status: 'falhou', label: 'Falhou', count: statusMap.falhou, color: '#DC2626' },
        { status: 'cancelado', label: 'Cancelado', count: statusMap.cancelado, color: '#6B7280' },
      ])

      // Próximos agendamentos
      const upcoming: UpcomingScheduleItem[] = []
      for (const sched of schedulesList.slice(0, 8)) {
        // buscar horários
        const times = await pb.collection('schedule_times').getFullList({
          filter: `schedule = "${sched.id}"`,
        })
        const timeStrs = times.map((t) => t.time).join(', ') || 'Sem horário'

        const msgTitle = sched.expand?.message?.title || 'Mensagem agendada'
        const uName = sched.expand?.unit_scope?.name || 'Todas as Unidades'

        upcoming.push({
          id: sched.id,
          name: sched.name,
          messageTitle: msgTitle,
          frequency:
            sched.frequency === 'unico'
              ? 'Único'
              : sched.frequency === 'diario'
                ? 'Diário'
                : 'Semanal',
          nextTime: `${sched.start_date} ${timeStrs}`,
          unitName: uName,
        })
      }
      setUpcomingSchedules(upcoming)
    } catch (e) {
      console.error('Erro ao carregar métricas do dashboard:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDashboardData()
  }, [selectedUnitId, period])

  return (
    <div className="space-y-6">
      {/* Top Greeting & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm">
        <div>
          <h2 className="text-xl md:text-2xl font-bold text-[#302338]">
            {greeting}, {user?.name?.split(' ')[0] || 'Colaborador'}!
          </h2>
          <p className="text-xs text-[#302338]/70 capitalize">{currentDateFormatted}</p>
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          {profile === 'admin_geral' && (
            <div className="flex items-center gap-1.5 bg-[#F7F1E5] px-3 py-1.5 rounded-lg border border-[#BDA3D2]/40 text-xs">
              <Building className="size-3.5 text-[#783FA1]" />
              <select
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value)}
                className="bg-transparent font-medium text-[#302338] focus:outline-none cursor-pointer"
                aria-label="Filtrar por unidade"
              >
                <option value="all">Todas as unidades</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-1.5 bg-[#F7F1E5] px-3 py-1.5 rounded-lg border border-[#BDA3D2]/40 text-xs">
            <Filter className="size-3.5 text-[#783FA1]" />
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as any)}
              className="bg-transparent font-medium text-[#302338] focus:outline-none cursor-pointer"
              aria-label="Período do relatório"
            >
              <option value="today">Hoje</option>
              <option value="7days">Últimos 7 dias</option>
              <option value="30days">Últimos 30 dias</option>
            </select>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={loadDashboardData}
            disabled={loading}
            className="border-[#BDA3D2]/50 text-[#45205F] hover:bg-[#BDA3D2]/20"
            aria-label="Atualizar dados do dashboard"
          >
            <RefreshCw className={`size-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>
      </div>

      {/* Grid de 7 Indicadores Reais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Mensagens Cadastradas */}
        <div className="bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-[#302338]/70">Mensagens Cadastradas</p>
            <p className="text-2xl md:text-3xl font-bold text-[#45205F] mt-1.5">
              {stats.totalMessages}
            </p>
            <p className="text-[11px] text-[#783FA1] font-medium mt-1">Biblioteca ativa</p>
          </div>
          <div className="p-3 bg-[#BDA3D2]/20 text-[#783FA1] rounded-xl">
            <MessageSquareText className="size-6" />
          </div>
        </div>

        {/* 2. Agendamentos Ativos */}
        <div className="bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-[#302338]/70">Agendamentos Ativos</p>
            <p className="text-2xl md:text-3xl font-bold text-[#45205F] mt-1.5">
              {stats.activeSchedules}
            </p>
            <p className="text-[11px] text-[#783FA1] font-medium mt-1">Regras programadas</p>
          </div>
          <div className="p-3 bg-[#BDA3D2]/20 text-[#783FA1] rounded-xl">
            <CalendarClock className="size-6" />
          </div>
        </div>

        {/* 3. Destinatários Ativos */}
        <div className="bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-[#302338]/70">Destinatários Ativos</p>
            <p className="text-2xl md:text-3xl font-bold text-[#45205F] mt-1.5">
              {stats.activeContacts}
            </p>
            <p className="text-[11px] text-[#783FA1] font-medium mt-1">Contatos no banco</p>
          </div>
          <div className="p-3 bg-[#BDA3D2]/20 text-[#783FA1] rounded-xl">
            <Users2 className="size-6" />
          </div>
        </div>

        {/* 4. Envios Programados para Hoje */}
        <div className="bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-[#302338]/70">Envios para Hoje</p>
            <p className="text-2xl md:text-3xl font-bold text-[#783FA1] mt-1.5">
              {stats.scheduledToday}
            </p>
            <p className="text-[11px] text-[#302338]/70 mt-1">Fila do dia atual</p>
          </div>
          <div className="p-3 bg-[#783FA1]/15 text-[#783FA1] rounded-xl">
            <CalendarCheck2 className="size-6" />
          </div>
        </div>

        {/* 5. Envios Realizados */}
        <div className="bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-[#302338]/70">Envios Concluídos</p>
            <p className="text-2xl md:text-3xl font-bold text-emerald-700 mt-1.5">
              {stats.sentCompleted}
            </p>
            <p className="text-[11px] text-emerald-600 font-medium mt-1">Enviados / Entregues</p>
          </div>
          <div className="p-3 bg-emerald-100 text-emerald-700 rounded-xl">
            <CheckCircle2 className="size-6" />
          </div>
        </div>

        {/* 6. Envios Pendentes */}
        <div className="bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-[#302338]/70">Envios Pendentes</p>
            <p className="text-2xl md:text-3xl font-bold text-amber-700 mt-1.5">
              {stats.pendingQueue}
            </p>
            <p className="text-[11px] text-amber-600 font-medium mt-1">Aguardando processamento</p>
          </div>
          <div className="p-3 bg-amber-100 text-amber-700 rounded-xl">
            <Clock className="size-6" />
          </div>
        </div>

        {/* 7. Falhas de Envio */}
        <div className="bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm flex items-start justify-between sm:col-span-2 lg:col-span-2">
          <div>
            <p className="text-xs font-semibold text-[#302338]/70">Falhas de Envio</p>
            <p className="text-2xl md:text-3xl font-bold text-rose-700 mt-1.5">
              {stats.failedQueue}
            </p>
            <p className="text-[11px] text-rose-600 font-medium mt-1">
              Registros que atingiram limite de 3 tentativas
            </p>
          </div>
          <div className="p-3 bg-rose-100 text-rose-700 rounded-xl">
            <AlertTriangle className="size-6" />
          </div>
        </div>
      </div>

      {/* Gráficos e Status da Fila */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Status da Fila de Envio (Gráfico / Barras de Distribuição) */}
        <div className="bg-[#FFFDF8] p-6 rounded-2xl border border-[#BDA3D2]/30 shadow-sm lg:col-span-1 space-y-4">
          <div className="flex items-center justify-between border-b border-[#BDA3D2]/20 pb-3">
            <h3 className="font-bold text-sm text-[#302338] flex items-center gap-2">
              <Layers className="size-4 text-[#783FA1]" />
              Status da Fila de Envio
            </h3>
            <span className="text-xs text-[#302338]/60">Tempo real</span>
          </div>

          <div className="space-y-3 pt-1">
            {queueDistribution.map((item) => (
              <div key={item.status} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#302338] flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    {item.label}
                  </span>
                  <span className="font-bold text-[#45205F]">{item.count}</span>
                </div>
                <div className="h-2 w-full bg-[#F7F1E5] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${stats.pendingQueue + stats.sentCompleted + stats.failedQueue > 0 ? (item.count / (stats.pendingQueue + stats.sentCompleted + stats.failedQueue)) * 100 : 0}%`,
                      backgroundColor: item.color,
                      minWidth: item.count > 0 ? '6px' : '0px',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="pt-2">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="w-full text-xs text-[#45205F] border-[#BDA3D2]/40"
            >
              <Link to="/fila" className="flex items-center justify-center gap-1.5">
                Ver fila completa
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </div>
        </div>

        {/* Próximos Agendamentos */}
        <div className="bg-[#FFFDF8] p-6 rounded-2xl border border-[#BDA3D2]/30 shadow-sm lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between border-b border-[#BDA3D2]/20 pb-3">
            <h3 className="font-bold text-sm text-[#302338] flex items-center gap-2">
              <CalendarClock className="size-4 text-[#783FA1]" />
              Próximos Agendamentos Programados
            </h3>
            <Link
              to="/agendamentos"
              className="text-xs font-semibold text-[#783FA1] hover:underline flex items-center gap-1"
            >
              Gerenciar todos
              <ArrowRight className="size-3" />
            </Link>
          </div>

          {upcomingSchedules.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-medium text-[#302338]/70">
                Nenhum agendamento ativo cadastrado.
              </p>
              <p className="text-xs text-[#302338]/50">
                Crie seu primeiro agendamento na aba "Agendamentos".
              </p>
              <Button
                asChild
                size="sm"
                className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] mt-2"
              >
                <Link to="/agendamentos">Criar Agendamento</Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#BDA3D2]/20 text-[#302338]/70 font-semibold">
                    <th scope="col" className="pb-2.5">
                      Agendamento
                    </th>
                    <th scope="col" className="pb-2.5">
                      Mensagem
                    </th>
                    <th scope="col" className="pb-2.5">
                      Frequência
                    </th>
                    <th scope="col" className="pb-2.5">
                      Início / Horários
                    </th>
                    <th scope="col" className="pb-2.5">
                      Escopo
                    </th>
                    <th scope="col" className="pb-2.5 text-right">
                      Ações
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#BDA3D2]/15">
                  {upcomingSchedules.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F7F1E5]/50">
                      <td className="py-3 font-semibold text-[#45205F]">{s.name}</td>
                      <td className="py-3 text-[#302338] max-w-[160px] truncate">
                        {s.messageTitle}
                      </td>
                      <td className="py-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#BDA3D2]/30 text-[#45205F]">
                          {s.frequency}
                        </span>
                      </td>
                      <td className="py-3 text-[#302338]/80 font-mono text-[11px]">{s.nextTime}</td>
                      <td className="py-3 text-[#302338]/70">{s.unitName}</td>
                      <td className="py-3 text-right">
                        <Button
                          asChild
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs text-[#783FA1] hover:text-[#45205F]"
                          aria-label={`Ver agendamento ${s.name} na fila`}
                        >
                          <Link to="/fila">Ver na Fila</Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
