import React from 'react';
import {
  Bell,
  Download,
  ExternalLink,
  FolderOpen,
  Power,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck
} from 'lucide-react';
import { AppSettings, AppUpdateInfo, SystemInfo } from '../types/ipc';

interface SettingsViewProps {
  settings: AppSettings;
  sysInfo: SystemInfo | null;
  appUpdate: AppUpdateInfo | null;
  checkingAppUpdate: boolean;
  appUpdateStatusText: string | null;
  installingAppUpdate: boolean;
  onUpdateSettings: (
    patch: Partial<Pick<AppSettings, 'autoStartEnabled' | 'autoCheckAppUpdates' | 'notificationsEnabled'>>
  ) => void;
  onCheckAppUpdate: () => void;
  onInstallAppUpdate: () => void;
  onRelaunchAdmin: () => void;
  onOpenLogsDir: () => void;
}

function ToggleSwitch({
  checked,
  onChange,
  label
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="group relative inline-flex shrink-0 cursor-pointer items-center rounded-full p-[3px] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
      style={{
        width: '50px',
        height: '30px',
        backgroundColor: checked ? '#00C896' : 'rgba(51, 65, 85, 0.85)',
        boxShadow: checked
          ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.15), 0 0 14px rgba(0, 200, 150, 0.35)'
          : 'inset 0 1px 3px rgba(0, 0, 0, 0.45), inset 0 0 0 1px rgba(148, 163, 184, 0.2)',
        transition: 'background-color 280ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 280ms cubic-bezier(0.22, 1, 0.36, 1)'
      }}
    >
      <span
        className="pointer-events-none block rounded-full bg-white group-active:scale-x-110"
        style={{
          width: '24px',
          height: '24px',
          transform: checked ? 'translateX(20px)' : 'translateX(0px)',
          boxShadow: '0 2px 6px rgba(0, 0, 0, 0.35), 0 1px 2px rgba(0, 0, 0, 0.25)',
          transition: 'transform 320ms cubic-bezier(0.34, 1.45, 0.64, 1)'
        }}
      />
    </button>
  );
}

