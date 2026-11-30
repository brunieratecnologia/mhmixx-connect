import React, { useState } from 'react'
import { useNavigate, Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { toSafeRedirect } from '@/lib/safe-url'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { AlertCircle, Lock, Mail, Eye, EyeOff, Loader2 } from 'lucide-react'

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  // Volta para a tela em que o usuário estava quando a sessão caiu (?next=,
  // sempre mesma origem — toSafeRedirect rejeita URLs de outro domínio).
  const [searchParams] = useSearchParams()
  const returnTo = toSafeRedirect(searchParams.get('next'), '/')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  // "Manter conectado" MARCADO POR PADRÃO: com ele, a sessão dura 30 dias
  // (authToken com duration=2592000 — migração 0005 ajustou o limite da coleção).
  const [keepLoggedIn, setKeepLoggedIn] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const res = await login(email, password, { keepLoggedIn })
    setLoading(false)

    if (res.success) {
      navigate(returnTo, { replace: true })
    } else {
      setError(res.error || 'Credenciais inválidas. Verifique seu e-mail e senha.')
    }
  }

  return (
    <main className="min-h-dvh flex flex-col justify-center items-center p-4 bg-[#F7F1E5]">
      <div className="w-full max-w-md bg-[#FFFDF8] rounded-2xl shadow-xl border border-[#BDA3D2]/30 p-8 space-y-6">
        {/* Logo e Cabeçalho */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center size-14 rounded-2xl bg-[#45205F] text-[#FFFDF8] font-bold text-2xl shadow-md">
            M
          </div>
          <h1 className="text-2xl font-bold text-[#302338]">MHMIXX CONNECT</h1>
          <p className="text-xs uppercase tracking-wider font-semibold text-[#783FA1]">
            Comunicação inteligente. Empresa conectada.
          </p>
          <p className="text-sm text-[#302338]/70">
            Acesso restrito para colaboradores da MHMIXX Açaí e Frutas Congeladas.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 text-sm bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-2"
          >
            <AlertCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="login-email" className="text-xs font-semibold text-[#302338]">
              E-mail corporativo
            </Label>
            <div className="relative">
              <Mail className="absolute left-3 top-3 size-4 text-[#783FA1]/60" aria-hidden="true" />
              <Input
                id="login-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu.email@mhmixx.com.br"
                className="pl-9 bg-white border-[#BDA3D2]/50 text-[#302338] focus-visible:ring-[#783FA1]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <Label htmlFor="login-password" className="text-xs font-semibold text-[#302338]">
                Senha
              </Label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-[#783FA1] hover:underline"
              >
                Esqueceu a senha?
              </Link>
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-3 size-4 text-[#783FA1]/60" aria-hidden="true" />
              <Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="pl-9 pr-10 bg-white border-[#BDA3D2]/50 text-[#302338] focus-visible:ring-[#783FA1]"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Ocultar senha' : 'Exibir senha'}
                className="absolute right-3 top-3 text-[#302338]/50 hover:text-[#783FA1]"
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <Checkbox
              id="keep-logged-in"
              checked={keepLoggedIn}
              onCheckedChange={(v) => setKeepLoggedIn(v === true)}
            />
            <Label
              htmlFor="keep-logged-in"
              className="text-xs font-medium text-[#302338] cursor-pointer select-none"
            >
              Manter conectado por 30 dias
            </Label>
          </div>

          <Button
            type="submit"
            disabled={loading}
            className="w-full bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] font-semibold py-2.5 rounded-lg shadow transition-colors"
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                Acessando...
              </>
            ) : (
              'Entrar no Sistema'
            )}
          </Button>
        </form>

        <p className="text-center text-xs text-[#302338]/60">
          Versão 0.0.18 • Sistema independente MHMIXX CONNECT
        </p>
      </div>
    </main>
  )
}
