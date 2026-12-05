import React from 'react';
import { Network, Cpu, GitBranch, Lightbulb, AlertTriangle, XCircle } from 'lucide-react';
import { ConflictInfo, RdmFixture, UniverseConfig } from '../../shared/types/rdm';
import { getActivePersonality, isThermalWarning } from '../../shared/domain/rdm';

interface TopologyViewProps {
  universes: UniverseConfig[];
  selectedUniverseId: number | 'all';
  onSelectUniverse: (id: number) => void;
  fixtures: RdmFixture[];
  conflicts: Map<string, ConflictInfo>;
  selectedFixtureId: string | null;
  onSelectFixture: (id: string) => void;
  controllerIp: string;
}

export const TopologyView: React.FC<TopologyViewProps> = ({
  universes,
  selectedUniverseId,
  onSelectUniverse,
  fixtures,
  conflicts,
  selectedFixtureId,
  onSelectFixture,
  controllerIp,
}) => {
  const requestedUniverseId = selectedUniverseId === 'all' ? universes[0]?.id : selectedUniverseId;
  const activeUniverse = universes.find((u) => u.id === requestedUniverseId) ?? universes[0];
  const activeUniverseId = activeUniverse?.id ?? 0;

  const universeFixtures = fixtures.filter((f) => f.universeId === activeUniverseId);

  // Group fixtures by splitterPort
  const portGroups = React.useMemo(() => {
    const groups = new Map<string, RdmFixture[]>();
    universeFixtures.forEach((f) => {
      const list = groups.get(f.splitterPort) || [];
      list.push(f);
      groups.set(f.splitterPort, list);
    });
    groups.forEach((list) => list.sort((a, b) => a.chainIndex - b.chainIndex));
    return Array.from(groups.entries());
  }, [universeFixtures]);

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
      {/* Header */}
      <div className="p-4 border-b border-[#222938] bg-[#0B0E15] flex flex-wrap items-center justify-between gap-3">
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

        <div className="text-xs text-slate-400 font-mono">
          {activeUniverse.protocol} · {activeUniverse.nodeName} ({activeUniverse.nodeIp})
        </div>
      </div>

      {/* Physical Signal Chain Canvas */}
      <div className="p-6 space-y-6">
        {/* Upstream Console -> Node */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-4">
          <div className="p-4 rounded-lg border border-[#263042] bg-[#11151E] min-w-[210px]">
            <div className="flex items-center gap-2 text-xs text-amber-400 font-medium">
              <Cpu className="w-4 h-4" />
              <span>控制核心</span>
            </div>
            <div className="mt-1.5 text-sm font-semibold text-slate-100">Lumis RDM 控制器</div>
            <div className="mt-0.5 text-xs font-mono text-slate-400">
              本地以太网 · {controllerIp && controllerIp !== '0.0.0.0' ? controllerIp : '未检测到网卡'}
            </div>
          </div>

          <div className="hidden md:flex items-center text-slate-600 font-mono text-xs shrink-0">
            <span className="w-10 h-px bg-[#2D374C]" />
            <span className="px-2 text-slate-400">{activeUniverse.protocol}</span>
            <span className="w-10 h-px bg-[#2D374C]" />
          </div>

          <div className="p-4 rounded-lg border border-amber-500/35 bg-[#121722] min-w-[240px]">
            <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium">
              <Network className="w-4 h-4" />
              <span>网络网关节点 · 在线</span>
            </div>
            <div className="mt-1.5 text-sm font-semibold text-slate-100">
              {activeUniverse.nodeName}
            </div>
            <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-400">
              {activeUniverse.nodeIp} · {activeUniverse.portLabel} · {activeUniverse.refreshRateHz.toFixed(1)} Hz
            </div>
          </div>
        </div>

        {/* Splitter Branches */}
        <div className="space-y-4 pt-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
            <GitBranch className="w-3.5 h-3.5" />
            <span>DMX512-A / RDM 光电隔离分配链路 ({portGroups.length} 路输出)</span>
          </div>

          {portGroups.length === 0 && (
            <div className="p-8 rounded-lg border border-dashed border-[#263042] bg-[#0D1017] flex flex-col items-center text-center">
              <Network className="w-6 h-6 text-slate-500 mb-3" />
              <div className="text-sm font-semibold text-slate-200">该域尚未发现 RDM 设备</div>
              <p className="mt-2 text-xs text-slate-400 max-w-[360px] leading-relaxed">
                请确认灯具已接入该网关端口并上电，然后点击顶部「扫描设备」重新执行 TOD 发现。
              </p>
            </div>
          )}

          {portGroups.map(([portName, chainFixtures]) => (
            <div
              key={portName}
              className="p-4 rounded-lg border border-[#222938] bg-[#0D1017] space-y-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#1A202D]">
                <div className="text-xs font-semibold text-slate-200">{portName}</div>
                <div className="text-xs font-mono tabular-nums text-slate-400">
                  串联 {chainFixtures.length} 台设备 · 终端 120Ω 匹配
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {chainFixtures.map((f, index) => {
                  const isSelected = f.id === selectedFixtureId;
                  const hasConflict = conflicts.has(f.id);
                  const thermal = isThermalWarning(f);
                  const ch = getActivePersonality(f).channels;

                  return (
                    <React.Fragment key={f.id}>
                      {index > 0 && (
                        <div
                          aria-hidden="true"
                          className={`w-5 h-0.5 ${
                            !f.online ? 'bg-rose-500/60 border-dashed' : 'bg-[#2E384D]'
                          }`}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectFixture(f.id)}
                        className={`p-3 rounded-md border text-left min-w-[185px] transition-colors ${
                          isSelected
                            ? 'bg-[#182032] border-amber-400'
                            : !f.online
                            ? 'bg-rose-950/20 border-rose-500/50 hover:border-rose-400'
                            : hasConflict
                            ? 'bg-rose-950/15 border-rose-500/40 hover:border-rose-400'
                            : 'bg-[#121620] border-[#222938] hover:border-[#364159]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono text-slate-400">
                            #{f.chainIndex}
                          </span>
                          <span className="text-xs font-mono tabular-nums text-amber-300 font-semibold">
                            DMX {String(f.dmxAddress).padStart(3, '0')} ({ch}ch)
                          </span>
                        </div>
                        <div className="mt-1 text-xs font-semibold text-slate-100 truncate">
                          {f.label}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px]">
                          <span className="text-slate-400 truncate">{f.model}</span>
                          {!f.online ? (
                            <span className="inline-flex items-center gap-1 text-rose-400 shrink-0">
                              <XCircle className="w-3 h-3" />
                              离线
                            </span>
                          ) : hasConflict ? (
                            <span className="inline-flex items-center gap-1 text-rose-400 shrink-0">
                              <AlertTriangle className="w-3 h-3" />
                              冲突
                            </span>
                          ) : thermal ? (
                            <span className="inline-flex items-center gap-1 text-amber-400 shrink-0">
                              <AlertTriangle className="w-3 h-3" />
                              {f.sensors.headTempC}°C
                            </span>
                          ) : f.identifyActive ? (
                            <span className="inline-flex items-center gap-1 text-cyan-300 shrink-0">
                              <Lightbulb className="w-3 h-3 animate-pulse" />
                              定位中
                            </span>
                          ) : (
                            <span className="font-mono tabular-nums text-slate-500 shrink-0">
                              {f.rdmLatencyMs.toFixed(1)}ms
                            </span>
                          )}
                        </div>
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