export function SettingsView({
  settings,
  sysInfo,
  appUpdate,
  checkingAppUpdate,
  appUpdateStatusText,
  installingAppUpdate,
  onUpdateSettings,
  onCheckAppUpdate,
  onInstallAppUpdate,
  onRelaunchAdmin,
  onOpenLogsDir
}: SettingsViewProps) {
  return (
    <div className="space-y-6 tab-page">
      {/* Header */}
      <div className="glass-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-cyan-300 flex items-center gap-2.5">
            <Settings className="w-5 h-5 text-cyan-400" />
            Configurações do HQ Tech Control Center
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Gerencie inicialização com o Windows, atualizações automáticas, privilégios do sistema e notificações.
          </p>
        </div>

        <span className="px-3 py-1.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 font-mono text-xs font-bold">
          Versão v{settings.appVersion}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Startup & System Privileges */}
        <div className="glass-card p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <Power className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-cyan-300">Inicialização & Sistema</h3>
              <p className="text-xs text-slate-400">Comportamento ao ligar o PC e permissões de execução.</p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-100">Iniciar junto com o Windows</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Inicia automaticamente em segundo plano na bandeja do sistema (via Agendador com privilégio elevado).
                </div>
              </div>
              <ToggleSwitch
                checked={settings.autoStartEnabled}
                onChange={(next) => onUpdateSettings({ autoStartEnabled: next })}
                label="Iniciar junto com o Windows"
              />
            </div>

            <div
              className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                sysInfo?.isAdmin
                  ? 'bg-cyan-500/10 border-cyan-500/30'
                  : 'bg-amber-950/30 border-amber-500/40'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                {sysInfo?.isAdmin ? (
                  <ShieldCheck className="w-5 h-5 text-cyan-400 shrink-0" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className={`text-xs font-bold ${sysInfo?.isAdmin ? 'text-cyan-300' : 'text-amber-300'}`}>
                    {sysInfo?.isAdmin ? 'Administrador Ativo' : 'Sem Privilégio de Administrador'}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {sysInfo?.isAdmin
                      ? 'Acesso total para otimizações, GPEdit, TRIM e registro do sistema.'
                      : 'Algumas otimizações profundas e ajustes exigem elevação.'}
                  </div>
                </div>
              </div>

              {!sysInfo?.isAdmin && (
                <button
                  type="button"
                  onClick={onRelaunchAdmin}
                  className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 text-xs font-bold shrink-0"
                >
                  Reiniciar como Admin
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Auto-Update Settings */}
        <div className="glass-card p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-cyan-300">Atualizações do Aplicativo</h3>
              <p className="text-xs text-slate-400">
                Download automático de novas versões do HQ Tech Control Center ao abrir.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-100">Baixar atualizações automaticamente ao abrir</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Verifica o GitHub ao iniciar, baixa o novo instalador em segundo plano e exibe o pop-up para reiniciar.
                </div>
              </div>
              <ToggleSwitch
                checked={settings.autoCheckAppUpdates}
                onChange={(next) => onUpdateSettings({ autoCheckAppUpdates: next })}
                label="Baixar atualizações automaticamente ao abrir"
              />
            </div>

            <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-100">
                  {appUpdate?.available
                    ? `Nova versão disponível: v${appUpdate.latestVersion}`
                    : `Versão instalada: v${settings.appVersion}`}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {appUpdate?.available
                    ? appUpdate.downloaded
                      ? 'Instalador baixado e pronto para aplicar ao reiniciar.'
                      : 'Disponível para download e instalação.'
                    : appUpdateStatusText || 'Clique para verificar novas releases no GitHub.'}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {appUpdate?.available && (
                  <button
                    type="button"
                    disabled={installingAppUpdate}
                    onClick={onInstallAppUpdate}
                    className="px-3.5 py-2 rounded-xl btn-cyan-gradient text-xs font-bold flex items-center gap-1.5 shadow-lg"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 ${installingAppUpdate ? 'animate-spin' : ''}`} />
                    {installingAppUpdate ? 'Reiniciando...' : 'Reiniciar e Atualizar'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={checkingAppUpdate}
                  onClick={onCheckAppUpdate}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 text-xs font-bold flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingAppUpdate ? 'animate-spin' : ''}`} />
                  {checkingAppUpdate ? 'Verificando...' : 'Verificar Agora'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Notifications & Maintenance Schedule */}
        <div className="glass-card p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-cyan-300">Notificações & Manutenção</h3>
              <p className="text-xs text-slate-400">Alertas do Windows, atualizações de apps e ciclos agendados.</p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-100">Notificações na Área de Trabalho</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Avisa sobre atualizações pendentes, nova versão do app e rotinas semanais/profundas.
                </div>
              </div>
              <ToggleSwitch
                checked={settings.notificationsEnabled}
                onChange={(next) => onUpdateSettings({ notificationsEnabled: next })}
                label="Notificações na Área de Trabalho"
              />
            </div>

            <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs text-slate-300 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Manutenção Semanal automática:</span>
                <span className="font-mono font-semibold text-cyan-300">A cada 7 dias</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Otimização Profunda automática:</span>
                <span className="font-mono font-semibold text-cyan-300">A cada 90 dias</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Fechar janela (X):</span>
                <span className="font-mono font-semibold text-slate-200">Minimiza para Bandeja</span>
              </div>
            </div>
          </div>
        </div>

        {/* Diagnostics & About */}
        <div className="glass-card p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-cyan-300">Diagnóstico & Sobre</h3>
              <p className="text-xs text-slate-400">Logs locais de otimização, configurações salvas e repositório.</p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-3">
            <div className="text-xs text-slate-300">
              Desenvolvido por <span className="font-bold text-cyan-300">Henrique Eduardo (HQ Tech)</span>.
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenLogsDir}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
                Abrir Pasta de Dados & Logs
              </button>
              <button
                type="button"
                onClick={() => window.mwApi.openSystemUri('https://github.com/ohenriqueeduardo/optimizer')}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 text-xs font-semibold flex items-center gap-1.5"
              >
                GitHub Oficial <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
