import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useUnit, Unit } from '@/contexts/UnitContext'
import { logAudit } from '@/lib/audit'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Building2,
  Plus,
  Edit2,
  Power,
  PowerOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Users2,
  Network,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'

interface UnitWithCounts extends Unit {
  sectorsCount?: number
  contactsCount?: number
}

export default function Unidades() {
  const { profile } = useAuth()
  const { units, refreshUnits } = useUnit()

  const [unitsWithCounts, setUnitsWithCounts] = useState<UnitWithCounts[]>([])
  const [loading, setLoading] = useState(true)

  // Dialog State
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingUnit, setEditingUnit] = useState<Unit | null>(null)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [active, setActive] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canEdit = profile === 'admin_geral'

  const loadCounts = async () => {
    setLoading(true)
    try {
      const allSectors = await pb.collection('sectors').getFullList()
      const allContacts = await pb.collection('contacts').getFullList()

      const list: UnitWithCounts[] = units.map((u) => {
        const sCount = allSectors.filter((s) => s.unit === u.id).length
        const cCount = allContacts.filter((c) => c.unit === u.id).length
        return {
          ...u,
          sectorsCount: sCount,
          contactsCount: cCount,
        }
      })
      setUnitsWithCounts(list)
    } catch (e) {
      console.error('Erro ao carregar contagens:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCounts()
  }, [units])

  const openNewDialog = () => {
    setEditingUnit(null)
    setCode(`UN-0${units.length + 1}`)
    setName('')
    setDescription('')
    setActive(true)
    setError(null)
    setDialogOpen(true)
  }

  const openEditDialog = (u: Unit) => {
    setEditingUnit(u)
    setCode(u.code)
    setName(u.name)
    setDescription(u.description || '')
    setActive(u.active ?? true)
    setError(null)
    setDialogOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !code.trim()) {
      setError('Código e Nome são obrigatórios.')
      return
    }

    setSaving(true)
    setError(null)

    try {
      const payload = {
        code: code.trim(),
        name: name.trim(),
        description: description.trim(),
        active: active,
      }

      if (editingUnit) {
        await pb.collection('units').update(editingUnit.id, payload)
        await logAudit('update', 'units', editingUnit.id, payload)
      } else {
        const created = await pb.collection('units').create(payload)
        await logAudit('create', 'units', created.id, payload)
      }

      await refreshUnits()
      setDialogOpen(false)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Falha ao salvar unidade.')
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (u: Unit) => {
    if (!canEdit) return
    const nextStatus = !u.active
    try {
      await pb.collection('units').update(u.id, { active: nextStatus })
      await logAudit(nextStatus ? 'activate' : 'deactivate', 'units', u.id, { active: nextStatus })
      await refreshUnits()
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
            <Building2 className="size-5 text-[#783FA1]" />
            Unidades Operacionais
          </h2>
          <p className="text-xs text-[#302338]/70 mt-0.5">
            Gerenciamento das unidades da empresa MHMIXX AÇAÍ E FRUTAS CONGELADAS.
          </p>
        </div>

        {canEdit && (
          <Button
            onClick={openNewDialog}
            className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] font-semibold text-xs flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Plus className="size-4" />
            Nova Unidade
          </Button>
        )}
      </div>

      {/* Grid de Unidades */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {unitsWithCounts.map((unit) => (
          <div
            key={unit.id}
            className={`p-5 rounded-2xl bg-[#FFFDF8] border transition-all duration-200 flex flex-col justify-between ${
              unit.active
                ? 'border-[#BDA3D2]/40 shadow-sm'
                : 'border-gray-200 bg-gray-50/70 opacity-80'
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-mono font-bold bg-[#BDA3D2]/30 text-[#45205F] px-2 py-0.5 rounded-full">
                    {unit.code}
                  </span>
                  <h3 className="text-base font-bold text-[#302338] mt-1.5">{unit.name}</h3>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                    unit.active ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'
                  }`}
                >
                  {unit.active ? (
                    <>
                      <CheckCircle2 className="size-3" />
                      Ativa
                    </>
                  ) : (
                    <>
                      <PowerOff className="size-3" />
                      Inativa
                    </>
                  )}
                </span>
              </div>

              <p className="text-xs text-[#302338]/70 line-clamp-2">
                {unit.description || 'Nenhuma descrição fornecida.'}
              </p>

              {/* Indicadores Vinculados */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#BDA3D2]/20">
                <div className="flex items-center gap-2 p-2 rounded-lg bg-[#F7F1E5]/70">
                  <Network className="size-4 text-[#783FA1]" />
                  <div>
                    <div className="text-[10px] text-[#302338]/60 font-medium">Setores</div>
                    <div className="text-xs font-bold text-[#45205F]">{unit.sectorsCount ?? 0}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 p-2 rounded-lg bg-[#F7F1E5]/70">
                  <Users2 className="size-4 text-[#783FA1]" />
                  <div>
                    <div className="text-[10px] text-[#302338]/60 font-medium">Contatos</div>
                    <div className="text-xs font-bold text-[#45205F]">
                      {unit.contactsCount ?? 0}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Ações */}
            {canEdit && (
              <div className="flex items-center justify-end gap-2 pt-4 mt-3 border-t border-[#BDA3D2]/20">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openEditDialog(unit)}
                  className="h-8 text-xs border-[#BDA3D2]/50 text-[#45205F] hover:bg-[#BDA3D2]/20"
                >
                  <Edit2 className="size-3.5 mr-1" />
                  Editar
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => toggleStatus(unit)}
                  className={`h-8 text-xs ${
                    unit.active
                      ? 'text-amber-700 hover:text-amber-800'
                      : 'text-emerald-700 hover:text-emerald-800'
                  }`}
                >
                  {unit.active ? (
                    <>
                      <PowerOff className="size-3.5 mr-1" />
                      Desativar
                    </>
                  ) : (
                    <>
                      <Power className="size-3.5 mr-1" />
                      Reativar
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Dialog Criar/Editar */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-[#FFFDF8] border-[#BDA3D2]/40 sm:max-w-md text-[#302338]">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#302338]">
              {editingUnit ? 'Editar Unidade' : 'Cadastrar Nova Unidade'}
            </DialogTitle>
          </DialogHeader>

          {error && (
            <div
              role="alert"
              className="p-3 text-xs bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-2"
            >
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="unit-code" className="text-xs font-semibold">
                Código da Unidade *
              </Label>
              <Input
                id="unit-code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Ex.: UN-01"
                className="bg-white border-[#BDA3D2]/50 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="unit-name" className="text-xs font-semibold">
                Nome da Unidade *
              </Label>
              <Input
                id="unit-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Unidade 01 — Fábrica"
                className="bg-white border-[#BDA3D2]/50 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="unit-desc" className="text-xs font-semibold">
                Descrição operacional
              </Label>
              <Input
                id="unit-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex.: Matriz de processamento e logística"
                className="bg-white border-[#BDA3D2]/50 text-xs"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                id="unit-active"
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="size-4 text-[#783FA1] rounded border-[#BDA3D2] focus:ring-[#783FA1]"
              />
              <Label htmlFor="unit-active" className="text-xs cursor-pointer font-medium">
                Unidade ativa para novas comunicações e agendamentos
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
                  'Salvar Unidade'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
