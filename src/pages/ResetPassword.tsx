import React, { useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Lock, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react'

export default function ResetPassword() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const navigate = useNavigate()

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (password.length < 8) {
      setError('A senha deve ter no mínimo 8 caracteres.')
      return
    }

    if (password !== confirmPassword) {
      setError('As senhas não coincidem.')
      return
    }

    setLoading(true)
    try {
      await pb.collection('users').confirmPasswordReset(token, password, confirmPassword)
      setSuccess(true)
      setTimeout(() => navigate('/login'), 2500)
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Falha ao redefinir a senha. O link pode ter expirado.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-dvh flex flex-col justify-center items-center p-4 bg-[#F7F1E5]">
      <div className="w-full max-w-md bg-[#FFFDF8] rounded-2xl shadow-xl border border-[#BDA3D2]/30 p-8 space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold text-[#302338]">Nova Senha</h1>
          <p className="text-sm text-[#302338]/70">
            Defina uma nova senha para sua conta MHMIXX CONNECT.
          </p>
        </div>

        {success ? (
          <div className="p-4 bg-green-50 border border-green-200 text-green-800 rounded-lg space-y-2 text-center">
            <CheckCircle2 className="size-8 text-green-600 mx-auto" />
            <p className="font-semibold">Senha redefinida com sucesso!</p>
            <p className="text-xs text-green-700">Redirecionando para o login...</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="p-3 text-sm bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-2"
              >
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="reset-new-password" className="text-xs font-semibold text-[#302338]">
                Nova senha (mínimo 8 caracteres)
              </Label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 size-4 text-[#783FA1]/60" />
                <Input
                  id="reset-new-password"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9 bg-white border-[#BDA3D2]/50 text-[#302338]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="reset-confirm-password"
                className="text-xs font-semibold text-[#302338]"
              >
                Confirme a nova senha
              </Label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 size-4 text-[#783FA1]/60" />
                <Input
                  id="reset-confirm-password"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="pl-9 bg-white border-[#BDA3D2]/50 text-[#302338]"
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading || !token}
              className="w-full bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8]"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Salvando nova senha...
                </>
              ) : (
                'Salvar nova senha'
              )}
            </Button>

            {!token && (
              <p className="text-xs text-amber-600 text-center">
                Aviso: Token de verificação ausente na URL. Use o link recebido por e-mail.
              </p>
            )}

            <div className="text-center pt-2">
              <Link to="/login" className="text-xs text-[#783FA1] hover:underline">
                Voltar para o login
              </Link>
            </div>
          </form>
        )}
      </div>
    </main>
  )
}
