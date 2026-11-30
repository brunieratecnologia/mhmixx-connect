import React from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { UnitProvider } from '@/contexts/UnitContext'
import { toSafeRedirect } from '@/lib/safe-url'
import Layout from '@/components/Layout'
import { TooltipProvider } from '@/components/ui/tooltip'

// Telas
import Login from '@/pages/Login'
import ForgotPassword from '@/pages/ForgotPassword'
import ResetPassword from '@/pages/ResetPassword'
import VerifyEmail from '@/pages/VerifyEmail'
import ConfirmEmailChange from '@/pages/ConfirmEmailChange'

import Index from '@/pages/Index'
import Unidades from '@/pages/Unidades'
import Setores from '@/pages/Setores'
import Contatos from '@/pages/Contatos'
import Mensagens from '@/pages/Mensagens'
import Agendamentos from '@/pages/Agendamentos'
import Fila from '@/pages/Fila'
import Historico from '@/pages/Historico'
import Integracoes from '@/pages/Integracoes'
import Usuarios from '@/pages/Usuarios'
import Configuracoes from '@/pages/Configuracoes'
import Perfil from '@/pages/Perfil'
import AlterarSenha from '@/pages/AlterarSenha'
import NotFound from '@/pages/NotFound'

// Rota protegida por autenticação
const ProtectedRoute: React.FC<{ children: React.ReactNode; allowedProfiles?: string[] }> = ({
  children,
  allowedProfiles,
}) => {
  const { user, profile, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#F7F1E5]">
        <div className="size-8 border-4 border-[#783FA1] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  // Sessão realmente ausente: manda para /login levando o caminho atual, para
  // o usuário voltar exatamente para a tela em que estava após relogar.
  if (!user) {
    return <Navigate to={toSafeRedirect(location.pathname + location.search, '/login')} replace />
  }

  if (allowedProfiles && !allowedProfiles.includes(profile)) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <UnitProvider>
          <TooltipProvider delayDuration={200}>
            <Routes>
              {/* Rotas Públicas */}
              <Route path="/login" element={<Login />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/verify-email" element={<VerifyEmail />} />
              <Route path="/confirm-email-change" element={<ConfirmEmailChange />} />

              {/* Rotas Autenticadas dentro do Layout */}
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <Layout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Index />} />
                <Route
                  path="unidades"
                  element={
                    <ProtectedRoute allowedProfiles={['admin_geral', 'gestor_unidade']}>
                      <Unidades />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="setores"
                  element={
                    <ProtectedRoute allowedProfiles={['admin_geral', 'gestor_unidade']}>
                      <Setores />
                    </ProtectedRoute>
                  }
                />
                <Route path="contatos" element={<Contatos />} />
                <Route path="mensagens" element={<Mensagens />} />
                <Route path="agendamentos" element={<Agendamentos />} />
                <Route path="fila" element={<Fila />} />
                <Route path="historico" element={<Historico />} />
                <Route
                  path="integracoes"
                  element={
                    <ProtectedRoute allowedProfiles={['admin_geral']}>
                      <Integracoes />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="usuarios"
                  element={
                    <ProtectedRoute allowedProfiles={['admin_geral']}>
                      <Usuarios />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="configuracoes"
                  element={
                    <ProtectedRoute allowedProfiles={['admin_geral']}>
                      <Configuracoes />
                    </ProtectedRoute>
                  }
                />
                <Route path="perfil" element={<Perfil />} />
                <Route path="alterar-senha" element={<AlterarSenha />} />
              </Route>

              {/* Rota 404 */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </TooltipProvider>
        </UnitProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
