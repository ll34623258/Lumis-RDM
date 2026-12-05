import React, { useMemo, useState } from 'react';
import { Wand2, AlertTriangle, Info, Network } from 'lucide-react';
import { ConflictInfo, RdmFixture, UniverseConfig } from '../../shared/types/rdm';
import { getActivePersonality } from '../../shared/domain/rdm';

interface DmxChannelMapViewProps {
  universes: UniverseConfig[];
  selectedUniverseId: number | 'all';
  onSelectUniverse: (id: number) => void;
  fixtures: RdmFixture[];
  conflicts: Map<string, ConflictInfo>;
  selectedFixtureId: string | null;
  showModeLocked: boolean;
  onSelectFixture: (id: string) => void;
  onMoveFixtureAddress: (fixtureId: string, newAddress: number) => void;
  onAutoPatchUniverse: (universeId: number) => void;
}

export const DmxChannelMapView: React.FC<DmxChannelMapViewProps> = ({
  universes,
  selectedUniverseId,
  onSelectUniverse,
  fixtures,
  conflicts,
  selectedFixtureId,
  showModeLocked,
  onSelectFixture,
  onMoveFixtureAddress,
  onAutoPatchUniverse,
}) => {
  const requestedUniverseId = selectedUniverseId === 'all' ? universes[0]?.id : selectedUniverseId;
  const activeUniverse = universes.find((u) => u.id === requestedUniverseId) ?? universes[0];
  const activeUniverseId = activeUniverse?.id ?? 0;
  const [hoveredChannel, setHoveredChannel] = useState<number | null>(null);

  const universeFixtures = useMemo(
    () =>
      fixtures
        .filter((f) => f.universeId === activeUniverseId)
        .sort((a, b) => a.dmxAddress - b.dmxAddress),
    [fixtures, activeUniverseId]
  );

  // Map each channel 1..512 -> occupying fixtures
  const channelMap = useMemo(() => {
    const map = new Map<number, RdmFixture[]>();
    for (let ch = 1; ch <= 512; ch++) {
      map.set(ch, []);
    }
    universeFixtures.forEach((f) => {
      const chCount = getActivePersonality(f).channels;
      for (let ch = f.dmxAddress; ch < f.dmxAddress + chCount; ch++) {
        if (ch >= 1 && ch <= 512) {
          map.get(ch)!.push(f);
        }
      }
    });
    return map;
  }, [universeFixtures]);

  const conflictFixtures = universeFixtures.filter((f) => conflicts.has(f.id));
  const selectedFixture = fixtures.find((f) => f.id === selectedFixtureId) || null;
  const hoveredOccupants = hoveredChannel ? channelMap.get(hoveredChannel) || [] : [];

  const occupiedCount = useMemo(() => {
    let count = 0;
    channelMap.forEach((list) => {
      if (list.length > 0) count++;
    });
    return count;
  }, [channelMap]);

  if (!activeUniverse) {
    return (
      <div className="flex-1 flex flex-col min-w-0 bg-[#090B10] items-center justify-center p-6">
        <div className="w-12 h-12 rounded-lg border border-[#222938] bg-[#131823] flex items-center justify-center text-slate-400 mb-4">
          <Network className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-semibold text-slate-200">暂无 Art-Net 域</h3>
        <p className="mt-2 text-xs text-slate-400 max-w-[320px] text-center leading-relaxed">
          当前网络中尚未发现带输出端口的 Art-Net 节点。请确认控制主机与网关处于同一网段，然后点击顶部「扫描设备」重新发现。
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#090B10] overflow-y-auto">
      {/* Header Toolbar */}
      <div className="p-4 border-b border-[#222938] bg-[#0B0E15] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#11151E] border border-[#222938] rounded-md">
            {universes.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => onSelectUniverse(u.id)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  u.id === activeUniverseId
                    ? 'bg-[#1D2434] text-amber-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                U{u.id} · {u.name.split(' ')[0]}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-400 font-mono tabular-nums">
            已用 {occupiedCount} / 512 ch ({Math.round((occupiedCount / 512) * 100)}%)
          </div>
        </div>

        <div className="flex items-center gap-2">
          {conflictFixtures.length > 0 && !showModeLocked && (
            <button
              type="button"
              onClick={() => onAutoPatchUniverse(activeUniverseId)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-rose-500 text-white hover:bg-rose-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>一键顺延解决 U{activeUniverseId} 冲突</span>
            </button>
          )}
        </div>
      </div>

      {universeFixtures.length === 0 && (
        <div className="mx-4 mt-4 px-3 py-2.5 rounded-md border border-[#263042] bg-[#11151E] flex items-start gap-2 text-xs text-slate-400">
          <Info className="w-3.5 h-3.5 text-amber-400 mt-0.5 shrink-0" />
          <span>
            该 DMX 域尚未发现 RDM 设备。请确认灯具已接入网关并上电，然后点击顶部「扫描设备」重新发现。
          </span>
        </div>
      )}

      {/* Live Hover & Action Guidance Strip */}
      <div className="px-4 py-2.5 border-b border-[#1A202C] bg-[#0A0D13] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-300 min-h-[20px]">
          {hoveredChannel !== null ? (
            <>
              <span className="font-mono font-semibold text-amber-300 tabular-nums">
                CH {String(hoveredChannel).padStart(3, '0')}
              </span>
              <span className="text-slate-600">·</span>
              {hoveredOccupants.length === 0 ? (
                <span className="text-slate-400">
                  空闲通道
                  {selectedFixture && selectedFixture.universeId === activeUniverseId && !showModeLocked
                    ? `（点击可将「${selectedFixture.label}」起始地址移至 ${String(hoveredChannel).padStart(3, '0')}）`
                    : ''}
                </span>
              ) : hoveredOccupants.length === 1 ? (
                <span>
                  {hoveredOccupants[0].label} — 第{' '}
                  <span className="font-mono tabular-nums">
                    {hoveredChannel - hoveredOccupants[0].dmxAddress + 1}
                  </span>{' '}
                  / {getActivePersonality(hoveredOccupants[0]).channels} 通道
                </span>
              ) : (
                <span className="text-rose-400 font-medium inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  地址重叠：{hoveredOccupants.map((o) => o.label).join(' 与 ')}
                </span>
              )}
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-slate-400">
              <Info className="w-3.5 h-3.5 text-slate-500" />
              <span>
                {activeUniverse.protocol} ({activeUniverse.nodeIp}) · 点击已占用的通道块选中灯具；选中灯具后点击空白通道可直接重设起始地址
              </span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-400 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-500/40 border border-amber-400" />
            <span>已占用</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500/50 border border-rose-400" />
            <span>重叠冲突</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#121620] border border-[#222938]" />
            <span>空闲</span>
          </span>
        </div>
      </div>

      {/* 512 Channel Grid */}
      <div className="p-4 space-y-5">
        <div
          className="grid gap-1 select-none"
          style={{
            gridTemplateColumns: 'repeat(auto-fill, minmax(34px, 1fr))',
          }}
        >
          {Array.from({ length: 512 }, (_, idx) => {
            const ch = idx + 1;
            const occupants = channelMap.get(ch) || [];
            const isConflict = occupants.length > 1;
            const primary = occupants[0];
            const isStart = occupants.some((o) => o.dmxAddress === ch);
            const isSelected = primary && occupants.some((o) => o.id === selectedFixtureId);

            return (
              <button
                key={ch}
                type="button"
                onMouseEnter={() => setHoveredChannel(ch)}
                onMouseLeave={() => setHoveredChannel(null)}
                onClick={() => {
                  if (primary) {
                    const target =
                      occupants.find((o) => o.id === selectedFixtureId) || primary;
                    onSelectFixture(target.id);
                  } else if (
                    selectedFixture &&
                    selectedFixture.universeId === activeUniverseId &&
                    !showModeLocked
                  ) {
                    onMoveFixtureAddress(selectedFixture.id, ch);
                  }
                }}
                style={
                  primary && !isConflict
                    ? {
                        backgroundColor: `${primary.accentHex}24`,
                        borderColor: isSelected ? '#F59E0B' : `${primary.accentHex}70`,
                      }
                    : undefined
                }
                className={`h-8 rounded-sm border text-[10px] font-mono tabular-nums flex flex-col items-center justify-center leading-none transition-transform focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400 ${
                  isConflict
                    ? 'bg-rose-500/35 border-rose-400 text-rose-100 font-semibold'
                    : primary
                    ? isSelected
                      ? 'text-white ring-1 ring-amber-400'
                      : 'text-slate-100 hover:brightness-125'
                    : 'bg-[#10141D] border-[#1D2332] text-slate-600 hover:border-slate-500 hover:text-slate-300'
                }`}
              >
                <span>{String(ch).padStart(3, '0')}</span>
                {isStart && (
                  <span className="w-1 h-1 rounded-full bg-white/80 mt-0.5" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        {/* Universe Fixture Strip Legend */}
        <div className="border-t border-[#222938] pt-4">
          <h3 className="text-xs font-semibold text-slate-300 mb-3">
            U{activeUniverseId} 已配接灯具清单 ({universeFixtures.length} 台)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {universeFixtures.map((f) => {
              const ch = getActivePersonality(f).channels;
              const end = f.dmxAddress + ch - 1;
              const hasConflict = conflicts.has(f.id);
              const isSelected = f.id === selectedFixtureId;

              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onSelectFixture(f.id)}
                  className={`p-3 rounded-md border text-left transition-colors ${
                    isSelected
                      ? 'bg-[#171E2E] border-amber-500/60'
                      : hasConflict
                      ? 'bg-rose-950/20 border-rose-500/40 hover:border-rose-400'
                      : 'bg-[#11151E] border-[#222938] hover:border-[#333D54]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100 truncate">
                      {f.label}
                    </span>
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${
                        hasConflict ? 'text-rose-400' : 'text-amber-300'
                      }`}
                    >
                      {String(f.dmxAddress).padStart(3, '0')}–{String(end).padStart(3, '0')}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="truncate">
                      {f.manufacturer} · {f.model}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">{ch}ch</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
