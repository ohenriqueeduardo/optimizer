import React from 'react';
import { Settings } from 'lucide-react';
import { SystemInfo } from '../types/ipc';
import { HqTechLogo } from './HqTechLogo';

export type TabKey =
  | 'dashboard'
  | 'updater'
  | 'installer'
  | 'uninstaller'
  | 'drivers'
  | 'overlay'
  | 'monitoring'
  | 'stability'
  | 'settings';

export interface NavItemConfig {
  key: TabKey;
  label: string;
  icon: React.ReactNode;
  alertDot?: boolean;
  dotColor?: string;
}

interface SidebarProps {
  activeTab: TabKey;
  navItems: NavItemConfig[];
  sysInfo: SystemInfo | null;
  hasAppUpdate?: boolean;
  onSelectTab: (key: TabKey) => void;
}

export function Sidebar({
  activeTab,
  navItems,
  sysInfo,
  hasAppUpdate,
  onSelectTab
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

                {item.alertDot && (
                  <span className={`nav-collapsed-dot animate-pulse ${item.dotColor || 'bg-amber-400'}`} />
                )}

                <div className="sidebar-reveal flex items-center justify-between flex-1 ml-3.5 min-w-0">
                  <span className="truncate">{item.label}</span>
                  {item.alertDot && (
                    <span
                      className={`w-2 h-2 rounded-full ml-2 shrink-0 animate-pulse ${
                        item.dotColor || 'bg-amber-400'
                      }`}
                    />
                  )}
                </div>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Footer: Configurações */}
      <div
        className="pt-3 mt-2"
        style={{ borderTop: '1px solid rgba(148, 163, 184, 0.14)' }}
      >
        <button
          type="button"
          onClick={() => onSelectTab('settings')}
          title="Configurações"
          className={`nav-item-btn ${activeTab === 'settings' ? 'active' : ''}`}
        >
          <div className="nav-icon-box">
            <Settings className="w-5 h-5" />
          </div>

          {(hasAppUpdate || (sysInfo && !sysInfo.isAdmin)) && (
            <span
              className={`nav-collapsed-dot animate-pulse ${
                hasAppUpdate ? 'bg-cyan-400' : 'bg-amber-400'
              }`}
            />
          )}

          <div className="sidebar-reveal flex items-center justify-between flex-1 ml-3.5 min-w-0">
            <span className="truncate">Configurações</span>
            {(hasAppUpdate || (sysInfo && !sysInfo.isAdmin)) && (
              <span
                className={`w-2 h-2 rounded-full ml-2 shrink-0 animate-pulse ${
                  hasAppUpdate ? 'bg-cyan-400' : 'bg-amber-400'
                }`}
              />
            )}
          </div>
        </button>
      </div>
    </aside>
  );
}
