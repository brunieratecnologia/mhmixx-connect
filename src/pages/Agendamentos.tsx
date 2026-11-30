import React, { useState, useEffect, useMemo } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useUnit } from '@/contexts/UnitContext'
import { logAudit } from '@/lib/audit'
import { WhatsAppPreviewBubble } from '@/components/WhatsAppPreviewBubble'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  CalendarClock,
  Plus,
  Edit2,
  PowerOff,
  Power,
  Users2,
  Clock,
  Building,
  Network,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Info,
  Layers,
  ChevronRight,
  ChevronLeft,
  X,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

interface ScheduleRecord {
  id: string
  name: string
  message: string
  frequency: 'unico' | 'diario' | 'semanal'
  weekdays?: number[]
  start_date: string
  end_date?: string
  active?: boolean
  immediate?: boolean
  unit_scope?: string
  created: string
  expand?: {
    message?: { title: string; content: string; priority: string }
    unit_scope?: { name: string }
  }
}

interface ContactOption {
  id: string
  name: string
  phone: string
  unit: string
  sector: string
}

interface SectorOption {
  id: string
  name: string
  unit: string
}

interface MessageOption {
  id: string
  title: string
  content: string
  priority: string
}

const WEEKDAYS = [
  { id: 0, label: 'Dom' },
  { id: 1, label: 'Seg' },
  { id: 2, label: 'Ter' },
  { id: 3, label: 'Qua' },
  { id: 4, label: 'Qui' },
  { id: 5, label: 'Sex' },
  { id: 6, label: 'Sáb' },
]

