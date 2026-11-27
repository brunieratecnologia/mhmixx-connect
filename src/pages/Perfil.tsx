import React, { useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { logAudit } from '@/lib/audit'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { User, CheckCircle2, AlertCircle, Loader2, KeyRound } from 'lucide-react'

export default function Perfil() {
  const { user, profile, refreshUser } = useAuth()

  const [name, setName] = useState(user?.name || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Troca de e-mail
  const [newEmail, setNewEmail] = useState('')
  const [emailSaving, setEmailSaving] = useState(false)
  const [emailMsg, setEmailMsg] = useState<string | null>(null)

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return

    setSaving(true)
    setError(null)
    setSuccess(false)

    try {
      await pb.collection('users').update(user.id, {
        name: name.trim(),
        phone: phone.trim(),
      })
      await logAudit('update_profile', 'users', user.id, { name, phone })
      await refreshUser()
      setSuccess(true)
      setTimeout(() => setSuccess(false), 3000)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Falha ao atualizar dados.')
    } finally {
      setSaving(false)
    }
  }

  const handleRequestEmailChange = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newEmail.trim()) return

    setEmailSaving(true)
    setEmailMsg(null)

    try {
      await pb.collection('users').requestEmailChange(newEmail.trim())
      setEmailMsg(
        `E-mail de confirmação enviado para ${newEmail.trim()}. Siga as instruções recebidas.`,
      )
      setNewEmail('')
    } catch (err: unknown) {
      setEmailMsg(err instanceof Error ? err.message : 'Falha ao solicitar alteração de e-mail.')
    } finally {
      setEmailSaving(false)
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div className="bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm">
        <h2 className="text-xl font-bold text-[#302338] flex items-center gap-2">
          <User className="size-5 text-[#783FA1]" />
          Meu Perfil de Acesso
        </h2>
        <p className="text-xs text-[#302338]/70 mt-0.5">
          Atualize seus dados cadastrais na plataforma MHMIXX CONNECT.
        </p>
      </div>

      <div className="bg-[#FFFDF8] p-6 rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-4">
        {success && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs flex items-center gap-2">
            <CheckCircle2 className="size-4" />
            Dados atualizados com sucesso!
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs flex items-center gap-2"
          >
            <AlertCircle className="size-4" />
            {error}
          </div>
        )}

        <form onSubmit={handleUpdateProfile} className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="prof-name" className="text-xs font-semibold">
              Nome Completo
            </Label>
            <Input
              id="prof-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="bg-white border-[#BDA3D2]/50 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold text-[#302338]/70">E-mail atual</Label>
            <Input
              value={user?.email || ''}
              disabled
              className="bg-gray-100 text-gray-600 border-[#BDA3D2]/40 text-xs cursor-not-allowed"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="prof-phone" className="text-xs font-semibold">
              Telefone / WhatsApp de Contato
            </Label>
            <Input
              id="prof-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+55 12 98765-4321"
              className="bg-white border-[#BDA3D2]/50 text-xs font-mono"
            />
          </div>

          <div className="p-3 bg-[#F7F1E5] rounded-xl text-xs space-y-1 border border-[#BDA3D2]/30">
            <div className="font-semibold text-[#45205F]">Perfil de Acesso:</div>
            <div className="text-[11px] text-[#302338]/80 capitalize">
              {profile.replace('_', ' ')}
            </div>
          </div>

          <Button
            type="submit"
            disabled={saving}
            className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold"
          >
            {saving ? 'Salvando...' : 'Salvar Alterações'}
          </Button>
        </form>
      </div>

      {/* Solicitar Alteração de E-mail */}
      <div className="bg-[#FFFDF8] p-6 rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-4">
        <h3 className="font-bold text-sm text-[#45205F]">Solicitar Alteração de E-mail</h3>
        <p className="text-xs text-[#302338]/70">
          Um link de confirmação será enviado para o novo endereço antes da ativação.
        </p>

        {emailMsg && (
          <div className="p-3 bg-[#BDA3D2]/15 border border-[#BDA3D2]/40 text-[#45205F] rounded-lg text-xs">
            {emailMsg}
          </div>
        )}

        <form onSubmit={handleRequestEmailChange} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="new-email" className="text-xs font-semibold">
              Novo E-mail Corporativo
            </Label>
            <Input
              id="new-email"
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="novo.email@mhmixx.com.br"
              className="bg-white border-[#BDA3D2]/50 text-xs"
            />
          </div>

          <Button
            type="submit"
            variant="outline"
            disabled={emailSaving}
            className="border-[#BDA3D2]/50 text-[#45205F] text-xs"
          >
            {emailSaving ? 'Enviando...' : 'Enviar confirmação para o novo e-mail'}
          </Button>
        </form>
      </div>
    </div>
  )
}
