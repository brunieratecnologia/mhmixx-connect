import React, { useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { logAudit } from '@/lib/audit'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { KeyRound, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react'

export default function AlterarSenha() {
  const { user } = useAuth()

  const [oldPassword, setOldPassword] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return

    setError(null)
    setSuccess(false)

    if (password.length < 8) {
      setError('A nova senha deve ter no mínimo 8 caracteres.')
      return
    }

    if (password !== passwordConfirm) {
      setError('As senhas não coincidem.')
      return
    }

    setSaving(true)

    try {
      await pb.collection('users').update(user.id, {
        oldPassword,
        password,
        passwordConfirm,
      })
      await logAudit('change_password', 'users', user.id)
      setSuccess(true)
      setOldPassword('')
      setPassword('')
      setPasswordConfirm('')
      setTimeout(() => setSuccess(false), 3500)
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Falha ao alterar senha. Verifique a senha atual.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-xl space-y-6">
      <div className="bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm">
        <h2 className="text-xl font-bold text-[#302338] flex items-center gap-2">
          <KeyRound className="size-5 text-[#783FA1]" />
          Alterar Senha de Acesso
        </h2>
        <p className="text-xs text-[#302338]/70 mt-0.5">
          Para sua segurança corporativa, utilize senhas fortes com números e caracteres especiais.
        </p>
      </div>

      <div className="bg-[#FFFDF8] p-6 rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-4">
        {success && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs flex items-center gap-2">
            <CheckCircle2 className="size-4" />
            Senha atualizada com sucesso!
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="old-pass" className="text-xs font-semibold">
              Senha Atual *
            </Label>
            <Input
              id="old-pass"
              type="password"
              required
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              className="bg-white border-[#BDA3D2]/50 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="new-pass" className="text-xs font-semibold">
              Nova Senha (mínimo 8 caracteres) *
            </Label>
            <Input
              id="new-pass"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="bg-white border-[#BDA3D2]/50 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="confirm-pass" className="text-xs font-semibold">
              Confirme a Nova Senha *
            </Label>
            <Input
              id="confirm-pass"
              type="password"
              required
              value={passwordConfirm}
              onChange={(e) => setPasswordConfirm(e.target.value)}
              className="bg-white border-[#BDA3D2]/50 text-xs"
            />
          </div>

          <Button
            type="submit"
            disabled={saving}
            className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold"
          >
            {saving ? (
              <>
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                Salvando nova senha...
              </>
            ) : (
              'Atualizar Senha'
            )}
          </Button>
        </form>
      </div>
    </div>
  )
}
