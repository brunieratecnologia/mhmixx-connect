import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth, ConnectUser, UserProfile } from '@/contexts/AuthContext'
import { useUnit } from '@/contexts/UnitContext'
import { logAudit } from '@/lib/audit'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  UserCog,
  Plus,
  Shield,
  Building,
  CheckCircle2,
  PowerOff,
  Power,
  Edit2,
  AlertCircle,
  Loader2,
  KeyRound,
  Mail,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'

export default function Usuarios() {
  const { profile: currentProfile } = useAuth()
  const { units } = useUnit()

  const [users, setUsers] = useState<ConnectUser[]>([])
  const [loading, setLoading] = useState(true)

  // Dialog State
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<ConnectUser | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [userProfile, setUserProfile] = useState<UserProfile>('operador')
  const [unitId, setUnitId] = useState('')
  const [phone, setPhone] = useState('')
  const [active, setActive] = useState(true)

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchUsers = async () => {
    setLoading(true)
    try {
      const records = await pb.collection('users').getFullList<ConnectUser>({
        sort: 'name',
      })
      setUsers(records)
    } catch (e) {
      console.error('Erro ao carregar usuários:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchUsers()
  }, [])

  const openNew = () => {
    setEditingUser(null)
    setName('')
    setEmail('')
    setPassword('')
    setUserProfile('operador')
    setUnitId(units[0]?.id || '')
    setPhone('')
    setActive(true)
    setError(null)
    setDialogOpen(true)
  }

  const openEdit = (u: ConnectUser) => {
    setEditingUser(u)
    setName(u.name)
    setEmail(u.email)
    setPassword('')
    setUserProfile(u.profile || 'operador')
    setUnitId(u.unit_id || '')
    setPhone(u.phone || '')
    setActive(u.active ?? true)
    setError(null)
    setDialogOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !email.trim()) {
      setError('Nome e e-mail são obrigatórios.')
      return
    }

    if (!editingUser && !password) {
      setError('A senha é obrigatória para novos usuários.')
      return
    }

    setSaving(true)
    setError(null)

    try {
      const payload: any = {
        name: name.trim(),
        email: email.trim(),
        profile: userProfile,
        unit_id: unitId || '',
        phone: phone.trim(),
        active,
      }

      if (password) {
        payload.password = password
        payload.passwordConfirm = password
      }

      if (editingUser) {
        await pb.collection('users').update(editingUser.id, payload)
        await logAudit('update_user', 'users', editingUser.id, { email, profile: userProfile })
      } else {
        payload.emailVisibility = true
        const created = await pb.collection('users').create(payload)
        await logAudit('create_user', 'users', created.id, { email, profile: userProfile })
      }

      await fetchUsers()
      setDialogOpen(false)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Falha ao salvar usuário.')
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (u: ConnectUser) => {
    const nextStatus = !u.active
    try {
      await pb.collection('users').update(u.id, { active: nextStatus })
      await logAudit(nextStatus ? 'activate_user' : 'deactivate_user', 'users', u.id, {
        active: nextStatus,
      })
      await fetchUsers()
    } catch (err: unknown) {
      alert('Erro ao alterar status: ' + (err instanceof Error ? err.message : String(err)))
    }
  }

  const profileLabels: Record<string, string> = {
    admin_geral: 'Administrador Geral',
    gestor_unidade: 'Gestor de Unidade',
    operador: 'Operador',
    visualizador: 'Visualizador',
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-[#302338] flex items-center gap-2">
            <UserCog className="size-5 text-[#783FA1]" />
            Gerenciamento de Usuários e Perfis
          </h2>
          <p className="text-xs text-[#302338]/70 mt-0.5">
            Controle de acesso por níveis: Administrador Geral, Gestor de Unidade, Operador e
            Visualizador.
          </p>
        </div>

        {currentProfile === 'admin_geral' && (
          <Button
            onClick={openNew}
            className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] font-semibold text-xs flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Plus className="size-4" />
            Novo Usuário
          </Button>
        )}
      </div>

      {/* Tabela de Usuários */}
      <div className="bg-[#FFFDF8] rounded-2xl border border-[#BDA3D2]/30 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#302338]/70 flex items-center justify-center gap-2">
            <Loader2 className="size-4 animate-spin text-[#783FA1]" />
            Carregando usuários...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#BDA3D2]/20 bg-[#F7F1E5]/50 text-[#302338]/80 font-semibold">
                  <th scope="col" className="p-3.5 pl-5">
                    Nome / Colaborador
                  </th>
                  <th scope="col" className="p-3.5">
                    E-mail de Acesso
                  </th>
                  <th scope="col" className="p-3.5">
                    Perfil de Acesso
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
                {users.map((u) => {
                  const unitName =
                    units.find((un) => un.id === u.unit_id)?.name || 'Todas as Unidades'
                  return (
                    <tr key={u.id} className="hover:bg-[#F7F1E5]/40 transition-colors">
                      <td className="p-3.5 pl-5 font-bold text-[#45205F]">
                        {u.name || 'Sem nome'}
                      </td>
                      <td className="p-3.5 text-[#302338] font-mono text-[11px]">{u.email}</td>
                      <td className="p-3.5">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#BDA3D2]/25 text-[#45205F]">
                          {profileLabels[u.profile] || u.profile}
                        </span>
                      </td>
                      <td className="p-3.5 text-[#302338]/80">{unitName}</td>
                      <td className="p-3.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            u.active !== false
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-gray-200 text-gray-700'
                          }`}
                        >
                          {u.active !== false ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="p-3.5 pr-5 text-right space-x-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(u)}
                          className="h-7 text-xs text-[#783FA1] hover:text-[#45205F]"
                        >
                          <Edit2 className="size-3 mr-1" />
                          Editar
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => toggleStatus(u)}
                          className={`h-7 text-xs ${
                            u.active !== false
                              ? 'text-amber-700 hover:text-amber-800'
                              : 'text-emerald-700'
                          }`}
                        >
                          {u.active !== false ? 'Desativar' : 'Reativar'}
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Criar/Editar Usuário */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-[#FFFDF8] border-[#BDA3D2]/40 sm:max-w-md text-[#302338]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#45205F]">
              {editingUser ? 'Editar Usuário' : 'Novo Usuário do Sistema'}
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

          <form onSubmit={handleSave} className="space-y-3.5">
            <div className="space-y-1">
              <Label htmlFor="usr-name" className="text-xs font-semibold">
                Nome Completo *
              </Label>
              <Input
                id="usr-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="bg-white border-[#BDA3D2]/50 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="usr-email" className="text-xs font-semibold">
                E-mail de Acesso Corporativo *
              </Label>
              <Input
                id="usr-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="bg-white border-[#BDA3D2]/50 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="usr-pass" className="text-xs font-semibold">
                {editingUser ? 'Nova Senha (deixe em branco para manter)' : 'Senha de Acesso *'}
              </Label>
              <Input
                id="usr-pass"
                type="password"
                required={!editingUser}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 8 caracteres"
                className="bg-white border-[#BDA3D2]/50 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="usr-profile" className="text-xs font-semibold">
                  Perfil de Acesso *
                </Label>
                <select
                  id="usr-profile"
                  value={userProfile}
                  onChange={(e) => setUserProfile(e.target.value as UserProfile)}
                  className="w-full h-9 rounded-md border border-[#BDA3D2]/50 bg-white px-2 text-xs text-[#302338]"
                >
                  <option value="admin_geral">Administrador Geral</option>
                  <option value="gestor_unidade">Gestor de Unidade</option>
                  <option value="operador">Operador</option>
                  <option value="visualizador">Visualizador</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="usr-unit" className="text-xs font-semibold">
                  Unidade
                </Label>
                <select
                  id="usr-unit"
                  value={unitId}
                  onChange={(e) => setUnitId(e.target.value)}
                  className="w-full h-9 rounded-md border border-[#BDA3D2]/50 bg-white px-2 text-xs text-[#302338]"
                >
                  <option value="">Todas (Geral)</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                id="usr-active"
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="size-4 text-[#783FA1] rounded border-[#BDA3D2]"
              />
              <Label htmlFor="usr-active" className="text-xs cursor-pointer font-medium">
                Usuário ativo para autenticação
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
                {saving ? 'Salvando...' : 'Salvar Usuário'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
