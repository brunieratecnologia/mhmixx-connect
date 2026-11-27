import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Mail, ArrowLeft, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      await pb.collection('users').requestPasswordReset(email.trim())
      setSuccess(true)
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Falha ao solicitar redefinição. Verifique o e-mail.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-dvh flex flex-col justify-center items-center p-4 bg-[#F7F1E5]">
      <div className="w-full max-w-md bg-[#FFFDF8] rounded-2xl shadow-xl border border-[#BDA3D2]/30 p-8 space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold text-[#302338]">Recuperar Senha</h1>
          <p className="text-sm text-[#302338]/70">
            Digite seu e-mail cadastrado para receber instruções de recuperação.
          </p>
        </div>

        {success ? (
          <div className="p-4 bg-green-50 border border-green-200 text-green-800 rounded-lg space-y-3">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="size-5 text-green-600" />
              <span>Link enviado com sucesso!</span>
            </div>
            <p className="text-xs text-green-700">
              Verifique sua caixa de entrada no e-mail <strong>{email}</strong> para redefinir sua
              senha.
            </p>
            <Button asChild className="w-full bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] mt-2">
              <Link to="/login">Voltar ao login</Link>
            </Button>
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
              <Label htmlFor="forgot-email" className="text-xs font-semibold text-[#302338]">
                Seu e-mail corporativo
              </Label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 size-4 text-[#783FA1]/60" />
                <Input
                  id="forgot-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu.email@mhmixx.com.br"
                  className="pl-9 bg-white border-[#BDA3D2]/50 text-[#302338]"
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8]"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Enviando link...
                </>
              ) : (
                'Enviar instruções de redefinição'
              )}
            </Button>

            <div className="text-center pt-2">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#783FA1] hover:underline"
              >
                <ArrowLeft className="size-3.5" />
                Voltar para o login
              </Link>
            </div>
          </form>
        )}
      </div>
    </main>
  )
}
