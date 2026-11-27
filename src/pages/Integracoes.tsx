import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { logAudit } from '@/lib/audit'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Workflow,
  AlertCircle,
  CheckCircle2,
  Lock,
  RefreshCw,
  Server,
  MessageCircle,
  ExternalLink,
  Code2,
  ShieldCheck,
  FileCode,
} from 'lucide-react'

interface IntegrationData {
  id: string
  key: string
  maestro_endpoint: string
  whatsapp_provider: string
  sender_phone: string
  connection_status: string
  last_execution_at: string
  last_error: string
  environment_mode: 'testes' | 'producao'
  production_blocked_reason: string
}

export default function Integracoes() {
  const [data, setData] = useState<IntegrationData | null>(null)
  const [loading, setLoading] = useState(true)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<any | null>(null)
  const [testError, setTestError] = useState<string | null>(null)

  // Form
  const [maestroEndpoint, setMaestroEndpoint] = useState('')
  const [maestroToken, setMaestroToken] = useState('')
  const [whatsappProvider, setWhatsappProvider] = useState('')
  const [senderPhone, setSenderPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)

  const fetchConfig = async () => {
    setLoading(true)
    try {
      const rec = await pb
        .collection('integrations_config')
        .getFirstListItem<IntegrationData>('key = "main"')
      setData(rec)
      setMaestroEndpoint(rec.maestro_endpoint || '')
      setWhatsappProvider(rec.whatsapp_provider || 'evolution_api')
      setSenderPhone(rec.sender_phone || '')
    } catch (e) {
      console.error('Erro ao buscar configuração de integrações:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchConfig()
  }, [])

  const handleTestConnection = async () => {
    setTesting(true)
    setTestError(null)
    setTestResult(null)

    try {
      // Chama o endpoint real do backend: GET /backend/v1/mhmixx/maestro/status
      const res = await pb.send('/backend/v1/mhmixx/maestro/status', {
        method: 'GET',
      })
      setTestResult(res)
    } catch (err: unknown) {
      setTestError(
        err instanceof Error
          ? err.message
          : 'Falha ao consultar status da integração com o Maestro.',
      )
    } finally {
      setTesting(false)
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!data) return

    setSaving(true)
    setSaveSuccess(false)

    try {
      const payload: Partial<IntegrationData> = {
        maestro_endpoint: maestroEndpoint.trim(),
        whatsapp_provider: whatsappProvider,
        sender_phone: senderPhone.trim(),
        // Se fornecido novo token, salva
      }
      if (maestroToken.trim()) {
        ;(payload as any).maestro_api_token = maestroToken.trim()
      }

      await pb.collection('integrations_config').update(data.id, payload)
      await logAudit('update_integrations', 'integrations_config', data.id, {
        maestro_endpoint: maestroEndpoint,
        whatsapp_provider: whatsappProvider,
      })
      setSaveSuccess(true)
      setTimeout(() => setSaveSuccess(false), 3000)
      await fetchConfig()
    } catch (err: unknown) {
      alert('Erro ao salvar: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header com Badge Geral "NÃO CONFIGURADA" em destaque */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-bold text-[#302338] flex items-center gap-2">
              <Workflow className="size-5 text-[#783FA1]" />
              Integração com Adapta Maestro & WhatsApp
            </h2>
            {/* BADGE OBRIGATÓRIA EM DESTAQUE */}
            <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300 shadow-sm">
              NÃO CONFIGURADA
            </span>
          </div>
          <p className="text-xs text-[#302338]/70 mt-1">
            Arquitetura preparada para o executor Adapta Maestro via endpoints autenticados e fila
            idempotente.
          </p>
        </div>

        <Button
          onClick={handleTestConnection}
          disabled={testing}
          className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold self-start sm:self-auto"
        >
          <RefreshCw className={`size-3.5 mr-1.5 ${testing ? 'animate-spin' : ''}`} />
          {testing ? 'Testando...' : 'Testar Conexão / Status'}
        </Button>
      </div>

      {testResult && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl space-y-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-emerald-800">
            <CheckCircle2 className="size-4" />
            <span>Resposta do Endpoint Maestro (GET /backend/v1/mhmixx/maestro/status):</span>
          </div>
          <pre className="p-2 bg-white rounded border border-emerald-200 font-mono overflow-x-auto">
            {JSON.stringify(testResult, null, 2)}
          </pre>
        </div>
      )}

      {testError && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-800 rounded-xl space-y-1 text-xs">
          <div className="flex items-center gap-2 font-bold">
            <AlertCircle className="size-4" />
            <span>Erro ao testar conexão:</span>
          </div>
          <p>{testError}</p>
        </div>
      )}

      {/* Seção 1: Configuração do Maestro & Provedor WhatsApp */}
      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Coluna 1: Adapta Maestro */}
        <div className="bg-[#FFFDF8] p-6 rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-[#BDA3D2]/20 pb-3">
            <h3 className="font-bold text-sm text-[#45205F] flex items-center gap-2">
              <Server className="size-4 text-[#783FA1]" />
              Configuração do Adapta Maestro
            </h3>
            <span className="text-[10px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded font-semibold border border-amber-200">
              Aguardando Homologação
            </span>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="maestro-endpoint" className="text-xs font-semibold">
              Endpoint do Maestro (URL do Executor)
            </Label>
            <Input
              id="maestro-endpoint"
              value={maestroEndpoint}
              onChange={(e) => setMaestroEndpoint(e.target.value)}
              placeholder="https://maestro.empresa.com.br/webhook/mhmixx"
              className="bg-white border-[#BDA3D2]/50 text-xs font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="maestro-token" className="text-xs font-semibold">
              Token de API do Maestro (armazenado apenas no backend)
            </Label>
            <Input
              id="maestro-token"
              type="password"
              value={maestroToken}
              onChange={(e) => setMaestroToken(e.target.value)}
              placeholder="••••••••••••••••••••••••••••••••"
              className="bg-white border-[#BDA3D2]/50 text-xs font-mono"
            />
            <p className="text-[10px] text-[#302338]/60">
              O token é mantido em segredo estrito no backend e nunca trafega de volta para o
              cliente.
            </p>
          </div>

          <div className="p-3 bg-[#F7F1E5] rounded-xl text-xs space-y-1 border border-[#BDA3D2]/30">
            <div className="font-semibold text-[#45205F]">Estado da Conexão:</div>
            <div className="text-[11px] text-[#302338]/70">
              Status atual: <strong>{data?.connection_status || 'nao_configurada'}</strong>
            </div>
            <div className="text-[11px] text-[#302338]/70">
              Última execução:{' '}
              {data?.last_execution_at
                ? new Date(data.last_execution_at).toLocaleString('pt-BR')
                : 'Nenhuma'}
            </div>
            {data?.last_error && (
              <div className="text-[11px] text-red-600">Último erro: {data.last_error}</div>
            )}
          </div>
        </div>

        {/* Coluna 2: Provedor WhatsApp & Ambiente */}
        <div className="bg-[#FFFDF8] p-6 rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-[#BDA3D2]/20 pb-3">
            <h3 className="font-bold text-sm text-[#45205F] flex items-center gap-2">
              <MessageCircle className="size-4 text-[#783FA1]" />
              Provedor WhatsApp & Modo de Execução
            </h3>
            <span className="text-[10px] text-gray-600 bg-gray-100 px-2 py-0.5 rounded font-semibold">
              Sem Disparo Real v0.0.1
            </span>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="whatsapp-provider" className="text-xs font-semibold">
              Provedor WhatsApp
            </Label>
            <select
              id="whatsapp-provider"
              value={whatsappProvider}
              onChange={(e) => setWhatsappProvider(e.target.value)}
              className="w-full h-9 rounded-md border border-[#BDA3D2]/50 bg-white px-2 text-xs text-[#302338]"
            >
              <option value="evolution_api">Evolution API (WhatsApp Gateway)</option>
              <option value="z_api">Z-API WhatsApp</option>
              <option value="meta_cloud">Meta Cloud API Oficial</option>
              <option value="outro">Outro Conector / Webhook</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sender-phone" className="text-xs font-semibold">
              Número Remetente Oficial (com DDI e DDD)
            </Label>
            <Input
              id="sender-phone"
              value={senderPhone}
              onChange={(e) => setSenderPhone(e.target.value)}
              placeholder="+55 12 98888-0000"
              className="bg-white border-[#BDA3D2]/50 text-xs font-mono"
            />
          </div>

          {/* Modo de Execução: Produção BLOQUEADO */}
          <div className="space-y-2 pt-2 border-t border-[#BDA3D2]/20">
            <Label className="text-xs font-semibold text-[#45205F]">Ambiente de Operação</Label>
            <div className="grid grid-cols-2 gap-3">
              <label className="p-3 rounded-xl border border-[#783FA1] bg-[#783FA1]/10 flex items-center gap-2 text-xs font-bold text-[#45205F] cursor-pointer">
                <input
                  type="radio"
                  name="env_mode"
                  checked={true}
                  readOnly
                  className="size-3.5 text-[#783FA1]"
                />
                Modo de Testes
              </label>

              {/* Modo de Produção BLOQUEADO */}
              <div
                className="p-3 rounded-xl border border-gray-300 bg-gray-100 flex items-center gap-2 text-xs font-bold text-gray-400 cursor-not-allowed select-none relative"
                title="Modo de produção bloqueado até homologação da integração com Adapta Maestro e provedor WhatsApp."
              >
                <Lock className="size-3.5 text-gray-500" />
                <span>Modo Produção (Bloqueado)</span>
              </div>
            </div>

            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 p-2.5 rounded-lg">
              <strong>Atenção:</strong> O modo de produção está bloqueado até a completa homologação
              da integração entre a plataforma MHMIXX CONNECT e o executor Adapta Maestro,
              prevenindo qualquer disparo indesejado ou concorrente.
            </p>
          </div>

          <div className="pt-2 flex justify-between items-center">
            {saveSuccess && (
              <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                <CheckCircle2 className="size-3.5" /> Configurações salvas!
              </span>
            )}
            <Button
              type="submit"
              disabled={saving}
              className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold ml-auto"
            >
              {saving ? 'Salvando...' : 'Salvar Parâmetros'}
            </Button>
          </div>
        </div>
      </form>

      {/* Documentação Técnica dos Endpoints para o Maestro */}
      <div className="bg-[#FFFDF8] p-6 rounded-2xl border border-[#BDA3D2]/30 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-[#BDA3D2]/20 pb-3">
          <h3 className="font-bold text-sm text-[#45205F] flex items-center gap-2">
            <FileCode className="size-4 text-[#783FA1]" />
            Documentação Técnica da API MHMIXX CONNECT (Para o Maestro)
          </h3>
          <span className="text-xs font-mono bg-[#BDA3D2]/20 text-[#45205F] px-2 py-0.5 rounded">
            Auth: Bearer Token / Session
          </span>
        </div>

        <p className="text-xs text-[#302338]/80 leading-relaxed">
          Os endpoints abaixo foram criados e disponibilizados no backend para que o executor Adapta
          Maestro possa consultar, reservar atomicamente e registrar a confirmação dos disparos:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
          <div className="p-3 bg-[#F7F1E5] rounded-xl border border-[#BDA3D2]/30 space-y-1.5">
            <div className="flex items-center justify-between font-bold text-[#45205F]">
              <span>GET /backend/v1/mhmixx/maestro/status</span>
              <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-sans">
                Disponível
              </span>
            </div>
            <p className="text-[11px] font-sans text-[#302338]/70">
              Consulta a saúde da integração, fuso horário (America/Sao_Paulo) e status geral.
            </p>
          </div>

          <div className="p-3 bg-[#F7F1E5] rounded-xl border border-[#BDA3D2]/30 space-y-1.5">
            <div className="flex items-center justify-between font-bold text-[#45205F]">
              <span>GET /backend/v1/mhmixx/maestro/pending</span>
              <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-sans">
                Disponível
              </span>
            </div>
            <p className="text-[11px] font-sans text-[#302338]/70">
              Retorna mensagens com status "pendente" ou "programado" com snapshot do conteúdo.
            </p>
          </div>

          <div className="p-3 bg-[#F7F1E5] rounded-xl border border-[#BDA3D2]/30 space-y-1.5">
            <div className="flex items-center justify-between font-bold text-[#45205F]">
              <span>POST /backend/v1/mhmixx/maestro/reserve</span>
              <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-sans">
                Atômico
              </span>
            </div>
            <p className="text-[11px] font-sans text-[#302338]/70">
              Reserva atomicamente 1 item da fila (status para processando) evitando concorrência
              entre workers.
            </p>
          </div>

          <div className="p-3 bg-[#F7F1E5] rounded-xl border border-[#BDA3D2]/30 space-y-1.5">
            <div className="flex items-center justify-between font-bold text-[#45205F]">
              <span>POST /backend/v1/mhmixx/maestro/result</span>
              <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-sans">
                Idempotente
              </span>
            </div>
            <p className="text-[11px] font-sans text-[#302338]/70">
              Registra confirmação do provedor (`aceito`, `enviado`, `entregue` ou `falhou`) com
              histórico de tentativas.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
