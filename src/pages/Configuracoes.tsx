import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import {
  Settings,
  ShieldCheck,
  History,
  Clock,
  Database,
  Info,
  Server,
  Loader2,
} from 'lucide-react'

interface AuditLog {
  id: string
  user_email: string
  action: string
  entity: string
  entity_id: string
  details: any
  created: string
}

export default function Configuracoes() {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)

  const fetchAuditLogs = async () => {
    setLoading(true)
    try {
      const records = await pb.collection('audit_logs').getFullList<AuditLog>({
        sort: '-created',
        limit: 50,
      })
      setLogs(records)
    } catch (e) {
      console.error('Erro ao buscar logs de auditoria:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchAuditLogs()
  }, [])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#302338] flex items-center gap-2">
            <Settings className="size-5 text-[#783FA1]" />
            Configurações Gerais & Auditoria de Ações
          </h2>
          <p className="text-xs text-[#302338]/70 mt-0.5">
            Parâmetros do sistema MHMIXX CONNECT v0.0.1 e rastreabilidade administrativa.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={fetchAuditLogs}
          disabled={loading}
          className="border-[#BDA3D2]/50 text-[#45205F] text-xs"
        >
          Atualizar Logs
        </Button>
      </div>

      {/* Cartões Informativos do Sistema */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 bg-[#FFFDF8] rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-2">
          <div className="flex items-center gap-2 text-[#45205F] font-bold text-xs">
            <Clock className="size-4 text-[#783FA1]" />
            Fuso Horário Padrão
          </div>
          <p className="text-base font-bold text-[#302338]">America/Sao_Paulo (UTC-3)</p>
          <p className="text-[11px] text-[#302338]/60">
            Todos os cálculos de agendamento e logs da fila respeitam o horário de Brasília.
          </p>
        </div>

        <div className="p-4 bg-[#FFFDF8] rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-2">
          <div className="flex items-center gap-2 text-[#45205F] font-bold text-xs">
            <ShieldCheck className="size-4 text-[#783FA1]" />
            Políticas de Segurança
          </div>
          <p className="text-base font-bold text-[#302338]">PocketBase Access Rules</p>
          <p className="text-[11px] text-[#302338]/60">
            Nenhuma coleção exposta publicamente. Contatos e mensagens protegidos por perfil.
          </p>
        </div>

        <div className="p-4 bg-[#FFFDF8] rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-2">
          <div className="flex items-center gap-2 text-[#45205F] font-bold text-xs">
            <Server className="size-4 text-[#783FA1]" />
            Identificação da Instância
          </div>
          <p className="text-base font-bold text-[#302338]">MHMIXX CONNECT v0.0.1</p>
          <p className="text-[11px] text-[#302338]/60">
            "Comunicação inteligente. Empresa conectada." — Independente do MHMIXX BOLETOS.
          </p>
        </div>
      </div>

      {/* Trilha de Auditoria (audit_logs) */}
      <div className="bg-[#FFFDF8] rounded-2xl border border-[#BDA3D2]/30 shadow-sm p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#BDA3D2]/20 pb-3">
          <h3 className="font-bold text-sm text-[#45205F] flex items-center gap-2">
            <History className="size-4 text-[#783FA1]" />
            Trilha de Auditoria de Ações Administrativas (audit_logs)
          </h3>
          <span className="text-xs text-[#302338]/60 font-mono">Últimas 50 ações</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-[#302338]/70 flex items-center justify-center gap-2">
            <Loader2 className="size-4 animate-spin text-[#783FA1]" />
            Carregando trilha de auditoria...
          </div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#302338]/60">
            Nenhuma ação administrativa registrada até o momento.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#BDA3D2]/20 text-[#302338]/70 font-semibold">
                  <th scope="col" className="pb-2.5">
                    Data/Hora
                  </th>
                  <th scope="col" className="pb-2.5">
                    Usuário Responsável
                  </th>
                  <th scope="col" className="pb-2.5">
                    Ação Realizada
                  </th>
                  <th scope="col" className="pb-2.5">
                    Entidade
                  </th>
                  <th scope="col" className="pb-2.5">
                    Detalhes da Alteração
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#BDA3D2]/15 font-sans">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F7F1E5]/40 transition-colors">
                    <td className="py-2.5 font-mono text-[11px] text-[#302338]/80">
                      {new Date(log.created).toLocaleString('pt-BR')}
                    </td>
                    <td className="py-2.5 font-semibold text-[#45205F]">{log.user_email}</td>
                    <td className="py-2.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#BDA3D2]/25 text-[#45205F]">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-2.5 font-mono text-[11px]">{log.entity}</td>
                    <td className="py-2.5 text-[11px] text-[#302338]/70 font-mono truncate max-w-xs">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
