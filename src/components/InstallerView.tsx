import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  CheckCircle2,
  Code2,
  Download,
  Eye,
  Film,
  Gamepad2,
  Layers,
  PackageCheck,
  ShieldCheck,
  X
} from 'lucide-react';
import { APP_BUNDLES, AppBundlePreset, INSTALLABLE_APPS } from '../data/catalog';
import { InstallAppItem } from '../types/ipc';
import { StandardizedAppIcon } from './AppIconVisual';

interface InstallerViewProps {
  selectedIds: string[];
  isExecuting: boolean;
  onToggleId: (id: string) => void;
  onSelectIds: (ids: string[]) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  onInstallSelected: () => void;
}

function getBundleIcon(id: string): React.ReactNode {
  switch (id) {
    case 'basico':
      return <PackageCheck className="w-4 h-4" />;
    case 'seguranca_rede':
      return <ShieldCheck className="w-4 h-4" />;
    case 'gamer':
      return <Gamepad2 className="w-4 h-4" />;
    case 'dev':
      return <Code2 className="w-4 h-4" />;
    case 'office':
      return <Briefcase className="w-4 h-4" />;
    case 'midia':
      return <Film className="w-4 h-4" />;
    default:
      return <Layers className="w-4 h-4" />;
  }
}

const CUSTOM_ICON_URLS: Record<string, string[]> = {
  whatsapp: [
    'https://static.whatsapp.net/rsrc.php/v3/yz/r/ujTY9i_Jhs1.png',
    'https://icons.duckduckgo.com/ip3/whatsapp.com.ico'
  ]
};

function getAppIconCandidates(app: InstallAppItem): string[] {
  const custom = CUSTOM_ICON_URLS[app.id] || [];
  try {
    const hostname = new URL(app.fallbackUrl).hostname.replace(/^www\./, '');
    if (!hostname) return custom;
    return [
      ...custom,
      `https://www.google.com/s2/favicons?domain=${hostname}&sz=128`,
      `https://icons.duckduckgo.com/ip3/${hostname}.ico`
    ];
  } catch {
    return custom;
  }
}

function BundleAppIcon({ app, size = 'md' }: { app: InstallAppItem; size?: 'xs' | 'sm' | 'md' }) {
  const candidates = useMemo(() => getAppIconCandidates(app), [app]);
  return (
    <StandardizedAppIcon
      name={app.name}
      identifier={app.wingetId || app.id}
      srcs={candidates}
      size={size}
    />
  );
}