export default function Agendamentos() {
  const { profile, user } = useAuth()
  const { units } = useUnit()

  const [schedules, setSchedules] = useState<ScheduleRecord[]>([])
  const [messages, setMessages] = useState<MessageOption[]>([])
  const [contacts, setContacts] = useState<ContactOption[]>([])
  const [sectors, setSectors] = useState<SectorOption[]>([])
  const [loading, setLoading] = useState(true)

  // Wizard Dialog State
  const [wizardOpen, setWizardOpen] = useState(false)
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [editingSched, setEditingSched] = useState<ScheduleRecord | null>(null)

  // Form Fields
  const [schedName, setSchedName] = useState('')
  const [selectedMessageId, setSelectedMessageId] = useState('')
  const [unitScope, setUnitScope] = useState<string>('all')

  // Destinatários selecionados
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([])
  const [selectedSectorIds, setSelectedSectorIds] = useState<string[]>([])
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([])

  // Frequência e Horários
  const [frequency, setFrequency] = useState<'unico' | 'diario' | 'semanal'>('diario')
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([1, 2, 3, 4, 5])
  const [timesList, setTimesList] = useState<string[]>(['08:00'])
  const [newTimeInput, setNewTimeInput] = useState('14:00')
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0])
  const [endDate, setEndDate] = useState('')
  const [active, setActive] = useState(true)

  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const canEdit = profile !== 'visualizador'

  const fetchData = async () => {
    setLoading(true)
    try {
      const [schedRes, msgRes, contactRes, sectorRes] = await Promise.all([
        pb.collection('schedules').getFullList<ScheduleRecord>({
          sort: '-created',
          expand: 'message,unit_scope',
        }),
        pb.collection('messages').getFullList<MessageOption>({
          filter: 'active = true',
          sort: 'title',
        }),
        pb.collection('contacts').getFullList<ContactOption>({
          filter: 'active = true',
          sort: 'name',
        }),
        pb.collection('sectors').getFullList<SectorOption>({
          filter: 'active = true',
          sort: 'name',
        }),
      ])
      setSchedules(schedRes)
      setMessages(msgRes)
      setContacts(contactRes)
      setSectors(sectorRes)
    } catch (e) {
      console.error('Erro ao buscar agendamentos:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [])

  // DEDUPLICAÇÃO DE DESTINATÁRIOS
  // Um contato selecionado individualmente e também pertencente a setor/unidade selecionado aparece UMA ÚNICA VEZ
  const resolvedRecipients = useMemo(() => {
    const contactMap = new Map<string, ContactOption>()

    // 1. Contatos das Unidades Selecionadas
    for (const uId of selectedUnitIds) {
      const unitContacts = contacts.filter((c) => c.unit === uId)
      for (const uc of unitContacts) {
        contactMap.set(uc.id, uc)
      }
    }

    // 2. Contatos dos Setores Selecionados
    for (const sId of selectedSectorIds) {
      const sectorContacts = contacts.filter((c) => c.sector === sId)
      for (const sc of sectorContacts) {
        contactMap.set(sc.id, sc)
      }
    }

    // 3. Contatos Individuais Selecionados
    for (const cId of selectedContactIds) {
      const found = contacts.find((c) => c.id === cId)
      if (found) {
        contactMap.set(found.id, found)
      }
    }

    return Array.from(contactMap.values()).sort((a, b) => a.name.localeCompare(b.name))
  }, [contacts, selectedContactIds, selectedSectorIds, selectedUnitIds])

  // CÁLCULO DAS PRÓXIMAS 10 OCORRÊNCIAS (FUSO AMERICA/SAO_PAULO)
  const nextOccurrencesPreview = useMemo(() => {
    if (!startDate || timesList.length === 0) return []

    const occurrences: string[] = []
    const sortedTimes = [...timesList].sort()

    // Data inicial de cálculo
    const startObj = new Date(`${startDate}T00:00:00-03:00`)
    let currentDay = new Date(startObj)

    const endObj = endDate ? new Date(`${endDate}T23:59:59-03:00`) : null

    let safetyLoops = 0
    while (occurrences.length < 10 && safetyLoops < 90) {
      safetyLoops++

      if (endObj && currentDay > endObj) break

      const dayOfWeek = currentDay.getDay() // 0=Dom ... 6=Sab
      let shouldRunToday = false

      if (frequency === 'unico') {
        shouldRunToday = safetyLoops === 1
      } else if (frequency === 'diario') {
        shouldRunToday = true
      } else if (frequency === 'semanal') {
        shouldRunToday = selectedWeekdays.includes(dayOfWeek)
      }

      if (shouldRunToday) {
        const yyyy = currentDay.getFullYear()
        const mm = String(currentDay.getMonth() + 1).padStart(2, '0')
        const dd = String(currentDay.getDate()).padStart(2, '0')
        const weekdayLabel = WEEKDAYS.find((w) => w.id === dayOfWeek)?.label || ''

        for (const t of sortedTimes) {
          if (occurrences.length < 10) {
            occurrences.push(`${dd}/${mm}/${yyyy} (${weekdayLabel}) às ${t} [America/Sao_Paulo]`)
          }
        }
      }

      if (frequency === 'unico') break

      // Avançar 1 dia
      currentDay.setDate(currentDay.getDate() + 1)
    }

    return occurrences
  }, [startDate, endDate, frequency, selectedWeekdays, timesList])

  const openEditWizard = async (sched: ScheduleRecord) => {
    setEditingSched(sched)
    setStep(1)
    setSchedName(sched.name)
    setSelectedMessageId(sched.message)
    setUnitScope(sched.unit_scope || 'all')
    setFrequency(sched.frequency)
    setSelectedWeekdays(Array.isArray(sched.weekdays) ? sched.weekdays : [1, 2, 3, 4, 5])
    setStartDate(
      sched.start_date ? sched.start_date.slice(0, 10) : new Date().toISOString().split('T')[0],
    )
    setEndDate(sched.end_date || '')
    setActive(sched.active !== false)
    setSelectedContactIds([])
    setSelectedSectorIds([])
    setSelectedUnitIds([])
    setTimesList(['08:00'])
    setNewTimeInput('14:00')
    setFormError(null)
    setWizardOpen(true)

    // Carrega os horários e destinatários persistidos deste agendamento.
    try {
      const [timesRes, recipsRes] = await Promise.all([
        pb.collection('schedule_times').getFullList<{
          id: string
          schedule: string
          time: string
        }>({ filter: `schedule = "${sched.id}"`, sort: 'time' }),
        pb.collection('schedule_recipients').getFullList<{
          id: string
          schedule: string
          recipient_type: 'contact' | 'sector' | 'unit'
          contact?: string
          sector?: string
          unit?: string
        }>({ filter: `schedule = "${sched.id}"` }),
      ])
      const times = timesRes
        .map((t) => (t.time || '').slice(0, 5))
        .filter((t) => /^\d{2}:\d{2}$/.test(t))
      if (times.length) setTimesList(Array.from(new Set(times)).sort())
      for (const r of recipsRes) {
        if (r.recipient_type === 'contact' && r.contact) {
          setSelectedContactIds((prev) =>
            prev.includes(r.contact!) ? prev : [...prev, r.contact!],
          )
        } else if (r.recipient_type === 'sector' && r.sector) {
          setSelectedSectorIds((prev) => (prev.includes(r.sector!) ? prev : [...prev, r.sector!]))
        } else if (r.recipient_type === 'unit' && r.unit) {
          setSelectedUnitIds((prev) => (prev.includes(r.unit!) ? prev : [...prev, r.unit!]))
        }
      }
    } catch (e) {
      console.error('Erro ao carregar horários/destinatários do agendamento:', e)
      setFormError(
        'Não foi possível carregar os horários e destinatários salvos deste agendamento.',
      )
    }
  }

  const openNewWizard = () => {
    setEditingSched(null)
    setStep(1)
    setSchedName('')
    setSelectedMessageId(messages[0]?.id || '')
    setUnitScope('all')
    setSelectedContactIds([])
    setSelectedSectorIds([])
    setSelectedUnitIds([])
    setFrequency('diario')
    setSelectedWeekdays([1, 2, 3, 4, 5])
    setTimesList(['08:00'])
    setStartDate(new Date().toISOString().split('T')[0])
    setEndDate('')
    setActive(true)
    setFormError(null)
    setWizardOpen(true)
  }

  const addTime = () => {
    if (!newTimeInput) return
    if (!timesList.includes(newTimeInput)) {
      setTimesList((prev) => [...prev, newTimeInput].sort())
    }
  }

  const removeTime = (t: string) => {
    setTimesList((prev) => prev.filter((item) => item !== t))
  }

  const toggleWeekday = (day: number) => {
    setSelectedWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    )
  }

  const handleSaveSchedule = async () => {
    if (!schedName.trim()) {
      setFormError('Informe o nome do agendamento.')
      setStep(1)
      return
    }
    if (!selectedMessageId) {
      setFormError('Selecione uma mensagem da biblioteca.')
      setStep(1)
      return
    }
    if (resolvedRecipients.length === 0) {
      setFormError('Selecione ao menos um destinatário (contato, setor ou unidade).')
      setStep(2)
      return
    }
    if (timesList.length === 0) {
      setFormError('Adicione pelo menos um horário de envio.')
      setStep(3)
      return
    }

    setSaving(true)
    setFormError(null)

    try {
      const selectedMsg = messages.find((m) => m.id === selectedMessageId)
      const payload = {
        name: schedName.trim(),
        message: selectedMessageId,
        frequency,
        weekdays: selectedWeekdays,
        start_date: startDate,
        end_date: endDate || null,
        active,
        immediate: false, // Desabilitado nesta versão conforme requisitos
        user_responsible: user?.id || null,
        unit_scope: unitScope !== 'all' ? unitScope : null,
      }

      let schedRecord: ScheduleRecord

      if (editingSched) {
        schedRecord = await pb.collection('schedules').update(editingSched.id, payload)
        await logAudit('update', 'schedules', schedRecord.id, payload)

        // Limpar horários e destinatários anteriores para recriar
        const oldTimes = await pb
          .collection('schedule_times')
          .getFullList({ filter: `schedule = "${schedRecord.id}"` })
        for (const ot of oldTimes) await pb.collection('schedule_times').delete(ot.id)

        const oldRecips = await pb
          .collection('schedule_recipients')
          .getFullList({ filter: `schedule = "${schedRecord.id}"` })
        for (const or of oldRecips) await pb.collection('schedule_recipients').delete(or.id)
      } else {
        schedRecord = await pb.collection('schedules').create(payload)
        await logAudit('create', 'schedules', schedRecord.id, payload)
      }

      // Salvar Horários
      for (const t of timesList) {
        await pb.collection('schedule_times').create({
          schedule: schedRecord.id,
          time: t,
        })
      }

      // Salvar Seleções de Destinatários
      for (const uId of selectedUnitIds) {
        await pb.collection('schedule_recipients').create({
          schedule: schedRecord.id,
          recipient_type: 'unit',
          unit: uId,
        })
      }
      for (const sId of selectedSectorIds) {
        await pb.collection('schedule_recipients').create({
          schedule: schedRecord.id,
          recipient_type: 'sector',
          sector: sId,
        })
      }
      for (const cId of selectedContactIds) {
        await pb.collection('schedule_recipients').create({
          schedule: schedRecord.id,
          recipient_type: 'contact',
          contact: cId,
        })
      }

      // GERAÇÃO PERSISTENTE DAS PRIMEIRAS OCORRÊNCIAS NA FILA COM SNAPSHOT
      // Garante ocorrências imediatas na fila prontas para o executor Maestro
      if (active && selectedMsg) {
        const todayStr = new Date().toISOString().split('T')[0]
        for (const recipient of resolvedRecipients) {
          for (const t of timesList) {
            const scheduledAt = `${startDate >= todayStr ? startDate : todayStr} ${t}:00`
            const idempotencyKey = `sched_${schedRecord.id}_${recipient.id}_${scheduledAt.replace(/[^0-9]/g, '')}`

            try {
              await pb.collection('queue_items').create({
                schedule: schedRecord.id,
                message: selectedMsg.id,
                contact: recipient.id,
                recipient_name: recipient.name,
                recipient_phone: recipient.phone,
                unit: recipient.unit,
                sector: recipient.sector,
                message_title: selectedMsg.title,
                content_snapshot: selectedMsg.content, // Snapshot no momento da geração!
                scheduled_at: scheduledAt,
                status: 'programado',
                attempts: 0,
                max_attempts: 3,
                idempotency_key: idempotencyKey,
              })
            } catch (_) {
              // Se já existir pela idempotency_key, ignora
            }
          }
        }
      }

      await fetchData()
      setWizardOpen(false)
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Falha ao salvar agendamento.')
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (s: ScheduleRecord) => {
    if (!canEdit) return
    const nextStatus = !s.active
    try {
      await pb.collection('schedules').update(s.id, { active: nextStatus })
      await logAudit(nextStatus ? 'activate' : 'deactivate', 'schedules', s.id, {
        active: nextStatus,
      })
      await fetchData()
    } catch (err: unknown) {
      alert('Erro ao alterar status: ' + (err instanceof Error ? err.message : String(err)))
    }
  }

  const selectedMsgObj = messages.find((m) => m.id === selectedMessageId)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-[#302338] flex items-center gap-2">
            <CalendarClock className="size-5 text-[#783FA1]" />
            Agendamentos de Mensagens Automáticas
          </h2>
          <p className="text-xs text-[#302338]/70 mt-0.5">
            Disparos programados por unidade, setor e contatos individuais com deduplicação
            automática e fuso America/Sao_Paulo.
          </p>
        </div>

        {canEdit && (
          <Button
            onClick={openNewWizard}
            className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] font-semibold text-xs flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Plus className="size-4" />
            Novo Agendamento
          </Button>
        )}
      </div>

      {/* Lista de Agendamentos */}
      <div className="bg-[#FFFDF8] rounded-2xl border border-[#BDA3D2]/30 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#302338]/70 flex items-center justify-center gap-2">
            <Loader2 className="size-4 animate-spin text-[#783FA1]" />
            Carregando agendamentos...
          </div>
        ) : schedules.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-semibold text-[#302338]">Nenhum agendamento programado.</p>
            <p className="text-xs text-[#302338]/60">
              Crie regras automáticas para disparar alertas e avisos aos colaboradores.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#BDA3D2]/20 bg-[#F7F1E5]/50 text-[#302338]/80 font-semibold">
                  <th scope="col" className="p-3.5 pl-5">
                    Nome do Agendamento
                  </th>
                  <th scope="col" className="p-3.5">
                    Mensagem Vinculada
                  </th>
                  <th scope="col" className="p-3.5">
                    Frequência
                  </th>
                  <th scope="col" className="p-3.5">
                    Período / Início
                  </th>
                  <th scope="col" className="p-3.5">
                    Status
                  </th>
                  <th scope="col" className="p-3.5 pr-5 text-right">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#BDA3D2]/15">
                {schedules.map((sched) => (
                  <tr key={sched.id} className="hover:bg-[#F7F1E5]/40 transition-colors">
                    <td className="p-3.5 pl-5 font-bold text-[#45205F]">
                      {sched.name}
                      {sched.expand?.unit_scope && (
                        <div className="text-[10px] text-[#783FA1] font-normal">
                          Escopo: {sched.expand.unit_scope.name}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 text-[#302338]">
                      <span className="font-semibold text-[#45205F]">
                        {sched.expand?.message?.title || 'Mensagem não encontrada'}
                      </span>
                    </td>
                    <td className="p-3.5">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#BDA3D2]/25 text-[#45205F]">
                        {sched.frequency === 'unico'
                          ? 'Envio Único'
                          : sched.frequency === 'diario'
                            ? 'Repetição Diária'
                            : 'Repetição Semanal'}
                      </span>
                    </td>
                    <td className="p-3.5 text-[#302338]/80 font-mono text-[11px]">
                      {sched.start_date}
                      {sched.end_date ? ` até ${sched.end_date}` : ' (contínuo)'}
                    </td>
                    <td className="p-3.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          sched.active
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-gray-200 text-gray-700'
                        }`}
                      >
                        {sched.active ? (
                          <>
                            <CheckCircle2 className="size-2.5" />
                            Ativo
                          </>
                        ) : (
                          <>
                            <PowerOff className="size-2.5" />
                            Inativo
                          </>
                        )}
                      </span>
                    </td>
                    <td className="p-3.5 pr-5 text-right space-x-1">
                      {canEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditWizard(sched)}
                          className="h-7 text-xs text-[#45205F] hover:text-[#783FA1]"
                        >
                          <Edit2 className="size-3 mr-1" />
                          Editar
                        </Button>
                      )}
                      {canEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => toggleStatus(sched)}
                          className={`h-7 text-xs ${
                            sched.active
                              ? 'text-amber-700 hover:text-amber-800'
                              : 'text-emerald-700 hover:text-emerald-800'
                          }`}
                        >
                          {sched.active ? (
                            <>
                              <PowerOff className="size-3 mr-1" />
                              Desativar
                            </>
                          ) : (
                            <>
                              <Power className="size-3 mr-1" />
                              Reativar
                            </>
                          )}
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

      {/* Wizard Criar/Editar Agendamento */}
      <Dialog open={wizardOpen} onOpenChange={setWizardOpen}>
        <DialogContent className="bg-[#FFFDF8] border-[#BDA3D2]/40 max-w-3xl text-[#302338]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#45205F] flex items-center justify-between border-b border-[#BDA3D2]/20 pb-3">
              <span>{editingSched ? 'Editar Agendamento' : 'Novo Agendamento Inteligente'}</span>
              {/* Stepper Header */}
              <div className="flex items-center gap-2 text-xs font-semibold">
                <span
                  className={`px-2 py-0.5 rounded-full ${step === 1 ? 'bg-[#783FA1] text-white' : 'bg-[#F7F1E5] text-[#302338]'}`}
                >
                  1. Identificação
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full ${step === 2 ? 'bg-[#783FA1] text-white' : 'bg-[#F7F1E5] text-[#302338]'}`}
                >
                  2. Destinatários
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full ${step === 3 ? 'bg-[#783FA1] text-white' : 'bg-[#F7F1E5] text-[#302338]'}`}
                >
                  3. Frequência
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full ${step === 4 ? 'bg-[#783FA1] text-white' : 'bg-[#F7F1E5] text-[#302338]'}`}
                >
                  4. Revisão
                </span>
              </div>
            </DialogTitle>
          </DialogHeader>

          {formError && (
            <div
              role="alert"
              className="p-3 text-xs bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-2"
            >
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* ETAPA 1: Identificação & Mensagem */}
          {step === 1 && (
            <div className="space-y-4 py-2">
              <div className="space-y-1">
                <Label htmlFor="sched-name" className="text-xs font-semibold">
                  Nome do Agendamento *
                </Label>
                <Input
                  id="sched-name"
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  placeholder="Ex.: Verificação Diária de Freezers - Fábrica e Filiais"
                  className="bg-white border-[#BDA3D2]/50 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="sched-msg" className="text-xs font-semibold">
                      Selecione a Mensagem da Biblioteca *
                    </Label>
                    <select
                      id="sched-msg"
                      value={selectedMessageId}
                      onChange={(e) => setSelectedMessageId(e.target.value)}
                      className="w-full h-9 rounded-md border border-[#BDA3D2]/50 bg-white px-2 text-xs text-[#302338]"
                    >
                      {messages.map((m) => (
                        <option key={m.id} value={m.id}>
                          [{m.priority}] {m.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="sched-unit-scope" className="text-xs font-semibold">
                      Restringir Escopo por Unidade (opcional)
                    </Label>
                    <select
                      id="sched-unit-scope"
                      value={unitScope}
                      onChange={(e) => setUnitScope(e.target.value)}
                      className="w-full h-9 rounded-md border border-[#BDA3D2]/50 bg-white px-2 text-xs text-[#302338]"
                    >
                      <option value="all">Todas as Unidades (Geral)</option>
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Checkbox de Envio Imediato Desabilitado conforme especificação */}
                  <div className="pt-2">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="flex items-center gap-2 p-2.5 bg-[#F7F1E5]/60 border border-[#BDA3D2]/30 rounded-lg cursor-not-allowed opacity-80">
                          <input
                            type="checkbox"
                            disabled
                            id="immediate-check"
                            className="size-4 text-[#783FA1] rounded border-[#BDA3D2] cursor-not-allowed"
                          />
                          <Label
                            htmlFor="immediate-check"
                            className="text-xs font-medium text-[#302338]/70 cursor-not-allowed"
                          >
                            Envio imediato — disponível após homologação da integração
                          </Label>
                        </div>
                      </TooltipTrigger>
                      <TooltipContent className="bg-[#45205F] text-white text-xs max-w-xs">
                        Disponível após homologação da integração com Adapta Maestro e provedor
                        WhatsApp.
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </div>

                {/* Prévia da Mensagem */}
                <div className="p-3 bg-[#F7F1E5] rounded-xl border border-[#BDA3D2]/30 flex flex-col items-center">
                  <span className="text-[11px] font-semibold text-[#45205F] self-start mb-2">
                    Prévia do Conteúdo:
                  </span>
                  {selectedMsgObj ? (
                    <WhatsAppPreviewBubble
                      title={selectedMsgObj.title}
                      content={selectedMsgObj.content}
                      priority={selectedMsgObj.priority}
                    />
                  ) : (
                    <p className="text-xs text-center text-[#302338]/60 my-auto">
                      Selecione uma mensagem.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ETAPA 2: Seleção de Destinatários (Individuais, Setores e Unidades) */}
          {step === 2 && (
            <div className="space-y-4 py-2">
              <div className="p-3 bg-[#BDA3D2]/15 border border-[#BDA3D2]/30 rounded-xl text-xs flex justify-between items-center text-[#45205F]">
                <span className="font-semibold">
                  Total de destinatários únicos resolvidos (deduplicados):
                </span>
                <span className="bg-[#783FA1] text-white px-2.5 py-0.5 rounded-full font-bold">
                  {resolvedRecipients.length} contatos
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* 1. Unidades Inteiras */}
                <div className="p-3 bg-white rounded-xl border border-[#BDA3D2]/40 space-y-2">
                  <span className="text-xs font-bold text-[#45205F] flex items-center gap-1.5">
                    <Building className="size-3.5 text-[#783FA1]" />
                    Unidades Inteiras
                  </span>
                  <div className="max-h-48 overflow-y-auto space-y-1.5 text-xs">
                    {units.map((u) => (
                      <label
                        key={u.id}
                        className="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-[#F7F1E5]"
                      >
                        <input
                          type="checkbox"
                          checked={selectedUnitIds.includes(u.id)}
                          onChange={() =>
                            setSelectedUnitIds((prev) =>
                              prev.includes(u.id)
                                ? prev.filter((id) => id !== u.id)
                                : [...prev, u.id],
                            )
                          }
                          className="size-3.5 text-[#783FA1] rounded border-[#BDA3D2]"
                        />
                        <span className="truncate">{u.name}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* 2. Setores Inteiros */}
                <div className="p-3 bg-white rounded-xl border border-[#BDA3D2]/40 space-y-2">
                  <span className="text-xs font-bold text-[#45205F] flex items-center gap-1.5">
                    <Network className="size-3.5 text-[#783FA1]" />
                    Setores Inteiros
                  </span>
                  <div className="max-h-48 overflow-y-auto space-y-1.5 text-xs">
                    {sectors.map((s) => (
                      <label
                        key={s.id}
                        className="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-[#F7F1E5]"
                      >
                        <input
                          type="checkbox"
                          checked={selectedSectorIds.includes(s.id)}
                          onChange={() =>
                            setSelectedSectorIds((prev) =>
                              prev.includes(s.id)
                                ? prev.filter((id) => id !== s.id)
                                : [...prev, s.id],
                            )
                          }
                          className="size-3.5 text-[#783FA1] rounded border-[#BDA3D2]"
                        />
                        <span className="truncate">{s.name}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* 3. Contatos Individuais */}
                <div className="p-3 bg-white rounded-xl border border-[#BDA3D2]/40 space-y-2">
                  <span className="text-xs font-bold text-[#45205F] flex items-center gap-1.5">
                    <Users2 className="size-3.5 text-[#783FA1]" />
                    Contatos Individuais
                  </span>
                  <div className="max-h-48 overflow-y-auto space-y-1.5 text-xs">
                    {contacts.map((c) => (
                      <label
                        key={c.id}
                        className="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-[#F7F1E5]"
                      >
                        <input
                          type="checkbox"
                          checked={selectedContactIds.includes(c.id)}
                          onChange={() =>
                            setSelectedContactIds((prev) =>
                              prev.includes(c.id)
                                ? prev.filter((id) => id !== c.id)
                                : [...prev, c.id],
                            )
                          }
                          className="size-3.5 text-[#783FA1] rounded border-[#BDA3D2]"
                        />
                        <span className="truncate">{c.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ETAPA 3: Frequência e Múltiplos Horários */}
          {step === 3 && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Tipo de Frequência de Envio</Label>
                <div className="grid grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => setFrequency('unico')}
                    className={`p-3 rounded-xl border text-xs font-bold transition-all ${
                      frequency === 'unico'
                        ? 'border-[#783FA1] bg-[#783FA1]/15 text-[#45205F]'
                        : 'border-[#BDA3D2]/40 bg-white text-[#302338]'
                    }`}
                  >
                    Envio Único
                  </button>
                  <button
                    type="button"
                    onClick={() => setFrequency('diario')}
                    className={`p-3 rounded-xl border text-xs font-bold transition-all ${
                      frequency === 'diario'
                        ? 'border-[#783FA1] bg-[#783FA1]/15 text-[#45205F]'
                        : 'border-[#BDA3D2]/40 bg-white text-[#302338]'
                    }`}
                  >
                    Repetição Diária
                  </button>
                  <button
                    type="button"
                    onClick={() => setFrequency('semanal')}
                    className={`p-3 rounded-xl border text-xs font-bold transition-all ${
                      frequency === 'semanal'
                        ? 'border-[#783FA1] bg-[#783FA1]/15 text-[#45205F]'
                        : 'border-[#BDA3D2]/40 bg-white text-[#302338]'
                    }`}
                  >
                    Repetição Semanal
                  </button>
                </div>
              </div>

              {/* Dias da semana se frequência semanal */}
              {frequency === 'semanal' && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Selecione os dias da semana:</Label>
                  <div className="flex gap-2">
                    {WEEKDAYS.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => toggleWeekday(w.id)}
                        className={`size-9 rounded-lg font-bold text-xs transition-colors ${
                          selectedWeekdays.includes(w.id)
                            ? 'bg-[#783FA1] text-white shadow'
                            : 'bg-white border border-[#BDA3D2]/50 text-[#302338]'
                        }`}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Múltiplos Horários HH:MM no mesmo agendamento */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold">
                  Horários de Envio (HH:MM) — Fuso America/Sao_Paulo
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="time"
                    value={newTimeInput}
                    onChange={(e) => setNewTimeInput(e.target.value)}
                    className="w-32 bg-white text-xs border-[#BDA3D2]/50"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addTime}
                    className="text-xs border-[#BDA3D2]/50 text-[#45205F]"
                  >
                    <Plus className="size-3.5 mr-1" />
                    Adicionar Horário
                  </Button>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {timesList.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#783FA1]/15 text-[#45205F] text-xs font-mono font-bold border border-[#783FA1]/30"
                    >
                      <Clock className="size-3 text-[#783FA1]" />
                      {t}
                      <button
                        type="button"
                        onClick={() => removeTime(t)}
                        className="hover:text-red-600 ml-1"
                        aria-label={`Remover horário ${t}`}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              {/* Datas de Início e Término */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="space-y-1">
                  <Label htmlFor="sched-start" className="text-xs font-semibold">
                    Data de Início (Obrigatória) *
                  </Label>
                  <Input
                    id="sched-start"
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="bg-white border-[#BDA3D2]/50 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="sched-end" className="text-xs font-semibold">
                    Data de Término (Opcional)
                  </Label>
                  <Input
                    id="sched-end"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="bg-white border-[#BDA3D2]/50 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ETAPA 4: Revisão & Prévia dos Próximos 10 Horários */}
          {step === 4 && (
            <div className="space-y-4 py-2">
              <div className="p-4 bg-[#F7F1E5] rounded-xl border border-[#BDA3D2]/30 space-y-3">
                <div className="flex justify-between items-start border-b border-[#BDA3D2]/20 pb-2">
                  <div>
                    <span className="text-[10px] text-[#302338]/60 font-semibold uppercase">
                      Agendamento
                    </span>
                    <h4 className="text-sm font-bold text-[#45205F]">{schedName || 'Sem nome'}</h4>
                  </div>
                  <span className="bg-[#783FA1] text-white px-2.5 py-0.5 rounded-full text-xs font-bold">
                    {resolvedRecipients.length} destinatários deduplicados
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-[#302338]/60 block text-[11px]">Mensagem:</span>
                    <span className="font-semibold text-[#302338]">{selectedMsgObj?.title}</span>
                  </div>
                  <div>
                    <span className="text-[#302338]/60 block text-[11px]">Frequência:</span>
                    <span className="font-semibold text-[#302338] capitalize">{frequency}</span>
                  </div>
                </div>
              </div>

              {/* Prévia dos Próximos 10 Horários Calculados */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-[#45205F] flex items-center gap-1.5">
                  <Clock className="size-3.5 text-[#783FA1]" />
                  Prévia das Próximas Ocorrências (até 10 disparos gerados para a Fila):
                </Label>
                <div className="bg-white rounded-xl border border-[#BDA3D2]/40 p-3 max-h-40 overflow-y-auto space-y-1 text-xs font-mono text-[#302338]/80">
                  {nextOccurrencesPreview.length === 0 ? (
                    <p className="text-xs text-amber-700 font-sans">
                      Nenhuma ocorrência gerada para o período configurado.
                    </p>
                  ) : (
                    nextOccurrencesPreview.map((occ, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="text-[10px] font-bold text-[#783FA1]">#{idx + 1}</span>
                        <span>{occ}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Footer do Wizard */}
          <DialogFooter className="pt-3 border-t border-[#BDA3D2]/20 flex justify-between items-center sm:justify-between">
            <div>
              {step > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setStep((s) => (s - 1) as any)}
                  className="text-xs"
                >
                  <ChevronLeft className="size-3.5 mr-1" />
                  Voltar
                </Button>
              )}
            </div>

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setWizardOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>

              {step < 4 ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (step === 1 && !schedName.trim()) {
                      setFormError('Informe o nome do agendamento.')
                      return
                    }
                    if (step === 2 && resolvedRecipients.length === 0) {
                      setFormError('Selecione pelo menos um destinatário.')
                      return
                    }
                    if (step === 3 && timesList.length === 0) {
                      setFormError('Adicione pelo menos um horário de envio.')
                      return
                    }
                    setFormError(null)
                    setStep((s) => (s + 1) as any)
                  }}
                  className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold"
                >
                  Avançar
                  <ChevronRight className="size-3.5 ml-1" />
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  disabled={saving}
                  onClick={handleSaveSchedule}
                  className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold"
                >
                  {saving ? (
                    <>
                      <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                      Salvando Alterações...
                    </>
                  ) : editingSched ? (
                    'Salvar Alterações'
                  ) : (
                    'Confirmar e Ativar Agendamento'
                  )}
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
