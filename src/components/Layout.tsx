import React, { useState, useEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation, useNavigate, Link } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { useUnit } from '@/contexts/UnitContext'
import {
  LayoutDashboard,
  Building2,
  Network,
  Users2,
  MessageSquareText,
  CalendarClock,
  Layers,
  History,
  Workflow,
  UserCog,
  Settings,
  Menu,
  X,
  LogOut,
  ChevronDown,
  Building,
  User,
  KeyRound,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'

interface MenuItem {
  name: string
  path: string
  icon: React.ElementType
  minProfile?: 'admin_geral' | 'gestor_unidade' | 'operador' | 'visualizador'
  allowedProfiles?: string[]
}

const MENU_ITEMS: MenuItem[] = [
  { name: 'Dashboard', path: '/', icon: LayoutDashboard },
  {
    name: 'Unidades',
    path: '/unidades',
    icon: Building2,
    allowedProfiles: ['admin_geral', 'gestor_unidade'],
  },
  {
    name: 'Setores',
    path: '/setores',
    icon: Network,
    allowedProfiles: ['admin_geral', 'gestor_unidade'],
  },
  { name: 'Contatos', path: '/contatos', icon: Users2 },
  { name: 'Mensagens', path: '/mensagens', icon: MessageSquareText },
  { name: 'Agendamentos', path: '/agendamentos', icon: CalendarClock },
  { name: 'Fila de envio', path: '/fila', icon: Layers },
  { name: 'Histórico', path: '/historico', icon: History },
  { name: 'Integrações', path: '/integracoes', icon: Workflow, allowedProfiles: ['admin_geral'] },
  { name: 'Usuários', path: '/usuarios', icon: UserCog, allowedProfiles: ['admin_geral'] },
  {
    name: 'Configurações',
    path: '/configuracoes',
    icon: Settings,
    allowedProfiles: ['admin_geral'],
  },
]

export default function Layout() {
  const { user, profile, logout, loading } = useAuth()
  const { units, selectedUnitId, setSelectedUnitId } = useUnit()
  const location = useLocation()
  const navigate = useNavigate()
  const mainRef = useRef<HTMLElement>(null)
  const lastPath = useRef(location.pathname)

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  // Redirect if not logged in
  useEffect(() => {
    if (!loading && !user) {
      navigate('/login')
    }
  }, [user, loading, navigate])

  // Move focus on route change
  useEffect(() => {
    if (lastPath.current === location.pathname) return
    lastPath.current = location.pathname
    window.scrollTo({ top: 0, behavior: 'instant' })
    mainRef.current?.focus({ preventScroll: true })
    setMobileMenuOpen(false)
  }, [location.pathname])

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#F7F1E5]">
        <div className="flex flex-col items-center gap-3">
          <div className="size-10 border-4 border-[#783FA1] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-semibold text-[#45205F]">Carregando MHMIXX CONNECT...</p>
        </div>
      </div>
    )
  }

  if (!user) return null

  // Filter menu items by profile
  const visibleMenuItems = MENU_ITEMS.filter((item) => {
    if (!item.allowedProfiles) return true
    return item.allowedProfiles.includes(profile)
  })

  // Get current page title
  const currentItem = MENU_ITEMS.find((item) => item.path === location.pathname)
  const pageTitle = currentItem?.name || 'MHMIXX CONNECT'

  const profileLabel: Record<string, string> = {
    admin_geral: 'Administrador Geral',
    gestor_unidade: 'Gestor de Unidade',
    operador: 'Operador',
    visualizador: 'Visualizador',
  }

  return (
    <div className="min-h-dvh flex flex-col md:flex-row bg-[#F7F1E5] text-[#302338]">
      {/* Skip Link para Acessibilidade */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[#FFFDF8] focus:px-4 focus:py-2 focus:ring-2 focus:ring-[#783FA1] focus:text-[#302338]"
      >
        Pular para o conteúdo principal
      </a>

      {/* Sidebar Desktop */}
      <aside
        aria-label="Navegação principal"
        className="hidden md:flex flex-col w-[260px] shrink-0 bg-[#45205F] text-[#FFFDF8] border-r border-[#45205F] shadow-lg sticky top-0 h-dvh select-none"
      >
        {/* Brand Header */}
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
          <div className="size-10 rounded-xl bg-[#783FA1] flex items-center justify-center font-bold text-xl text-[#FFFDF8] shadow">
            M
          </div>
          <div>
            <div className="font-bold text-base tracking-wide text-[#FFFDF8]">MHMIXX CONNECT</div>
            <div className="text-[10px] text-[#BDA3D2] uppercase tracking-wider font-medium">
              Açaí & Frutas
            </div>
          </div>
        </div>

        {/* Navigation List */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {visibleMenuItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 ${
                    isActive
                      ? 'bg-[#783FA1] text-[#FFFDF8] shadow border-l-[3px] border-[#BDA3D2] font-semibold'
                      : 'text-[#FFFDF8]/80 hover:bg-[#783FA1]/30 hover:text-[#FFFDF8]'
                  }`
                }
              >
                <Icon className="size-4 shrink-0 text-[#BDA3D2]" aria-hidden="true" />
                <span>{item.name}</span>
              </NavLink>
            )
          })}
        </nav>

        {/* Footer Sidebar */}
        <div className="p-4 border-t border-white/10 bg-[#302338]/40 space-y-1">
          <div className="flex justify-between items-center text-xs text-[#BDA3D2]">
            <span className="font-semibold">MHMIXX CONNECT</span>
            <span className="bg-[#783FA1]/50 px-1.5 py-0.5 rounded text-[10px] text-white">
              v0.0.4
            </span>
          </div>
          <p className="text-[11px] text-[#BDA3D2]/80 italic leading-snug">
            "Comunicação inteligente. Empresa conectada."
          </p>
        </div>
      </aside>

      {/* Drawer Mobile */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#302338]/60 backdrop-blur-sm md:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menu de navegação móvel"
        >
          <div className="w-[280px] bg-[#45205F] text-[#FFFDF8] h-full flex flex-col shadow-2xl animate-fade-in">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="size-8 rounded-lg bg-[#783FA1] flex items-center justify-center font-bold text-white">
                  M
                </div>
                <span className="font-bold text-sm">MHMIXX CONNECT</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white/80"
                aria-label="Fechar menu"
              >
                <X className="size-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-1">
              {visibleMenuItems.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                        isActive
                          ? 'bg-[#783FA1] text-[#FFFDF8] border-l-[3px] border-[#BDA3D2] font-semibold'
                          : 'text-[#FFFDF8]/80 hover:bg-[#783FA1]/30'
                      }`
                    }
                  >
                    <Icon className="size-4 shrink-0 text-[#BDA3D2]" aria-hidden="true" />
                    <span>{item.name}</span>
                  </NavLink>
                )
              })}
            </nav>

            <div className="p-4 border-t border-white/10 text-xs text-[#BDA3D2] space-y-1">
              <div className="flex justify-between">
                <span>Versão 0.0.4</span>
                <span>MHMIXX CONNECT</span>
              </div>
              <p className="text-[10px] italic">Comunicação inteligente. Empresa conectada.</p>
            </div>
          </div>
          <button
            type="button"
            className="flex-1 cursor-default focus:outline-none"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fechar menu móvel ao clicar fora"
          />
        </div>
      )}

      {/* Main Wrapper */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header Topo */}
        <header className="bg-[#FFFDF8] border-b border-[#BDA3D2]/30 px-4 md:px-8 py-3.5 flex items-center justify-between sticky top-0 z-30 shadow-sm">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-lg text-[#302338] hover:bg-[#F7F1E5] focus-visible:ring-2 focus-visible:ring-[#783FA1]"
              aria-label="Abrir menu de navegação"
            >
              <Menu className="size-5" />
            </button>
            <h1 className="text-xl md:text-2xl font-bold text-[#302338] tracking-tight">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {/* Seletor de Unidade (Administrador Geral ou informativo para outros) */}
            {profile === 'admin_geral' ? (
              <div className="hidden sm:flex items-center gap-2 bg-[#F7F1E5] px-3 py-1.5 rounded-lg border border-[#BDA3D2]/40">
                <Building className="size-4 text-[#783FA1]" aria-hidden="true" />
                <label htmlFor="unit-selector" className="text-xs font-semibold text-[#302338]/80">
                  Unidade:
                </label>
                <select
                  id="unit-selector"
                  value={selectedUnitId}
                  onChange={(e) => setSelectedUnitId(e.target.value)}
                  className="bg-transparent text-xs font-medium text-[#302338] focus:outline-none cursor-pointer"
                >
                  <option value="all">Todas as Unidades</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.code} — {u.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-1.5 bg-[#F7F1E5] px-3 py-1 rounded-lg border border-[#BDA3D2]/40 text-xs text-[#302338]">
                <Building className="size-3.5 text-[#783FA1]" />
                <span className="font-medium">
                  {units.find((u) => u.id === user.unit_id)?.name || 'Unidade vinculada'}
                </span>
              </div>
            )}

            {/* User Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-[#F7F1E5] transition-colors focus-visible:ring-2 focus-visible:ring-[#783FA1]"
                  aria-label="Menu do usuário"
                >
                  <div className="size-9 rounded-full bg-[#783FA1] text-[#FFFDF8] flex items-center justify-center font-bold text-sm shadow">
                    {user.name ? user.name.charAt(0).toUpperCase() : 'U'}
                  </div>
                  <div className="hidden md:block text-left">
                    <div className="text-xs font-bold text-[#302338] leading-tight">
                      {user.name || 'Usuário'}
                    </div>
                    <div className="text-[11px] text-[#783FA1] font-medium leading-tight">
                      {profileLabel[profile] || profile}
                    </div>
                  </div>
                  <ChevronDown className="size-3.5 text-[#302338]/60" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 bg-[#FFFDF8] border-[#BDA3D2]/40">
                <DropdownMenuLabel className="font-semibold text-xs text-[#302338]">
                  Minha Conta
                  <div className="text-[11px] font-normal text-[#302338]/70 truncate">
                    {user.email}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-[#BDA3D2]/30" />
                <DropdownMenuItem asChild>
                  <Link to="/perfil" className="cursor-pointer text-xs flex items-center gap-2">
                    <User className="size-3.5 text-[#783FA1]" />
                    Meu Perfil
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    to="/alterar-senha"
                    className="cursor-pointer text-xs flex items-center gap-2"
                  >
                    <KeyRound className="size-3.5 text-[#783FA1]" />
                    Alterar Senha
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-[#BDA3D2]/30" />
                <DropdownMenuItem
                  onClick={logout}
                  className="cursor-pointer text-xs text-red-600 focus:text-red-700 flex items-center gap-2"
                >
                  <LogOut className="size-3.5 text-red-600" />
                  Sair do Sistema
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Dynamic Page Content */}
        <main
          id="main-content"
          ref={mainRef}
          tabIndex={-1}
          className="flex-1 p-4 md:p-6 lg:p-8 max-w-7xl w-full mx-auto animate-fade-in-up focus:outline-none"
        >
          <Outlet />
        </main>
      </div>
    </div>
  )
}