export function InstallerView({
  selectedIds,
  isExecuting,
  onToggleId,
  onSelectIds,
  onClearAll,
  onInstallSelected
}: InstallerViewProps) {
  const [inspectingBundle, setInspectingBundle] = useState<AppBundlePreset | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selectedBundleIds, setSelectedBundleIds] = useState<string[]>([]);

  const appById = useMemo(() => {
    const map = new Map<string, InstallAppItem>();
    for (const app of INSTALLABLE_APPS) {
      map.set(app.id, app);
    }
    return map;
  }, []);

  function handleToggleBundle(bundle: AppBundlePreset) {
    const isBundleSelected = selectedBundleIds.includes(bundle.id);
    const nextBundles = isBundleSelected
      ? selectedBundleIds.filter((id) => id !== bundle.id)
      : [...selectedBundleIds, bundle.id];
    setSelectedBundleIds(nextBundles);

    if (isBundleSelected) {
      // Keep apps that still belong to other selected bundles
      const keepFromOtherBundles = new Set<string>();
      for (const b of APP_BUNDLES) {
        if (nextBundles.includes(b.id)) {
          b.appIds.forEach((id) => keepFromOtherBundles.add(id));
        }
      }
      onSelectIds(selectedIds.filter((id) => !bundle.appIds.includes(id) || keepFromOtherBundles.has(id)));
    } else {
      const merged = Array.from(new Set([...selectedIds, ...bundle.appIds]));
      onSelectIds(merged);
    }
  }

  function handleClearSelection() {
    setSelectedBundleIds([]);
    onClearAll();
  }

  const inspectingApps = useMemo(() => {
    if (!inspectingBundle) return [];
    return inspectingBundle.appIds
      .map((id) => appById.get(id))
      .filter((item): item is InstallAppItem => Boolean(item));
  }, [inspectingBundle, appById]);

  const inspectingBundleAllSelected = useMemo(() => {
    if (!inspectingBundle) return false;
    return inspectingBundle.appIds.every((id) => selectedIds.includes(id));
  }, [inspectingBundle, selectedIds]);

  // Only apps from explicitly selected bundles (plus any individually selected app)
  const reviewApps = useMemo(() => {
    const candidateIds = new Set<string>(selectedIds);
    for (const bundle of APP_BUNDLES) {
      if (selectedBundleIds.includes(bundle.id)) {
        bundle.appIds.forEach((id) => candidateIds.add(id));
      }
    }
    return Array.from(candidateIds)
      .map((id) => appById.get(id))
      .filter((item): item is InstallAppItem => Boolean(item));
  }, [selectedIds, selectedBundleIds, appById]);

  return (
    <div className="h-full flex flex-col gap-4 tab-page" style={{ minHeight: 0 }}>
      {/* Header Card */}
      <div className="glass-card p-5 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2.5 font-display">
            <Download className="w-5 h-5 text-cyan-400" />
            Instalador de Programas
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Selecione os pacotes desejados e revise os aplicativos antes de iniciar a instalação silenciosa via Winget.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleClearSelection}
            disabled={isExecuting || selectedIds.length === 0}
            className="px-3.5 py-2.5 rounded-xl border border-slate-700/80 hover:bg-slate-800/60 text-slate-300 text-xs font-semibold"
          >
            Limpar Seleção
          </button>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={isExecuting || selectedIds.length === 0}
            className="px-4 py-2.5 rounded-xl btn-cyan-gradient font-bold text-xs flex items-center gap-2 shadow-lg"
          >
            <Download className="w-4 h-4" />
            Instalar Selecionados ({selectedIds.length})
          </button>
        </div>
      </div>

      {/* Package Cards Grid */}
      <div
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 flex-1 overflow-y-auto pr-1 items-stretch"
        style={{ minHeight: 0, gridAutoRows: '1fr' }}
      >
        {APP_BUNDLES.map((bundle) => {
          const bundleApps = bundle.appIds
            .map((id) => appById.get(id))
            .filter((item): item is InstallAppItem => Boolean(item));
          const isBundleActive = selectedBundleIds.includes(bundle.id);
          const matchedCount = isBundleActive
            ? bundle.appIds.filter((id) => selectedIds.includes(id)).length
            : 0;
          const allSelected = isBundleActive && matchedCount === bundle.appIds.length;
          const previewApps = bundleApps.slice(0, 5);
          const remainingCount = Math.max(0, bundleApps.length - previewApps.length);

          return (
            <div
              key={bundle.id}
              onClick={() => {
                if (!isExecuting) handleToggleBundle(bundle);
              }}
              className={`glass-card glass-card-interactive flex flex-col justify-between overflow-hidden min-w-0 ${
                isBundleActive ? 'glass-card-selected' : ''
              }`}
            >
              {/* Header Band */}
              <div
                className="px-4 py-3 flex items-center justify-between gap-2 border-b"
                style={{
                  backgroundColor: 'rgba(11, 15, 22, 0.72)',
                  borderColor: 'rgba(148, 163, 184, 0.12)'
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                      isBundleActive
                        ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                        : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'
                    }`}
                  >
                    {getBundleIcon(bundle.id)}
                  </div>
                  <div className="min-w-0">
                    <span className="text-sm font-bold text-white truncate block">{bundle.name}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-900/80 text-cyan-300 border border-slate-700/60 font-semibold">
                    {bundle.tag}
                  </span>
                  <span
                    className={`text-[11px] font-mono font-bold tabular-nums px-2 py-0.5 rounded-full border ${
                      isBundleActive
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                        : 'bg-slate-950/70 text-slate-400 border-slate-800'
                    }`}
                  >
                    {isBundleActive ? `${matchedCount}/${bundleApps.length}` : `${bundleApps.length} apps`}
                  </span>
                </div>
              </div>

              {/* Body */}
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-3">
                  <p className="text-xs text-slate-300 leading-relaxed">{bundle.description}</p>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {previewApps.map((app) => (
                      <span
                        key={app.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono text-slate-300"
                        style={{
                          width: 'fit-content',
                          backgroundColor: 'rgba(15, 23, 42, 0.7)',
                          border: '1px solid rgba(148, 163, 184, 0.16)'
                        }}
                      >
                        <BundleAppIcon app={app} size="xs" />
                        <span>{app.name}</span>
                      </span>
                    ))}
                    {remainingCount > 0 && (
                      <span className="text-[11px] font-mono text-cyan-300 px-1.5">
                        +{remainingCount} mais
                      </span>
                    )}
                  </div>
                </div>

                {/* Card Actions */}
                <div className="grid grid-cols-2 gap-2.5 pt-3 mt-1 border-t border-slate-800/80 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectingBundle(bundle);
                    }}
                    className="w-full py-2 px-3 rounded-xl border border-slate-700/80 hover:bg-slate-800/60 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span className="truncate">Ver Apps ({bundleApps.length})</span>
                  </button>

                  <button
                    type="button"
                    disabled={isExecuting}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleBundle(bundle);
                    }}
                    className={`w-full py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border ${
                      isBundleActive
                        ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                        : 'bg-cyan-500/10 hover:bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                    }`}
                  >
                    {isBundleActive ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {allSelected ? 'Selecionado' : `Selecionado (${matchedCount})`}
                        </span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Selecionar Pacote</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal 1: Ver / Selecionar aplicativos de um pacote */}
      {inspectingBundle && (
        <div className="modal-backdrop" onClick={() => setInspectingBundle(null)}>
          <div
            className="glass-card modal-panel p-6 w-full flex flex-col gap-4"
            style={{ maxWidth: '640px', maxHeight: '82vh' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300 shrink-0">
                  {getBundleIcon(inspectingBundle.id)}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-white font-display truncate">
                      {inspectingBundle.name}
                    </h3>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-semibold">
                      {inspectingApps.length} aplicativos
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Marque ou desmarque os aplicativos que deseja instalar deste pacote.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setInspectingBundle(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 shrink-0"
                aria-label="Fechar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="instrument-well p-2 flex-1 overflow-y-auto space-y-1.5" style={{ minHeight: 0 }}>
              {inspectingApps.map((app) => {
                const checked = selectedIds.includes(app.id);
                return (
                  <div
                    key={app.id}
                    onClick={() => onToggleId(app.id)}
                    className={`p-3 rounded-xl border flex items-center gap-3 cursor-pointer transition ${
                      checked
                        ? 'bg-cyan-500/10 border-cyan-500/35'
                        : 'bg-slate-900/60 border-slate-800/80 hover:bg-slate-800/50'
                    }`}
                  >
                    <div
                      className="w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors"
                      style={{
                        backgroundColor: checked ? '#00E1FF' : 'transparent',
                        borderColor: checked ? '#00E1FF' : 'rgba(148, 163, 184, 0.45)',
                        color: '#07090D'
                      }}
                    >
                      {checked && <Check className="w-3 h-3" strokeWidth={3} />}
                    </div>

                    <BundleAppIcon app={app} />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white truncate">{app.name}</span>
                        <span className="text-[10px] font-mono text-cyan-400 shrink-0">
                          {app.wingetId || 'Instalador Oficial'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">{app.description}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2.5 shrink-0 pt-1">
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => handleToggleBundle(inspectingBundle)}
                className="px-3.5 py-2 rounded-xl border border-cyan-500/40 hover:bg-cyan-500/10 text-cyan-300 text-xs font-semibold"
              >
                {inspectingBundleAllSelected ? 'Desmarcar Todos do Pacote' : 'Marcar Todos do Pacote'}
              </button>

              <button
                type="button"
                onClick={() => setInspectingBundle(null)}
                className="px-4 py-2 rounded-xl btn-cyan-gradient text-xs font-bold"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Revisão e seleção final ao clicar em Instalar Selecionados */}
      {confirmOpen && (
        <div className="modal-backdrop" onClick={() => setConfirmOpen(false)}>
          <div
            className="glass-card modal-panel p-6 w-full flex flex-col gap-4"
            style={{ maxWidth: '680px', maxHeight: '84vh' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base font-bold text-white font-display flex items-center gap-2">
                  <Download className="w-4 h-4 text-cyan-400" />
                  Selecionar Aplicativos para Instalação ({selectedIds.length})
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Desmarque qualquer programa que você não queira instalar antes de iniciar.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 shrink-0"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between text-xs shrink-0 px-1">
              <span className="text-slate-300 font-semibold">
                {selectedIds.length} de {reviewApps.length} aplicativo(s) marcado(s)
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onSelectIds(reviewApps.map((a) => a.id))}
                  className="text-cyan-400 hover:underline font-semibold"
                >
                  Marcar Todos
                </button>
                <span className="text-slate-600">•</span>
                <button
                  type="button"
                  onClick={onClearAll}
                  className="text-slate-400 hover:underline"
                >
                  Desmarcar Todos
                </button>
              </div>
            </div>

            <div className="instrument-well p-2 flex-1 overflow-y-auto space-y-1.5" style={{ minHeight: 0 }}>
              {reviewApps.map((app) => {
                const checked = selectedIds.includes(app.id);
                return (
                  <div
                    key={app.id}
                    onClick={() => onToggleId(app.id)}
                    className={`p-3 rounded-xl border flex items-center gap-3 cursor-pointer transition ${
                      checked
                        ? 'bg-cyan-500/10 border-cyan-500/35'
                        : 'bg-slate-900/60 border-slate-800/80 hover:bg-slate-800/50'
                    }`}
                  >
                    <div
                      className="w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors"
                      style={{
                        backgroundColor: checked ? '#00E1FF' : 'transparent',
                        borderColor: checked ? '#00E1FF' : 'rgba(148, 163, 184, 0.45)',
                        color: '#07090D'
                      }}
                    >
                      {checked && <Check className="w-3 h-3" strokeWidth={3} />}
                    </div>

                    <BundleAppIcon app={app} />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white truncate">{app.name}</span>
                        <span className="text-[10px] font-mono text-cyan-400 shrink-0">
                          {app.wingetId || 'Instalador Oficial'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">{app.description}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2.5 shrink-0 pt-1">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-700/80 hover:bg-slate-800/60 text-slate-300 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isExecuting || selectedIds.length === 0}
                onClick={() => {
                  setConfirmOpen(false);
                  onInstallSelected();
                }}
                className="px-5 py-2 rounded-xl btn-cyan-gradient text-xs font-bold flex items-center gap-2 shadow-lg"
              >
                <Download className="w-4 h-4" />
                Instalar Agora ({selectedIds.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
