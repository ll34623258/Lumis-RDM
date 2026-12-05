import React from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  GripVertical,
  Lightbulb,
  XCircle,
} from 'lucide-react';
import { ConflictInfo, RdmFixture } from '../../shared/types/rdm';
import { getActivePersonality, isThermalWarning } from '../../shared/domain/rdm';

interface FixtureLayoutProps {
  fixtures: RdmFixture[];
  conflicts: Map<string, ConflictInfo>;
  selectedFixtureId: string | null;
  checkedIds: Set<string>;
  isCustomSortable: boolean;
  draggingId: string | null;
  onSetDraggingId: (id: string | null) => void;
  onSelectFixture: (id: string) => void;
  onToggleCheck: (id: string) => void;
  onToggleIdentify: (id: string) => void;
  onReorderFixture: (dragId: string, targetId: string) => void;
  onMoveFixtureStep: (id: string, direction: 'up' | 'down') => void;
}

function renderStatusBadge(
  fixture: RdmFixture,
  conflict: ConflictInfo | undefined,
  thermal: boolean
) {
  if (!fixture.online) {
    return (
      <span className="inline-flex items-center gap-1 text-rose-400 text-[11px] font-medium shrink-0">
        <XCircle className="w-3 h-3 shrink-0" />
        <span>离线</span>
      </span>
    );
  }
  if (conflict) {
    return (
      <span className="inline-flex items-center gap-1 text-rose-400 text-[11px] font-medium shrink-0">
        <AlertTriangle className="w-3 h-3 shrink-0" />
        <span>{conflict.outOfBounds ? '越界' : '冲突'}</span>
      </span>
    );
  }
  if (thermal) {
    return (
      <span className="inline-flex items-center gap-1 text-amber-400 text-[11px] font-medium shrink-0">
        <AlertTriangle className="w-3 h-3 shrink-0" />
        <span>{fixture.sensors.headTempC}°C</span>
      </span>
    );
  }
  if (fixture.identifyActive) {
    return (
      <span className="inline-flex items-center gap-1 text-cyan-300 text-[11px] font-medium shrink-0">
        <Lightbulb className="w-3 h-3 shrink-0 animate-pulse" />
        <span>定位中</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-emerald-400 text-[11px] shrink-0">
      <CheckCircle2 className="w-3 h-3 shrink-0" />
      <span>在线</span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. 网格显示 (Grid View)                                                     */
/* -------------------------------------------------------------------------- */
export const FixtureGridView: React.FC<FixtureLayoutProps> = ({
  fixtures,
  conflicts,
  selectedFixtureId,
  checkedIds,
  isCustomSortable,
  draggingId,
  onSetDraggingId,
  onSelectFixture,
  onToggleCheck,
  onToggleIdentify,
  onReorderFixture,
  onMoveFixtureStep,
}) => {
  return (
    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
      {fixtures.map((fixture, idx) => {
        const personality = getActivePersonality(fixture);
        const endCh = fixture.dmxAddress + personality.channels - 1;
        const conflict = conflicts.get(fixture.id);
        const thermal = isThermalWarning(fixture);
        const isSelected = fixture.id === selectedFixtureId;

        return (
          <div
            key={fixture.id}
            draggable={isCustomSortable}
            onDragStart={() => onSetDraggingId(fixture.id)}
            onDragOver={(e) => {
              if (isCustomSortable) e.preventDefault();
            }}
            onDrop={() => {
              if (isCustomSortable && draggingId && draggingId !== fixture.id) {
                onReorderFixture(draggingId, fixture.id);
              }
              onSetDraggingId(null);
            }}
            onDragEnd={() => onSetDraggingId(null)}
            onClick={() => onSelectFixture(fixture.id)}
            className={`p-3.5 rounded-lg border cursor-pointer transition-colors flex flex-col justify-between gap-3 ${
              draggingId === fixture.id
                ? 'opacity-45 bg-[#1B2336] border-amber-500/60'
                : isSelected
                ? 'bg-[#171E2E] border-amber-500/70'
                : conflict
                ? 'bg-rose-950/15 border-rose-500/45 hover:border-rose-400'
                : 'bg-[#11151E] border-[#222938] hover:border-[#343E54]'
            }`}
          >
            {/* Top row: check + order + status */}
            <div className="flex items-center justify-between gap-2">
              <div
                className="flex items-center gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                <input
                  type="checkbox"
                  checked={checkedIds.has(fixture.id)}
                  onChange={() => onToggleCheck(fixture.id)}
                  aria-label={`选择 ${fixture.label}`}
                  className="rounded border-[#343E54] bg-[#0B0E15] text-amber-500 focus:ring-amber-500"
                />
                {isCustomSortable && (
                  <GripVertical
                    className="w-3.5 h-3.5 text-slate-500 cursor-grab shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  #{String(idx + 1).padStart(2, '0')}
                </span>
              </div>
              {renderStatusBadge(fixture, conflict, thermal)}
            </div>

            {/* Middle: Label, Model, Large DMX Address */}
            <div>
              <div className="text-sm font-semibold text-slate-100 truncate">
                {fixture.label}
              </div>
              <div className="text-[11px] text-slate-400 truncate mt-0.5">
                {fixture.manufacturer} · {fixture.model}
              </div>

              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <div className="font-mono tabular-nums">
                  <span className="text-xs text-slate-500 mr-1">U{fixture.universeId}</span>
                  <span
                    className={`text-xl font-bold ${
                      conflict ? 'text-rose-400' : 'text-amber-300'
                    }`}
                  >
                    {String(fixture.dmxAddress).padStart(3, '0')}
                  </span>
                  <span className="text-xs text-slate-500 ml-1">
                    –{String(endCh).padStart(3, '0')}
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {personality.channels}ch
                </span>
              </div>
            </div>

            {/* Footer: UID + Reorder + Identify */}
            <div
              className="pt-2.5 border-t border-[#1D2433] flex items-center justify-between gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="text-[11px] font-mono tabular-nums text-slate-500 truncate">
                {fixture.uid}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {isCustomSortable && (
                  <>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMoveFixtureStep(fixture.id, 'up')}
                      aria-label={`前移 ${fixture.label}`}
                      className="p-1 rounded bg-[#0C0F16] border border-[#222938] text-slate-400 hover:text-amber-300 disabled:opacity-25"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === fixtures.length - 1}
                      onClick={() => onMoveFixtureStep(fixture.id, 'down')}
                      aria-label={`后移 ${fixture.label}`}
                      className="p-1 rounded bg-[#0C0F16] border border-[#222938] text-slate-400 hover:text-amber-300 disabled:opacity-25"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={!fixture.online}
                  onClick={() => onToggleIdentify(fixture.id)}
                  className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors disabled:opacity-35 ${
                    fixture.identifyActive
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                      : 'bg-[#131823] border-[#263042] text-slate-300 hover:text-white'
                  }`}
                >
                  {fixture.identifyActive ? '停止' : '识别'}
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. 水平排列 (Horizontal Truss Arrangement)                                  */
/* -------------------------------------------------------------------------- */
export const FixtureHorizontalView: React.FC<FixtureLayoutProps> = ({
  fixtures,
  conflicts,
  selectedFixtureId,
  checkedIds,
  isCustomSortable,
  draggingId,
  onSetDraggingId,
  onSelectFixture,
  onToggleCheck,
  onToggleIdentify,
  onReorderFixture,
  onMoveFixtureStep,
}) => {
  return (
    <div className="p-4 flex flex-col gap-4 min-h-full">
      {/* Horizontal Truss Reference Bar */}
      <div className="px-3 py-2 rounded-md border border-[#222938] bg-[#0D1017] flex items-center justify-between text-xs text-slate-400">
        <span>← 左舞台 (Stage Left)</span>
        <span className="font-mono text-slate-300">
          横桁架水平顺位 ({fixtures.length} 台 · 支持左右拖拽调序)
        </span>
        <span>右舞台 (Stage Right) →</span>
      </div>

      {/* Horizontal Scrollable Truss Track */}
      <div className="overflow-x-auto pb-4">
        <div className="inline-flex items-stretch gap-3 min-w-full">
          {fixtures.map((fixture, idx) => {
            const personality = getActivePersonality(fixture);
            const endCh = fixture.dmxAddress + personality.channels - 1;
            const conflict = conflicts.get(fixture.id);
            const thermal = isThermalWarning(fixture);
            const isSelected = fixture.id === selectedFixtureId;

            return (
              <div
                key={fixture.id}
                draggable={isCustomSortable}
                onDragStart={() => onSetDraggingId(fixture.id)}
                onDragOver={(e) => {
                  if (isCustomSortable) e.preventDefault();
                }}
                onDrop={() => {
                  if (isCustomSortable && draggingId && draggingId !== fixture.id) {
                    onReorderFixture(draggingId, fixture.id);
                  }
                  onSetDraggingId(null);
                }}
                onDragEnd={() => onSetDraggingId(null)}
                onClick={() => onSelectFixture(fixture.id)}
                className="w-52 shrink-0 flex flex-col cursor-pointer"
              >
                {/* Truss Clamp & Node Indicator */}
                <div className="flex items-center mb-2 px-1">
                  <div className="h-0.5 flex-1 bg-[#252D3F]" />
                  <div
                    className={`px-2 py-0.5 rounded border text-[11px] font-mono tabular-nums ${
                      isSelected
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-[#121620] border-[#263042] text-slate-300'
                    }`}
                  >
                    #{String(idx + 1).padStart(2, '0')}
                  </div>
                  <div className="h-0.5 flex-1 bg-[#252D3F]" />
                </div>

                {/* Fixture Body Card */}
                <div
                  className={`flex-1 p-3.5 rounded-lg border flex flex-col justify-between gap-3 transition-colors ${
                    draggingId === fixture.id
                      ? 'opacity-45 bg-[#1B2336] border-amber-500/60'
                      : isSelected
                      ? 'bg-[#171E2E] border-amber-500/70'
                      : conflict
                      ? 'bg-rose-950/15 border-rose-500/45 hover:border-rose-400'
                      : 'bg-[#11151E] border-[#222938] hover:border-[#343E54]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="flex items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={checkedIds.has(fixture.id)}
                        onChange={() => onToggleCheck(fixture.id)}
                        aria-label={`选择 ${fixture.label}`}
                        className="rounded border-[#343E54] bg-[#0B0E15] text-amber-500 focus:ring-amber-500"
                      />
                      {isCustomSortable && (
                        <GripVertical
                          className="w-3.5 h-3.5 text-slate-500 cursor-grab"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    {renderStatusBadge(fixture, conflict, thermal)}
                  </div>

                  <div>
                    <div className="text-sm font-semibold text-slate-100 truncate">
                      {fixture.label}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      {fixture.manufacturer} · {fixture.model}
                    </div>

                    <div className="mt-3 p-2 rounded bg-[#0A0D13] border border-[#1C2332] text-center">
                      <div className="text-[10px] text-slate-500 font-mono">
                        U{fixture.universeId} · {personality.channels}ch
                      </div>
                      <div
                        className={`text-xl font-mono font-bold tabular-nums mt-0.5 ${
                          conflict ? 'text-rose-400' : 'text-amber-300'
                        }`}
                      >
                        {String(fixture.dmxAddress).padStart(3, '0')}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-slate-500">
                        → {String(endCh).padStart(3, '0')}
                      </div>
                    </div>
                  </div>

                  <div
                    className="pt-2 border-t border-[#1D2433] flex items-center justify-between gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-1">
                      {isCustomSortable && (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMoveFixtureStep(fixture.id, 'up')}
                            aria-label={`左移 ${fixture.label}`}
                            className="p-1 rounded bg-[#0C0F16] border border-[#222938] text-slate-400 hover:text-amber-300 disabled:opacity-25"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === fixtures.length - 1}
                            onClick={() => onMoveFixtureStep(fixture.id, 'down')}
                            aria-label={`右移 ${fixture.label}`}
                            className="p-1 rounded bg-[#0C0F16] border border-[#222938] text-slate-400 hover:text-amber-300 disabled:opacity-25"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!fixture.online}
                      onClick={() => onToggleIdentify(fixture.id)}
                      className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors disabled:opacity-35 ${
                        fixture.identifyActive
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-[#131823] border-[#263042] text-slate-300 hover:text-white'
                      }`}
                    >
                      {fixture.identifyActive ? '停止' : '识别'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. 垂直排列 (Vertical Tower / Boom Arrangement)                             */
/* -------------------------------------------------------------------------- */
export const FixtureVerticalView: React.FC<FixtureLayoutProps> = ({
  fixtures,
  conflicts,
  selectedFixtureId,
  checkedIds,
  isCustomSortable,
  draggingId,
  onSetDraggingId,
  onSelectFixture,
  onToggleCheck,
  onToggleIdentify,
  onReorderFixture,
  onMoveFixtureStep,
}) => {
  return (
    <div className="p-4 max-w-4xl space-y-3">
      <div className="px-3 py-2 rounded-md border border-[#222938] bg-[#0D1017] flex items-center justify-between text-xs text-slate-400">
        <span>↑ 顶部 / 高位挂点 (Top Rig)</span>
        <span className="font-mono text-slate-300">
          立柱垂直顺位 ({fixtures.length} 台 · 支持上下拖拽调序)
        </span>
        <span>↓ 底部 / 地面 (Floor)</span>
      </div>

      <div className="relative pl-8 space-y-2.5">
        {/* Vertical Mast Line */}
        <div
          aria-hidden="true"
          className="absolute left-3.5 top-3 bottom-3 w-0.5 bg-[#252E40]"
        />

        {fixtures.map((fixture, idx) => {
          const personality = getActivePersonality(fixture);
          const endCh = fixture.dmxAddress + personality.channels - 1;
          const conflict = conflicts.get(fixture.id);
          const thermal = isThermalWarning(fixture);
          const isSelected = fixture.id === selectedFixtureId;

          return (
            <div
              key={fixture.id}
              draggable={isCustomSortable}
              onDragStart={() => onSetDraggingId(fixture.id)}
              onDragOver={(e) => {
                if (isCustomSortable) e.preventDefault();
              }}
              onDrop={() => {
                if (isCustomSortable && draggingId && draggingId !== fixture.id) {
                  onReorderFixture(draggingId, fixture.id);
                }
                onSetDraggingId(null);
              }}
              onDragEnd={() => onSetDraggingId(null)}
              onClick={() => onSelectFixture(fixture.id)}
              className="relative flex items-center gap-3 cursor-pointer"
            >
              {/* Node Dot on Vertical Mast */}
              <div
                aria-hidden="true"
                className={`absolute -left-6 w-3 h-3 rounded-full border-2 ${
                  isSelected
                    ? 'bg-amber-400 border-amber-200'
                    : conflict || !fixture.online
                    ? 'bg-rose-500 border-rose-300'
                    : 'bg-[#161C29] border-slate-400'
                }`}
              />

              {/* Horizontal Arm Connector */}
              <div
                aria-hidden="true"
                className="w-3 h-0.5 bg-[#252E40] shrink-0 -ml-3"
              />

              {/* Vertical Tower Fixture Card */}
              <div
                className={`flex-1 p-3 rounded-lg border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                  draggingId === fixture.id
                    ? 'opacity-45 bg-[#1B2336] border-amber-500/60'
                    : isSelected
                    ? 'bg-[#171E2E] border-amber-500/70'
                    : conflict
                    ? 'bg-rose-950/15 border-rose-500/45 hover:border-rose-400'
                    : 'bg-[#11151E] border-[#222938] hover:border-[#343E54]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="flex items-center gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={checkedIds.has(fixture.id)}
                      onChange={() => onToggleCheck(fixture.id)}
                      aria-label={`选择 ${fixture.label}`}
                      className="rounded border-[#343E54] bg-[#0B0E15] text-amber-500 focus:ring-amber-500"
                    />
                    {isCustomSortable && (
                      <GripVertical
                        className="w-3.5 h-3.5 text-slate-500 cursor-grab"
                        aria-hidden="true"
                      />
                    )}
                    <span className="font-mono text-xs tabular-nums text-slate-400 w-6">
                      #{String(idx + 1).padStart(2, '0')}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-100 truncate">
                      {fixture.label}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {fixture.manufacturer} · {fixture.model} ·{' '}
                      <span className="font-mono">{fixture.uid}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right font-mono tabular-nums">
                    <div>
                      <span className="text-xs text-slate-500 mr-1">U{fixture.universeId}</span>
                      <span
                        className={`text-base font-bold ${
                          conflict ? 'text-rose-400' : 'text-amber-300'
                        }`}
                      >
                        {String(fixture.dmxAddress).padStart(3, '0')}
                      </span>
                      <span className="text-xs text-slate-500">
                        –{String(endCh).padStart(3, '0')}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">{personality.name}</div>
                  </div>

                  {renderStatusBadge(fixture, conflict, thermal)}

                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {isCustomSortable && (
                      <>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onMoveFixtureStep(fixture.id, 'up')}
                          aria-label={`上移 ${fixture.label}`}
                          className="p-1 rounded bg-[#0C0F16] border border-[#222938] text-slate-400 hover:text-amber-300 disabled:opacity-25"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === fixtures.length - 1}
                          onClick={() => onMoveFixtureStep(fixture.id, 'down')}
                          aria-label={`下移 ${fixture.label}`}
                          className="p-1 rounded bg-[#0C0F16] border border-[#222938] text-slate-400 hover:text-amber-300 disabled:opacity-25"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={!fixture.online}
                      onClick={() => onToggleIdentify(fixture.id)}
                      className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors disabled:opacity-35 ${
                        fixture.identifyActive
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-[#131823] border-[#263042] text-slate-300 hover:text-white'
                      }`}
                    >
                      {fixture.identifyActive ? '停止' : '识别'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
