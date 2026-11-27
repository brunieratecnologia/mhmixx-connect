import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useUnit } from '@/contexts/UnitContext'
import { logAudit } from '@/lib/audit'
import { normalizePhoneToE164, formatPhoneDisplay } from '@/lib/phone'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Users2,
  Plus,
  Search,
  Filter,
  Phone,
  Building,
  Network,
  CheckCircle2,
  PowerOff,
  Power,
  Edit2,
  AlertCircle,
  Loader2,
  CheckSquare,
  Square,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'

interface Contact {
  id: string
  name: string
  phone: string
  unit: string
  sector: string
  role_title?: string
  notes?: string
  active?: boolean
  expand?: {
    unit?: { code: string; name: string }
    sector?: { name: string }
  }
}

interface SectorOption {
  id: string
  name: string
  unit: string
}

export default function Contatos() {
  const { profile, user } = useAuth()
  const { units } = useUnit()

  const [contacts, setContacts] = useState<Contact[]>([])
  const [sectors, setSectors] = useState<SectorOption[]>([])
  const [loading, setLoading] = useState(true)

  // Filtros e Busca
  const [search, setSearch] = useState('')
  const [filterUnit, setFilterUnit] = useState('all')
  const [filterSector, setFilterSector] = useState('all')
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive'>('all')

  // Seleção múltipla
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  // Modal Novo/Editar
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingContact, setEditingContact] = useState<Contact | null>(null)
  const [name, setName] = useState('')
  const [rawPhone, setRawPhone] = useState('')
  const [unitId, setUnitId] = useState('')
  const [sectorId, setSectorId] = useState('')
  const [roleTitle, setRoleTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [active, setActive] = useState(true)
  const [saving, setSaving] = useState(false)
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [generalError, setGeneralError] = useState<string | null>(null)

  const canEdit = profile !== 'visualizador'

  const fetchData = async () => {
    setLoading(true)
    try {
      const [contactsRes, sectorsRes] = await Promise.all([
        pb.collection('contacts').getFullList<Contact>({
          sort: 'name',
          expand: 'unit,sector',
        }),
        pb.collection('sectors').getFullList<SectorOption>({
          sort: 'name',
        }),
      ])
      setContacts(contactsRes)
      setSectors(sectorsRes)
    } catch (e) {
      console.error('Erro ao carregar contatos:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [])

  // Filtragem de setores de acordo com a unidade selecionada no form
  const availableSectorsForForm = sectors.filter((s) => !unitId || s.unit === unitId)

  // Filtragem na tabela
  const filteredContacts = contacts.filter((c) => {
    if (filterUnit !== 'all' && c.unit !== filterUnit) return false
    if (filterSector !== 'all' && c.sector !== filterSector) return false
    if (filterStatus === 'active' && !c.active) return false
    if (filterStatus === 'inactive' && c.active) return false

    if (search.trim()) {
      const q = search.toLowerCase()
      const matchName = c.name?.toLowerCase().includes(q)
      const matchPhone = c.phone?.includes(q)
      const matchRole = c.role_title?.toLowerCase().includes(q)
      if (!matchName && !matchPhone && !matchRole) return false
    }

    return true
  })

  // Seleção múltipla
  const handleSelectAll = () => {
    if (selectedIds.length === filteredContacts.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(filteredContacts.map((c) => c.id))
    }
  }

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  // Ações em lote
  const handleBatchStatus = async (activate: boolean) => {
    if (!canEdit || selectedIds.length === 0) return
    if (
      !confirm(
        `Deseja ${activate ? 'reativar' : 'desativar'} os ${selectedIds.length} contatos selecionados?`,
      )
    )
      return

    try {
      for (const id of selectedIds) {
        await pb.collection('contacts').update(id, { active: activate })
      }
      await logAudit(activate ? 'batch_activate' : 'batch_deactivate', 'contacts', '', {
        count: selectedIds.length,
      })
      await fetchData()
      setSelectedIds([])
    } catch (e) {
      alert('Erro ao atualizar contatos em lote: ' + (e instanceof Error ? e.message : String(e)))
    }
  }

  const openNew = () => {
    setEditingContact(null)
    setName('')
    setRawPhone('')
    const defaultUnit =
      profile === 'gestor_unidade' && user?.unit_id ? user.unit_id : units[0]?.id || ''
    setUnitId(defaultUnit)
    setSectorId('')
    setRoleTitle('')
    setNotes('')
    setActive(true)
    setPhoneError(null)
    setGeneralError(null)
    setDialogOpen(true)
  }

  const openEdit = (c: Contact) => {
    setEditingContact(c)
    setName(c.name)
    setRawPhone(formatPhoneDisplay(c.phone))
    setUnitId(c.unit)
    setSectorId(c.sector)
    setRoleTitle(c.role_title || '')
    setNotes(c.notes || '')
    setActive(c.active ?? true)
    setPhoneError(null)
    setGeneralError(null)
    setDialogOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setPhoneError(null)
    setGeneralError(null)

    if (!name.trim()) {
      setGeneralError('Informe o nome completo do contato.')
      return
    }

    const normalizedPhone = normalizePhoneToE164(rawPhone)
    if (!normalizedPhone || normalizedPhone.length < 12) {
      setPhoneError('Informe um número de WhatsApp válido com DDD (mínimo 10 dígitos).')
      return
    }

    if (!unitId) {
      setGeneralError('Selecione uma unidade.')
      return
    }
    if (!sectorId) {
      setGeneralError('Selecione um setor da unidade.')
      return
    }

    setSaving(true)
    try {
      // 1. Checagem prévia de duplicidade de telefone no cliente
      const duplicateFilter = editingContact
        ? `phone = "${normalizedPhone}" && id != "${editingContact.id}"`
        : `phone = "${normalizedPhone}"`

      const existing = await pb.collection('contacts').getList(1, 1, {
        filter: duplicateFilter,
      })

      if (existing.totalItems > 0) {
        setPhoneError('Já existe um contato com este número.')
        setSaving(false)
        return
      }

      const payload = {
        name: name.trim(),
        phone: normalizedPhone,
        unit: unitId,
        sector: sectorId,
        role_title: roleTitle.trim(),
        notes: notes.trim(),
        active,
      }

      if (editingContact) {
        await pb.collection('contacts').update(editingContact.id, payload)
        await logAudit('update', 'contacts', editingContact.id, payload)
      } else {
        const created = await pb.collection('contacts').create(payload)
        await logAudit('create', 'contacts', created.id, payload)
      }

      await fetchData()
      setDialogOpen(false)
    } catch (err: any) {
      // Erro amigável se bater na constraint única do banco
      const errStr = JSON.stringify(err)
      if (
        errStr.includes('idx_contacts_phone') ||
        errStr.includes('UNIQUE constraint') ||
        err?.data?.data?.phone
      ) {
        setPhoneError('Já existe um contato com este número.')
      } else {
        setGeneralError(err.message || 'Falha ao salvar contato.')
      }
    } finally {
      setSaving(false)
    }
  }

  const toggleStatusSingle = async (c: Contact) => {
    if (!canEdit) return
    const nextStatus = !c.active
    try {
      await pb.collection('contacts').update(c.id, { active: nextStatus })
      await logAudit(nextStatus ? 'activate' : 'deactivate', 'contacts', c.id, {
        active: nextStatus,
      })
      await fetchData()
    } catch (err: unknown) {
      alert('Erro ao alterar status: ' + (err instanceof Error ? err.message : String(err)))
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-[#302338] flex items-center gap-2">
            <Users2 className="size-5 text-[#783FA1]" />
            Cadastro de Contatos (WhatsApp)
          </h2>
          <p className="text-xs text-[#302338]/70 mt-0.5">
            Destinatários internos normalizados no formato E.164 (+55 DDD Número) para agendamentos.
          </p>
        </div>

        {canEdit && (
          <Button
            onClick={openNew}
            className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] font-semibold text-xs flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Plus className="size-4" />
            Novo Contato
          </Button>
        )}
      </div>

      {/* Barra de Filtros e Busca */}
      <div className="bg-[#FFFDF8] p-4 rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-2.5 size-4 text-[#783FA1]/60" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, cargo ou WhatsApp..."
              className="pl-9 bg-[#F7F1E5]/40 border-[#BDA3D2]/40 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filtro Unidade */}
            <div className="flex items-center gap-1.5 bg-[#F7F1E5] px-2.5 py-1.5 rounded-lg border border-[#BDA3D2]/40 text-xs">
              <Building className="size-3.5 text-[#783FA1]" />
              <select
                value={filterUnit}
                onChange={(e) => {
                  setFilterUnit(e.target.value)
                  setFilterSector('all')
                }}
                className="bg-transparent font-medium text-[#302338] focus:outline-none cursor-pointer"
                aria-label="Filtrar por unidade"
              >
                <option value="all">Todas as Unidades</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.code} — {u.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Filtro Setor */}
            <div className="flex items-center gap-1.5 bg-[#F7F1E5] px-2.5 py-1.5 rounded-lg border border-[#BDA3D2]/40 text-xs">
              <Network className="size-3.5 text-[#783FA1]" />
              <select
                value={filterSector}
                onChange={(e) => setFilterSector(e.target.value)}
                className="bg-transparent font-medium text-[#302338] focus:outline-none cursor-pointer"
                aria-label="Filtrar por setor"
              >
                <option value="all">Todos os Setores</option>
                {sectors
                  .filter((s) => filterUnit === 'all' || s.unit === filterUnit)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </div>

            {/* Filtro Status */}
            <div className="flex items-center gap-1.5 bg-[#F7F1E5] px-2.5 py-1.5 rounded-lg border border-[#BDA3D2]/40 text-xs">
              <Filter className="size-3.5 text-[#783FA1]" />
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as any)}
                className="bg-transparent font-medium text-[#302338] focus:outline-none cursor-pointer"
                aria-label="Filtrar por status"
              >
                <option value="all">Status: Todos</option>
                <option value="active">Somente Ativos</option>
                <option value="inactive">Somente Inativos</option>
              </select>
            </div>
          </div>
        </div>

        {/* Barra de Ações em Lote */}
        {selectedIds.length > 0 && canEdit && (
          <div className="flex items-center justify-between p-2.5 bg-[#783FA1]/10 border border-[#783FA1]/30 rounded-xl text-xs">
            <span className="font-semibold text-[#45205F]">
              {selectedIds.length} contato(s) selecionado(s)
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleBatchStatus(false)}
                className="h-7 text-xs border-amber-300 text-amber-800 hover:bg-amber-100"
              >
                <PowerOff className="size-3 mr-1" />
                Desativar selecionados
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleBatchStatus(true)}
                className="h-7 text-xs border-emerald-300 text-emerald-800 hover:bg-emerald-100"
              >
                <Power className="size-3 mr-1" />
                Reativar selecionados
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Tabela de Contatos */}
      <div className="bg-[#FFFDF8] rounded-2xl border border-[#BDA3D2]/30 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#302338]/70 flex items-center justify-center gap-2">
            <Loader2 className="size-4 animate-spin text-[#783FA1]" />
            Carregando contatos...
          </div>
        ) : filteredContacts.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-semibold text-[#302338]">Nenhum contato encontrado.</p>
            <p className="text-xs text-[#302338]/60">
              Ajuste os filtros ou cadastre um novo colaborador para receber avisos.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#BDA3D2]/20 bg-[#F7F1E5]/50 text-[#302338]/80 font-semibold">
                  {canEdit && (
                    <th scope="col" className="p-3 pl-4 w-10">
                      <button
                        type="button"
                        onClick={handleSelectAll}
                        aria-label="Selecionar todos os contatos"
                        className="text-[#783FA1]"
                      >
                        {selectedIds.length === filteredContacts.length &&
                        filteredContacts.length > 0 ? (
                          <CheckSquare className="size-4" />
                        ) : (
                          <Square className="size-4" />
                        )}
                      </button>
                    </th>
                  )}
                  <th scope="col" className="p-3">
                    Nome Completo
                  </th>
                  <th scope="col" className="p-3">
                    WhatsApp (E.164)
                  </th>
                  <th scope="col" className="p-3">
                    Unidade / Setor
                  </th>
                  <th scope="col" className="p-3">
                    Cargo / Função
                  </th>
                  <th scope="col" className="p-3">
                    Status
                  </th>
                  <th scope="col" className="p-3 pr-4 text-right">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#BDA3D2]/15">
                {filteredContacts.map((contact) => {
                  const isSelected = selectedIds.includes(contact.id)
                  return (
                    <tr
                      key={contact.id}
                      className={`transition-colors ${
                        isSelected ? 'bg-[#783FA1]/5' : 'hover:bg-[#F7F1E5]/40'
                      }`}
                    >
                      {canEdit && (
                        <td className="p-3 pl-4">
                          <button
                            type="button"
                            onClick={() => toggleSelectOne(contact.id)}
                            aria-label={`Selecionar ${contact.name}`}
                            className="text-[#783FA1]"
                          >
                            {isSelected ? (
                              <CheckSquare className="size-4" />
                            ) : (
                              <Square className="size-4" />
                            )}
                          </button>
                        </td>
                      )}
                      <td className="p-3 font-bold text-[#45205F]">
                        {contact.name}
                        {contact.notes && (
                          <div className="text-[10px] font-normal text-[#302338]/60 truncate max-w-xs">
                            {contact.notes}
                          </div>
                        )}
                      </td>
                      <td className="p-3 font-mono font-medium text-[#302338]">
                        <span className="flex items-center gap-1.5">
                          <Phone className="size-3 text-[#16A34A]" />
                          {formatPhoneDisplay(contact.phone)}
                        </span>
                      </td>
                      <td className="p-3 text-[#302338]">
                        <div className="font-semibold text-[11px] text-[#45205F]">
                          {contact.expand?.unit?.name || 'Unidade não definida'}
                        </div>
                        <div className="text-[10px] text-[#783FA1]">
                          {contact.expand?.sector?.name || 'Sem setor'}
                        </div>
                      </td>
                      <td className="p-3 text-[#302338]/80">{contact.role_title || '—'}</td>
                      <td className="p-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            contact.active
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-gray-200 text-gray-700'
                          }`}
                        >
                          {contact.active ? (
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
                      <td className="p-3 pr-4 text-right space-x-1">
                        {canEdit && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEdit(contact)}
                              className="h-7 text-xs text-[#783FA1] hover:text-[#45205F]"
                            >
                              <Edit2 className="size-3 mr-1" />
                              Editar
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => toggleStatusSingle(contact)}
                              className={`h-7 text-xs ${
                                contact.active
                                  ? 'text-amber-700 hover:text-amber-800'
                                  : 'text-emerald-700 hover:text-emerald-800'
                              }`}
                            >
                              {contact.active ? 'Desativar' : 'Reativar'}
                            </Button>
                          </>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Criar/Editar */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-[#FFFDF8] border-[#BDA3D2]/40 sm:max-w-md text-[#302338]">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#302338]">
              {editingContact ? 'Editar Contato' : 'Cadastrar Novo Contato'}
            </DialogTitle>
          </DialogHeader>

          {generalError && (
            <div
              role="alert"
              className="p-3 text-xs bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-2"
            >
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{generalError}</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-3.5">
            <div className="space-y-1">
              <Label htmlFor="contact-name" className="text-xs font-semibold">
                Nome Completo *
              </Label>
              <Input
                id="contact-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Carlos Alberto Silva"
                className="bg-white border-[#BDA3D2]/50 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="contact-phone" className="text-xs font-semibold">
                WhatsApp com DDD (E.164) *
              </Label>
              <Input
                id="contact-phone"
                required
                type="tel"
                value={rawPhone}
                onChange={(e) => {
                  setRawPhone(e.target.value)
                  setPhoneError(null)
                }}
                placeholder="(11) 98765-4321 ou +55 11 98765-4321"
                className={`bg-white text-xs ${
                  phoneError ? 'border-red-500 focus-visible:ring-red-500' : 'border-[#BDA3D2]/50'
                }`}
              />
              {phoneError && (
                <p className="text-[11px] font-semibold text-red-600 flex items-center gap-1 mt-1">
                  <AlertCircle className="size-3" />
                  {phoneError}
                </p>
              )}
              <p className="text-[10px] text-[#302338]/60">
                O número será normalizado com código do país +55.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="contact-unit" className="text-xs font-semibold">
                  Unidade *
                </Label>
                <select
                  id="contact-unit"
                  required
                  value={unitId}
                  onChange={(e) => {
                    setUnitId(e.target.value)
                    setSectorId('')
                  }}
                  className="w-full h-9 rounded-md border border-[#BDA3D2]/50 bg-white px-2 text-xs text-[#302338]"
                >
                  <option value="">Selecione a Unidade</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="contact-sector" className="text-xs font-semibold">
                  Setor *
                </Label>
                <select
                  id="contact-sector"
                  required
                  value={sectorId}
                  onChange={(e) => setSectorId(e.target.value)}
                  disabled={!unitId}
                  className="w-full h-9 rounded-md border border-[#BDA3D2]/50 bg-white px-2 text-xs text-[#302338]"
                >
                  <option value="">Selecione o Setor</option>
                  {availableSectorsForForm.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="contact-role" className="text-xs font-semibold">
                Cargo / Função
              </Label>
              <Input
                id="contact-role"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="Ex.: Operador de Câmaras, Gerente Comercial..."
                className="bg-white border-[#BDA3D2]/50 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="contact-notes" className="text-xs font-semibold">
                Observações internas
              </Label>
              <Input
                id="contact-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: Turno da manhã, responsável pela abertura..."
                className="bg-white border-[#BDA3D2]/50 text-xs"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                id="contact-active"
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="size-4 text-[#783FA1] rounded border-[#BDA3D2]"
              />
              <Label htmlFor="contact-active" className="text-xs cursor-pointer font-medium">
                Contato ativo para receber comunicações
              </Label>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={saving}
                className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold"
              >
                {saving ? (
                  <>
                    <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  'Salvar Contato'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
