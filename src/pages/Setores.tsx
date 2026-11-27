import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useUnit } from '@/contexts/UnitContext'
import { logAudit } from '@/lib/audit'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Network,
  Plus,
  Edit2,
  Power,
  PowerOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Building,
  Filter,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'

interface Sector {
  id: string
  name: string
  unit: string
  active?: boolean
  expand?: {
    unit?: {
      code: string
      name: string
    }
  }
}

export default function Setores() {
  const { profile, user } = useAuth()
  const { units } = useUnit()

  const [sectors, setSectors] = useState<Sector[]>([])
  const [loading, setLoading] = useState(true)
  const [filterUnitId, setFilterUnitId] = useState<string>('all')

  // Dialog State
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingSector, setEditingSector] = useState<Sector | null>(null)
  const [name, setName] = useState('')
  const [unitId, setUnitId] = useState('')
  const [active, setActive] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canManage = profile === 'admin_geral' || profile === 'gestor_unidade'

  const fetchSectors = async () => {
    setLoading(true)
    try {
      const records = await pb.collection('sectors').getFullList<Sector>({
        sort: 'name',
        expand: 'unit',
      })
      setSectors(records)
    } catch (e) {
      console.error('Erro ao buscar setores:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchSectors()
  }, [])

  const filteredSectors = sectors.filter((s) => {
    if (filterUnitId === 'all') return true
    return s.unit === filterUnitId
  })

  const openNewDialog = () => {
    setEditingSector(null)
    setName('')
    setUnitId(profile === 'gestor_unidade' && user?.unit_id ? user.unit_id : units[0]?.id || '')
    setActive(true)
    setError(null)
    setDialogOpen(true)
  }

  const openEditDialog = (s: Sector) => {
    setEditingSector(s)
    setName(s.name)
    setUnitId(s.unit)
    setActive(s.active ?? true)
    setError(null)
    setDialogOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !unitId) {
      setError('Nome e Unidade são obrigatórios.')
      return
    }

    setSaving(true)
    setError(null)

    try {
      const payload = {
        name: name.trim(),
        unit: unitId,
        active,
      }

      if (editingSector) {
        await pb.collection('sectors').update(editingSector.id, payload)
        await logAudit('update', 'sectors', editingSector.id, payload)
      } else {
        const created = await pb.collection('sectors').create(payload)
        await logAudit('create', 'sectors', created.id, payload)
      }

      await fetchSectors()
      setDialogOpen(false)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Falha ao salvar setor.')
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (s: Sector) => {
    const nextStatus = !s.active
    try {
      await pb.collection('sectors').update(s.id, { active: nextStatus })
      await logAudit(nextStatus ? 'activate' : 'deactivate', 'sectors', s.id, {
        active: nextStatus,
      })
      await fetchSectors()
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
            <Network className="size-5 text-[#783FA1]" />
            Setores e Departamentos
          </h2>
          <p className="text-xs text-[#302338]/70 mt-0.5">
            Cadastre novos setores vinculados às unidades da empresa (ex.: Administração, Estoque,
            Produção).
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Filtro por unidade */}
          <div className="flex items-center gap-1.5 bg-[#F7F1E5] px-3 py-1.5 rounded-lg border border-[#BDA3D2]/40 text-xs">
            <Filter className="size-3.5 text-[#783FA1]" />
            <select
              value={filterUnitId}
              onChange={(e) => setFilterUnitId(e.target.value)}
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

          {canManage && (
            <Button
              onClick={openNewDialog}
              className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] font-semibold text-xs flex items-center gap-1.5"
            >
              <Plus className="size-4" />
              Novo Setor
            </Button>
          )}
        </div>
      </div>

      {/* Lista de Setores */}
      <div className="bg-[#FFFDF8] rounded-2xl border border-[#BDA3D2]/30 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#302338]/70 flex items-center justify-center gap-2">
            <Loader2 className="size-4 animate-spin text-[#783FA1]" />
            Carregando setores...
          </div>
        ) : filteredSectors.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-semibold text-[#302338]">Nenhum setor encontrado.</p>
            <p className="text-xs text-[#302338]/60">Cadastre um novo setor para começar.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#BDA3D2]/20 bg-[#F7F1E5]/50 text-[#302338]/80 font-semibold">
                  <th scope="col" className="p-3.5 pl-5">
                    Nome do Setor
                  </th>
                  <th scope="col" className="p-3.5">
                    Unidade Vinculada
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
                {filteredSectors.map((sector) => (
                  <tr key={sector.id} className="hover:bg-[#F7F1E5]/40 transition-colors">
                    <td className="p-3.5 pl-5 font-bold text-[#45205F] flex items-center gap-2">
                      <Network className="size-3.5 text-[#783FA1]" />
                      {sector.name}
                    </td>
                    <td className="p-3.5 text-[#302338]">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#BDA3D2]/25 text-[#45205F] text-[11px] font-medium">
                        <Building className="size-3" />
                        {sector.expand?.unit?.name || 'Unidade não identificada'}
                      </span>
                    </td>
                    <td className="p-3.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          sector.active
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-gray-200 text-gray-700'
                        }`}
                      >
                        {sector.active ? (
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
                      {canManage && (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditDialog(sector)}
                            className="h-7 text-xs text-[#783FA1] hover:text-[#45205F]"
                          >
                            <Edit2 className="size-3 mr-1" />
                            Editar
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleStatus(sector)}
                            className={`h-7 text-xs ${
                              sector.active
                                ? 'text-amber-700 hover:text-amber-800'
                                : 'text-emerald-700 hover:text-emerald-800'
                            }`}
                          >
                            {sector.active ? (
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
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Dialog Setor */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-[#FFFDF8] border-[#BDA3D2]/40 sm:max-w-md text-[#302338]">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#302338]">
              {editingSector ? 'Editar Setor' : 'Cadastrar Novo Setor'}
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
              <Label htmlFor="sector-name" className="text-xs font-semibold">
                Nome do Setor *
              </Label>
              <Input
                id="sector-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Administração, Estoque, Expedição..."
                className="bg-white border-[#BDA3D2]/50 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sector-unit" className="text-xs font-semibold">
                Unidade Vinculada *
              </Label>
              <select
                id="sector-unit"
                required
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
                disabled={profile === 'gestor_unidade'}
                className="w-full h-9 rounded-md border border-[#BDA3D2]/50 bg-white px-3 py-1 text-xs text-[#302338] shadow-sm focus:outline-none focus:ring-1 focus:ring-[#783FA1]"
              >
                <option value="">Selecione uma unidade</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.code} — {u.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                id="sector-active"
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="size-4 text-[#783FA1] rounded border-[#BDA3D2] focus:ring-[#783FA1]"
              />
              <Label htmlFor="sector-active" className="text-xs cursor-pointer font-medium">
                Setor ativo para vinculação de contatos e agendamentos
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
                  'Salvar Setor'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
