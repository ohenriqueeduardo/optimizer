import React from 'react';
import { Eye, ShieldAlert, ShieldCheck, Zap } from 'lucide-react';
import { SystemInfo } from '../types/ipc';

export type TabKey = 'dashboard' | 'weekly' | 'deep' | 'updater' | 'installer' | 'drivers';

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
  simulateMode: boolean;
  onSelectTab: (key: TabKey) => void;
  onToggleSimulate: () => void;
  onRelaunchAdmin: () => void;
}

export function Sidebar({
  activeTab,
  navItems,
  sysInfo,
  simulateMode,
  onSelectTab,
  onToggleSimulate,
  onRelaunchAdmin
}: SidebarProps) {
  return (
    <aside className="hover-sidebar">
      <div>
        {/* Brand Logo */}
        <div className="flex items-center gap-3.5 px-1 pb-4 mb-4 border-b border-slate-800/80">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shrink-0 shadow-lg">
            <Zap className="w-6 h-6 text-white" />
          </div>
          <div className="sidebar-reveal min-w-0">
            <h1 className="font-bold text-base tracking-tight text-white truncate">MW Control Center</h1>
            <p className="text-xs text-cyan-400 font-medium truncate">Windows 11 Optimizer Suite</p>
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
          onClick={onToggleSimulate}
          title="Alternar Modo Simulação (Testar sem alterar registro)"
          className="w-full h-11 rounded-xl bg-slate-900/90 border border-slate-800 px-3 flex items-center justify-between hover:border-cyan-500/40"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="nav-icon-box">
              <Eye className={`w-5 h-5 ${simulateMode ? 'text-cyan-400' : 'text-slate-400'}`} />
            </div>
            <div className="sidebar-reveal text-left min-w-0">
              <div className="text-xs font-semibold text-slate-200 truncate">
                {simulateMode ? 'Simulação Ativa' : 'Modo Simulação'}
              </div>
              <div className="text-[10px] text-slate-400 truncate">Testar sem alterar sistema</div>
            </div>
          </div>

          <div className="sidebar-reveal shrink-0">
            <div
              className={`w-9 h-5 rounded-full p-0.5 transition-colors ${
                simulateMode ? 'bg-cyan-500' : 'bg-slate-700'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  simulateMode ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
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
                ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-950/40 border-amber-500/40 text-amber-300 hover:bg-amber-500/20'
            }`}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="nav-icon-box">
                {sysInfo.isAdmin ? (
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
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
