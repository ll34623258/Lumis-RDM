import React from 'react';
import { Radar, Loader2 } from 'lucide-react';
import { ConsoleView } from '../../shared/types/rdm';
import logoUrl from '../assets/logo.svg';

interface TopBarProps {
  activeView: ConsoleView;
  onChangeView: (view: ConsoleView) => void;
  onScanDiscovery: () => void;
  isScanning: boolean;
  showModeLocked: boolean;
}

const NAV_ITEMS: { id: ConsoleView; label: string }[] = [
  { id: 'devices', label: '设备列表' },
  { id: 'dmx512', label: '512 通道图' },
  { id: 'topology', label: '拓扑视图' },
  { id: 'artnet', label: 'Art-Net 管理' },
  { id: 'diagnostics', label: '健康巡检' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onChangeView,
  onScanDiscovery,
  isScanning,
  showModeLocked,
}) => {
  return (
    <header className="h-14 border-b border-[#222938] bg-[#0D1017] px-6 flex items-center justify-between gap-8 shrink-0">
      {/* Zone 1: Single text element wordmark */}
      <button
        type="button"
        onClick={() => onChangeView('devices')}
        className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 hover:text-amber-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded"
      >
        <img
          src={logoUrl}
          alt=""
          aria-hidden="true"
          className="w-8 h-8 rounded-[10px] shrink-0"
        />
        <span>Lumis RDM</span>
      </button>

      {/* Zone 2: Clean single-line navigation links */}
      <nav aria-label="主工作区导航" className="flex items-center gap-6 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeView(item.id)}
              className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded ${
                isActive ? 'text-amber-400' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-400"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary CTA */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onScanDiscovery}
          disabled={isScanning || showModeLocked}
          title={showModeLocked ? '演出锁定模式下已暂停主动扫描' : '执行 RDM 全网增量发现 (TOD)'}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          {isScanning ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>正在发现设备</span>
            </>
          ) : (
            <>
              <Radar className="w-3.5 h-3.5" />
              <span>扫描发现设备</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
