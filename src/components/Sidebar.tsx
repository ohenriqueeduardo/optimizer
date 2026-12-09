import React from 'react';
import { RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { SystemInfo } from '../types/ipc';
import { HqTechLogo } from './HqTechLogo';

export type TabKey = 'dashboard' | 'updater' | 'installer' | 'uninstaller' | 'drivers' | 'overlay' | 'stress';

export interface NavItemConfig {
  key: TabKey;
  label: string;
  icon: React.ReactNode;
  badge?: string | number;
  badgeColor?: string;
  alertDot?: boolean;
}

interface SidebarProps {
  activeTab: TabKey;
  navItems: NavItemConfig[];
  sysInfo: SystemInfo | null;
  checkingAppUpdate: boolean;
  appUpdateStatusText: string | null;
  onSelectTab: (key: TabKey) => void;
  onCheckAppUpdate: () => void;
  onRelaunchAdmin: () => void;
}

export function Sidebar({
  activeTab,
  navItems,
  sysInfo,
  checkingAppUpdate,
  appUpdateStatusText,
  onSelectTab,
  onCheckAppUpdate,
  onRelaunchAdmin
}: SidebarProps) {
  return (
    <aside className="hover-sidebar">
      <div>
        {/* Brand Logo */}
        <div className="flex items-center px-1 pb-4 mb-4 border-b border-slate-800/80" style={{ minHeight: '60px' }}>
          <div className="sidebar-logo-compact rounded-2xl bg-slate-900/90 border border-cyan-500/30 flex items-center justify-center shrink-0 shadow-lg" style={{ height: '44px' }}>
            <HqTechLogo compact height={28} />
          </div>
          <div className="sidebar-logo-full flex items-center shrink-0">
            <HqTechLogo height={34} />
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="space-y-2">
          {navItems.map((item) => {
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectTab(item.key)}
                title={item.label}
                className={`nav-item-btn ${isActive ? 'active' : ''}`}
              >
                <div className="nav-icon-box">{item.icon}</div>

                {item.alertDot && <span className="nav-collapsed-dot bg-amber-400 animate-pulse" />}

                <div className="sidebar-reveal flex items-center justify-between flex-1 ml-3.5 min-w-0">
                  <span className="truncate">{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full ml-2 font-semibold ${
                        item.badgeColor || 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Footer Controls */}
      <div className="space-y-2.5 pt-4 border-t border-slate-800/80">
        <button
          type="button"
          onClick={onCheckAppUpdate}
          disabled={checkingAppUpdate}
          title="Procurar atualizações do HQ Tech Control Center"
          className="w-full h-11 rounded-xl bg-slate-900/90 border border-slate-800 px-3 flex items-center justify-between hover:border-cyan-500/40"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="nav-icon-box">
              <RefreshCw className={`w-5 h-5 text-cyan-400 ${checkingAppUpdate ? 'animate-spin' : ''}`} />
            </div>
            <div className="sidebar-reveal text-left min-w-0">
              <div className="text-xs font-semibold text-slate-200 truncate">
                {checkingAppUpdate ? 'Verificando App...' : 'Atualizar HQ Tech'}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {appUpdateStatusText || 'Procurar nova versão'}
              </div>
            </div>
          </div>
        </button>

        {sysInfo && (
          <button
            type="button"
            onClick={() => {
              if (!sysInfo.isAdmin) onRelaunchAdmin();
            }}
            title={
              sysInfo.isAdmin
                ? 'Executando com Privilégios de Administrador'
                : 'Clique para Reiniciar como Administrador'
            }
            className={`w-full h-11 rounded-xl border px-3 flex items-center justify-between ${
              sysInfo.isAdmin
                ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                : 'bg-amber-950/40 border-amber-500/40 text-amber-300 hover:bg-amber-500/20'
            }`}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="nav-icon-box">
                {sysInfo.isAdmin ? (
                  <ShieldCheck className="w-5 h-5 text-cyan-400" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-amber-400" />
                )}
              </div>
              <div className="sidebar-reveal text-left min-w-0">
                <div className="text-xs font-semibold truncate">
                  {sysInfo.isAdmin ? 'Administrador Ativo' : 'Sem Privilégio Admin'}
                </div>
                <div className="text-[10px] opacity-80 truncate">
                  {sysInfo.isAdmin ? 'Acesso total ao sistema' : 'Clique para elevar privilégio'}
                </div>
              </div>
            </div>
          </button>
        )}
      </div>
    </aside>
  );
}
