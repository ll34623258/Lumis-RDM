import React from 'react';
import { Lock, Unlock, Radio, AlertTriangle } from 'lucide-react';
import { ConflictInfo, RdmFixture, UniverseConfig } from '../../shared/types/rdm';
import { getActivePersonality, isThermalWarning } from '../../shared/domain/rdm';

interface UniverseSidebarProps {
  universes: UniverseConfig[];
  selectedUniverseId: number | 'all';
  onSelectUniverse: (id: number | 'all') => void;
  fixtures: RdmFixture[];
  conflicts: Map<string, ConflictInfo>;
  showModeLocked: boolean;
  onToggleShowMode: () => void;
}

export const UniverseSidebar: React.FC<UniverseSidebarProps> = ({
  universes,
  selectedUniverseId,
  onSelectUniverse,
  fixtures,
  conflicts,
  showModeLocked,
  onToggleShowMode,
}) => {
  const activeFixtures =
    selectedUniverseId === 'all'
      ? fixtures
      : fixtures.filter((f) => f.universeId === selectedUniverseId);

  const onlineCount = activeFixtures.filter((f) => f.online).length;
  const issueCount = activeFixtures.filter(
    (f) => !f.online || conflicts.has(f.id) || isThermalWarning(f)
  ).length;

  const currentUniverse =
    selectedUniverseId === 'all'
      ? null
      : universes.find((u) => u.id === selectedUniverseId) || null;

  const usedChannels = React.useMemo(() => {
    if (selectedUniverseId === 'all') {
      return activeFixtures.reduce((acc, f) => acc + getActivePersonality(f).channels, 0);
    }
    const occupied = new Set<number>();
    activeFixtures.forEach((f) => {
      const ch = getActivePersonality(f).channels;
      for (let i = f.dmxAddress; i < Math.min(513, f.dmxAddress + ch); i++) {
        if (i >= 1) occupied.add(i);
      }
    });
    return occupied.size;
  }, [activeFixtures, selectedUniverseId]);

  const totalCapacity = selectedUniverseId === 'all' ? universes.length * 512 : 512;

  return (
    <aside className="w-full lg:w-64 border-b lg:border-b-0 lg:border-r border-[#222938] bg-[#0C0F16] flex flex-col justify-between shrink-0">
      <div className="p-4 space-y-6">
        {/* Show Mode Lock Control */}
        <div className="border border-[#222938] bg-[#11151E] rounded-lg p-3.5">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-semibold text-slate-200">演出锁定模式</span>
            <button
              type="button"
              onClick={onToggleShowMode}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                showModeLocked
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'bg-[#1A202E] text-slate-300 border border-[#2A3346] hover:text-white'
              }`}
            >
              {showModeLocked ? (
                <>
                  <Lock className="w-3 h-3" />
                  <span>已锁定</span>
                </>
              ) : (
                <>
                  <Unlock className="w-3 h-3" />
                  <span>调试中</span>
                </>
              )}
            </button>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            {showModeLocked
              ? '已暂停后台周期性 RDM 轮询并锁定地址写入，保障 DMX 帧率稳定。'
              : '允许双向读写 DMX 地址、模式与传感器轮询。'}
          </p>
        </div>

        {/* Universe Navigation */}
        <div>
          <div className="flex items-center justify-between px-1 mb-2">
            <h2 className="text-xs font-medium text-slate-400">DMX 域与网络节点</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {universes.length} 域
            </span>
          </div>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => onSelectUniverse('all')}
              className={`w-full text-left px-3 py-2.5 rounded-md transition-colors border ${
                selectedUniverseId === 'all'
                  ? 'bg-[#171D2B] border-amber-500/40 text-slate-50'
                  : 'border-transparent text-slate-400 hover:bg-[#131823] hover:text-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium truncate">全部 DMX 域</span>
                <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                  {fixtures.length} 台
                </span>
              </div>
              <div className="mt-0.5 text-xs text-slate-500">全剧场统一视图</div>
            </button>

            {universes.map((u) => {
              const uFixtures = fixtures.filter((f) => f.universeId === u.id);
              const uAlerts = uFixtures.filter(
                (f) => !f.online || conflicts.has(f.id) || isThermalWarning(f)
              ).length;
              const isSelected = selectedUniverseId === u.id;

              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => onSelectUniverse(u.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-md transition-colors border ${
                    isSelected
                      ? 'bg-[#171D2B] border-amber-500/40 text-slate-50'
                      : 'border-transparent text-slate-400 hover:bg-[#131823] hover:text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium truncate">
                      U{u.id} · {u.name}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                      {uFixtures.length}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono truncate">
                      {u.protocol} · {u.nodeIp}
                    </span>
                    {uAlerts > 0 && (
                      <span className="inline-flex items-center gap-1 text-amber-400 font-mono tabular-nums shrink-0">
                        <AlertTriangle className="w-3 h-3" />
                        {uAlerts}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Universe Summary */}
      <div className="p-4 border-t border-[#222938] bg-[#0A0D13] space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400">当前在线设备</span>
          <span className="font-mono tabular-nums text-slate-100 font-medium">
            {onlineCount} / {activeFixtures.length}
          </span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400">通道占用</span>
          <span className="font-mono tabular-nums text-slate-100 font-medium">
            {usedChannels} / {totalCapacity} ch
          </span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400">待处理告警</span>
          <span
            className={`font-mono tabular-nums font-medium ${
              issueCount > 0 ? 'text-amber-400' : 'text-emerald-400'
            }`}
          >
            {issueCount > 0 ? `${issueCount} 项异常` : '全部正常'}
          </span>
        </div>
        {currentUniverse && (
          <div className="pt-2 border-t border-[#1D2330] flex items-center justify-between text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Radio className="w-3 h-3 text-emerald-400" />
              <span>DMX 刷新率</span>
            </span>
            <span className="font-mono tabular-nums text-slate-300">
              {currentUniverse.refreshRateHz.toFixed(1)} Hz
            </span>
          </div>
        )}
      </div>
    </aside>
  );
};
