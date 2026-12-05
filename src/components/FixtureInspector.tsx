import React, { useState } from 'react';
import {
  Lightbulb,
  AlertTriangle,
  XCircle,
  Thermometer,
  Fan,
  Zap,
  Clock,
  Terminal,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import { ConflictInfo, DisplayMode, FanMode, RdmFixture } from '../../shared/types/rdm';
import { getActivePersonality, isThermalWarning } from '../../shared/domain/rdm';

interface FixtureInspectorProps {
  fixture: RdmFixture | null;
  conflict?: ConflictInfo;
  showModeLocked: boolean;
  onClose?: () => void;
  onUpdateFixture: (id: string, patch: Partial<RdmFixture>) => void;
  onResolveSingleConflict: (id: string) => void;
}

export const FixtureInspector: React.FC<FixtureInspectorProps> = ({
  fixture,
  conflict,
  showModeLocked,
  onClose,
  onUpdateFixture,
  onResolveSingleConflict,
}) => {
  const [lastPidLog, setLastPidLog] = useState<string>(
    'GET 0x00F0 DMX_START_ADDRESS · ACK_OVER_FLOW: OK (6.4ms)'
  );

  if (!fixture) {
    return (
      <aside className="w-full xl:w-[360px] border-t xl:border-t-0 xl:border-l border-[#222938] bg-[#0D1017] p-6 flex flex-col items-center justify-center text-center shrink-0">
        <div className="w-10 h-10 rounded-lg border border-[#222938] bg-[#131823] flex items-center justify-center text-slate-400 mb-3">
          <Lightbulb className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-semibold text-slate-200">未选择灯具设备</h3>
        <p className="mt-1.5 text-xs text-slate-400 max-w-[240px] leading-relaxed">
          点击左侧列表、512 通道网格或拓扑图中的任意灯具，查看其 RDM 传感器参数并修改编址配置。
        </p>
      </aside>
    );
  }

  const activePersonality = getActivePersonality(fixture);
  const endChannel = fixture.dmxAddress + activePersonality.channels - 1;
  const thermalAlert = isThermalWarning(fixture);

  const handleAddressChange = (nextAddr: number) => {
    if (showModeLocked) return;
    const clamped = Math.max(1, Math.min(512, nextAddr));
    onUpdateFixture(fixture.id, { dmxAddress: clamped });
    setLastPidLog(
      `SET 0x00F0 DMX_START_ADDRESS → ${String(clamped).padStart(3, '0')} · ACK (5.9ms)`
    );
  };

  const handleIdentifyToggle = () => {
    const next = !fixture.identifyActive;
    onUpdateFixture(fixture.id, { identifyActive: next });
    setLastPidLog(
      `SET 0x1000 IDENTIFY_DEVICE → ${next ? '0x01 (ON)' : '0x00 (OFF)'} · ACK (4.2ms)`
    );
  };

  return (
    <aside className="w-full xl:w-[360px] border-t xl:border-t-0 xl:border-l border-[#222938] bg-[#0D1017] flex flex-col shrink-0 overflow-y-auto max-h-full">
      {/* Header */}
      <div className="p-4 border-b border-[#222938] flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span>{fixture.manufacturer}</span>
            <span aria-hidden="true">·</span>
            <span>{fixture.model}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{fixture.firmwareVersion}</span>
          </div>
          <input
            type="text"
            value={fixture.label}
            disabled={showModeLocked}
            onChange={(e) => onUpdateFixture(fixture.id, { label: e.target.value })}
            aria-label="设备标签名称"
            className="mt-1.5 w-full bg-[#131823] border border-[#222938] focus:border-amber-500 rounded px-2.5 py-1.5 text-sm font-semibold text-slate-50 focus:outline-none disabled:opacity-60"
          />
          <div className="mt-1.5 flex items-center gap-2 text-xs font-mono text-slate-400 tabular-nums">
            <span>UID {fixture.uid}</span>
            <span aria-hidden="true">·</span>
            <span>U{fixture.universeId}</span>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭属性面板"
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded hover:bg-[#171D2B] transition-colors xl:hidden"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-4 space-y-5 flex-1">
        {/* Identify Device Action */}
        <button
          type="button"
          disabled={!fixture.online}
          onClick={handleIdentifyToggle}
          className={`w-full py-2.5 px-4 rounded-md text-xs font-semibold flex items-center justify-center gap-2 transition-colors border disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            fixture.identifyActive
              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
              : 'bg-[#141A26] border-[#263042] text-slate-200 hover:bg-[#1B2333]'
          }`}
        >
          <Lightbulb
            className={`w-4 h-4 ${fixture.identifyActive ? 'text-cyan-300 animate-pulse' : ''}`}
          />
          <span>
            {fixture.identifyActive ? '正在高频闪烁定位中 (点击停止)' : '点亮闪烁定位 (Identify)'}
          </span>
        </button>

        {/* Conflict / Offline Alert */}
        {!fixture.online && (
          <div className="p-3 rounded-md border border-rose-500/40 bg-rose-500/10 text-xs text-rose-200 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-rose-300">
              <XCircle className="w-3.5 h-3.5 shrink-0" />
              <span>设备离线 · RDM 响应超时</span>
            </div>
            <p className="text-rose-200/80 leading-relaxed">
              所在链路：{fixture.splitterPort} 第 {fixture.chainIndex} 位，请检查 DMX 信号线与电源。
            </p>
          </div>
        )}

        {conflict && (
          <div className="p-3 rounded-md border border-rose-500/40 bg-rose-500/10 text-xs text-rose-200 space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-rose-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {conflict.outOfBounds
                  ? `通道超出 512 上限 (${fixture.dmxAddress}–${conflict.endChannel})`
                  : `与同域设备存在 DMX 地址重叠`}
              </span>
            </div>
            {!showModeLocked && (
              <button
                type="button"
                onClick={() => onResolveSingleConflict(fixture.id)}
                className="px-2.5 py-1 rounded bg-rose-500 text-white font-medium hover:bg-rose-400 transition-colors"
              >
                自动分配空闲地址
              </button>
            )}
          </div>
        )}

        {/* DMX Patching Section */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-300">DMX 编址与通道模式</h4>
            {showModeLocked && <span className="text-xs text-amber-400">已锁定写入</span>}
          </div>

          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                起始地址 (占用 {String(fixture.dmxAddress).padStart(3, '0')}–
                {String(endChannel).padStart(3, '0')})
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={showModeLocked || fixture.dmxAddress <= 1}
                  onClick={() => handleAddressChange(fixture.dmxAddress - 1)}
                  aria-label="起始地址减 1"
                  className="p-2 rounded bg-[#141A26] border border-[#263042] text-slate-300 hover:text-white disabled:opacity-40"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={512}
                  disabled={showModeLocked}
                  value={fixture.dmxAddress}
                  onChange={(e) => handleAddressChange(Number(e.target.value) || 1)}
                  className="flex-1 bg-[#131823] border border-[#222938] focus:border-amber-500 rounded px-3 py-1.5 text-center font-mono text-sm font-semibold tabular-nums text-slate-100 focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  disabled={showModeLocked || fixture.dmxAddress >= 512}
                  onClick={() => handleAddressChange(fixture.dmxAddress + 1)}
                  aria-label="起始地址加 1"
                  className="p-2 rounded bg-[#141A26] border border-[#263042] text-slate-300 hover:text-white disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                DMX 通道模式 (Personality)
              </label>
              <select
                disabled={showModeLocked}
                value={fixture.activePersonalityId}
                onChange={(e) => {
                  const pid = Number(e.target.value);
                  onUpdateFixture(fixture.id, { activePersonalityId: pid });
                  setLastPidLog(`SET 0x00E0 DMX_PERSONALITY → #${pid} · ACK (6.1ms)`);
                }}
                className="w-full bg-[#131823] border border-[#222938] focus:border-amber-500 rounded px-2.5 py-2 text-xs text-slate-100 focus:outline-none disabled:opacity-60"
              >
                {fixture.personalities.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* RDM Hardware Parameters */}
        <div className="space-y-3 pt-3 border-t border-[#222938]">
          <h4 className="text-xs font-semibold text-slate-300">硬件参数与运行策略</h4>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={showModeLocked || !fixture.online}
              onClick={() => {
                const next = !fixture.panInvert;
                onUpdateFixture(fixture.id, { panInvert: next });
                setLastPidLog(`SET 0x0600 PAN_INVERT → ${next ? 'ON' : 'OFF'} · ACK`);
              }}
              className={`px-3 py-2 rounded text-xs font-medium border text-left transition-colors disabled:opacity-50 ${
                fixture.panInvert
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-[#131823] border-[#222938] text-slate-300 hover:border-[#323C52]'
              }`}
            >
              水平反转: {fixture.panInvert ? '开启' : '关闭'}
            </button>
            <button
              type="button"
              disabled={showModeLocked || !fixture.online}
              onClick={() => {
                const next = !fixture.tiltInvert;
                onUpdateFixture(fixture.id, { tiltInvert: next });
                setLastPidLog(`SET 0x0601 TILT_INVERT → ${next ? 'ON' : 'OFF'} · ACK`);
              }}
              className={`px-3 py-2 rounded text-xs font-medium border text-left transition-colors disabled:opacity-50 ${
                fixture.tiltInvert
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-[#131823] border-[#222938] text-slate-300 hover:border-[#323C52]'
              }`}
            >
              垂直反转: {fixture.tiltInvert ? '开启' : '关闭'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-slate-400 mb-1">散热风机模式</label>
              <select
                disabled={showModeLocked || !fixture.online}
                value={fixture.fanMode}
                onChange={(e) => {
                  const mode = e.target.value as FanMode;
                  onUpdateFixture(fixture.id, { fanMode: mode });
                  setLastPidLog(`SET 0x8010 FAN_CONTROL → ${mode} · ACK`);
                }}
                className="w-full bg-[#131823] border border-[#222938] rounded px-2 py-1.5 text-xs text-slate-200 focus:outline-none disabled:opacity-50"
              >
                <option value="Auto">自动温控</option>
                <option value="Studio Silent">剧场静音</option>
                <option value="High Cooling">强冷散热</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">机身屏幕</label>
              <select
                disabled={showModeLocked || !fixture.online}
                value={fixture.displayMode}
                onChange={(e) => {
                  const mode = e.target.value as DisplayMode;
                  onUpdateFixture(fixture.id, { displayMode: mode });
                  setLastPidLog(`SET 0x0501 DISPLAY_LEVEL → ${mode} · ACK`);
                }}
                className="w-full bg-[#131823] border border-[#222938] rounded px-2 py-1.5 text-xs text-slate-200 focus:outline-none disabled:opacity-50"
              >
                <option value="Auto">自动熄屏</option>
                <option value="Always On">常亮</option>
                <option value="Off">黑场关闭</option>
              </select>
            </div>
          </div>
        </div>

        {/* Live RDM Sensors */}
        <div className="space-y-3 pt-3 border-t border-[#222938]">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-300">传感器实时遥测</h4>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {fixture.online ? `${fixture.rdmLatencyMs.toFixed(1)} ms` : '超时'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-2.5 rounded bg-[#11151E] border border-[#222938]">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Thermometer className="w-3.5 h-3.5" />
                <span>灯头温度</span>
              </div>
              <div
                className={`mt-1 text-base font-mono font-semibold tabular-nums ${
                  !fixture.online
                    ? 'text-slate-500'
                    : thermalAlert
                    ? 'text-amber-400'
                    : 'text-slate-100'
                }`}
              >
                {fixture.online ? `${fixture.sensors.headTempC} °C` : '--'}
              </div>
            </div>

            <div className="p-2.5 rounded bg-[#11151E] border border-[#222938]">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Fan className="w-3.5 h-3.5" />
                <span>风机转速</span>
              </div>
              <div className="mt-1 text-base font-mono font-semibold tabular-nums text-slate-100">
                {fixture.online ? `${fixture.sensors.fanRpm.toLocaleString()} RPM` : '--'}
              </div>
            </div>

            <div className="p-2.5 rounded bg-[#11151E] border border-[#222938]">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Zap className="w-3.5 h-3.5" />
                <span>输入电压</span>
              </div>
              <div className="mt-1 text-base font-mono font-semibold tabular-nums text-slate-100">
                {fixture.online ? `${fixture.sensors.voltageV} V` : '--'}
              </div>
            </div>

            <div className="p-2.5 rounded bg-[#11151E] border border-[#222938]">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Clock className="w-3.5 h-3.5" />
                <span>光源工时</span>
              </div>
              <div className="mt-1 text-base font-mono font-semibold tabular-nums text-slate-100">
                {fixture.lampHours.toLocaleString()} h
              </div>
            </div>
          </div>
        </div>

        {/* Last RDM Packet Echo */}
        <div className="pt-3 border-t border-[#222938]">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-1.5">
            <Terminal className="w-3.5 h-3.5" />
            <span>最近一次 PID 指令回执</span>
          </div>
          <div className="p-2.5 rounded bg-[#080A0E] border border-[#1E2534] font-mono text-[11px] text-slate-300 break-all leading-relaxed">
            {lastPidLog}
          </div>
        </div>
      </div>
    </aside>
  );
};
