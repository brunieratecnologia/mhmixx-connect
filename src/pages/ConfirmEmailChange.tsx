import React, { useEffect, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react'

export default function ConfirmEmailChange() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) {
      setError('Token de confirmação não fornecido.')
      setLoading(false)
      return
    }

    pb.collection('users')
      .confirmEmailChange(token, '')
      .then(() => {
        pb.authStore.clear()
        setSuccess(true)
        setTimeout(() => navigate('/login'), 3000)
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Falha ao confirmar alteração de e-mail.')
      })
      .finally(() => {
        setLoading(false)
      })
  }, [token, navigate])

  return (
    <main className="min-h-dvh flex flex-col justify-center items-center p-4 bg-[#F7F1E5]">
      <div className="w-full max-w-md bg-[#FFFDF8] rounded-2xl shadow-xl border border-[#BDA3D2]/30 p-8 space-y-6 text-center">
        <h1 className="text-2xl font-bold text-[#302338]">Alteração de E-mail</h1>

        {loading && (
          <div className="py-8 space-y-3">
            <Loader2 className="size-8 text-[#783FA1] animate-spin mx-auto" />
            <p className="text-sm text-[#302338]/70">Confirmando novo e-mail corporativo...</p>
          </div>
        )}

        {!loading && success && (
          <div className="space-y-4">
            <CheckCircle2 className="size-12 text-green-600 mx-auto" />
            <p className="text-base font-semibold text-[#302338]">E-mail atualizado com sucesso!</p>
            <p className="text-xs text-[#302338]/70">
              Por segurança, sua sessão foi finalizada. Conecte-se novamente.
            </p>
            <Button asChild className="w-full bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8]">
              <Link to="/login">Fazer Login</Link>
            </Button>
          </div>
        )}

        {!loading && error && (
          <div className="space-y-4">
            <AlertCircle className="size-12 text-red-600 mx-auto" />
            <p className="text-base font-semibold text-red-700">Falha na confirmação</p>
            <p className="text-xs text-[#302338]/70">{error}</p>
            <Button asChild variant="outline" className="w-full">
              <Link to="/login">Voltar ao Login</Link>
            </Button>
          </div>
        )}
      </div>
    </main>
  )
}
