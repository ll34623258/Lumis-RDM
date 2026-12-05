import React, { useMemo, useState } from 'react';
import {
  Search,
  Download,
  Wand2,
  Lightbulb,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Hash,
  Loader2,
  X,
  List,
  LayoutGrid,
  Columns3,
  Rows3,
} from 'lucide-react';
import {
  BatchWritePlanItem,
  ConflictInfo,
  FixtureFilterStatus,
  RdmFixture,
} from '../../shared/types/rdm';
import { getActivePersonality, isThermalWarning } from '../../shared/domain/rdm';
import {
  FixtureGridView,
  FixtureHorizontalView,
  FixtureVerticalView,
} from './FixtureLayoutViews';

type SortField = 'custom' | 'dmxAddress' | 'label' | 'uid' | 'temp';
type SortDir = 'asc' | 'desc';
type StepMode = 'compact' | 'fixed';
type DisplayLayout = 'list' | 'grid' | 'horizontal' | 'vertical';

const LAYOUT_OPTIONS: { id: DisplayLayout; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'list', label: '列表', icon: List },
  { id: 'grid', label: '网格', icon: LayoutGrid },
  { id: 'horizontal', label: '水平', icon: Columns3 },
  { id: 'vertical', label: '垂直', icon: Rows3 },
];

interface DeviceTableViewProps {
  fixtures: RdmFixture[];
  conflicts: Map<string, ConflictInfo>;
  selectedFixtureId: string | null;
  selectedUniverseId: number | 'all';
  showModeLocked: boolean;
  onSelectFixture: (id: string) => void;
  onToggleIdentify: (id: string) => void;
  onAutoPatchConflicts: () => void;
  onBatchIdentify: (ids: string[], active: boolean) => void;
  onReorderFixture: (dragId: string, targetId: string) => void;
  onMoveFixtureStep: (id: string, direction: 'up' | 'down') => void;
  onApplyCustomOrder: (orderedIds: string[]) => void;
  onBatchWriteAddresses: (items: BatchWritePlanItem[]) => void;
  onExportCsv: () => void;
}

const FILTER_TABS: { id: FixtureFilterStatus; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'online', label: '在线正常' },
  { id: 'warning', label: '温度预警' },
  { id: 'conflict', label: '地址冲突' },
  { id: 'offline', label: '离线超时' },
];

export const DeviceTableView: React.FC<DeviceTableViewProps> = ({
  fixtures,
  conflicts,
  selectedFixtureId,
  selectedUniverseId,
  showModeLocked,
  onSelectFixture,
  onToggleIdentify,
  onAutoPatchConflicts,
  onBatchIdentify,
  onReorderFixture,
  onMoveFixtureStep,
  onApplyCustomOrder,
  onBatchWriteAddresses,
  onExportCsv,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FixtureFilterStatus>('all');
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  // Sorting & Display Layout state
  const [displayLayout, setDisplayLayout] = useState<DisplayLayout>('list');
  const [sortField, setSortField] = useState<SortField>('custom');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [draggingId, setDraggingId] = useState<string | null>(null);

  // Batch DMX write-addressing ("一键写码") state
  const [writePanelOpen, setWritePanelOpen] = useState(false);
  const [startAddr, setStartAddr] = useState<number>(1);
  const [stepMode, setStepMode] = useState<StepMode>('compact');
  const [fixedStep, setFixedStep] = useState<number>(40);
  const [renameWithPrefix, setRenameWithPrefix] = useState<boolean>(false);
  const [labelPrefix, setLabelPrefix] = useState<string>('主桁架-灯具');
  const [isWriting, setIsWriting] = useState<boolean>(false);

  const filteredAndSortedFixtures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = fixtures.filter((f) => {
      if (q) {
        const match =
          f.label.toLowerCase().includes(q) ||
          f.uid.toLowerCase().includes(q) ||
          f.model.toLowerCase().includes(q) ||
          f.manufacturer.toLowerCase().includes(q) ||
          String(f.dmxAddress).includes(q);
        if (!match) return false;
      }

      const hasConflict = conflicts.has(f.id);
      const hasThermal = isThermalWarning(f);
      if (statusFilter === 'online') return f.online && !hasConflict && !hasThermal;
      if (statusFilter === 'warning') return hasThermal;
      if (statusFilter === 'conflict') return hasConflict;
      if (statusFilter === 'offline') return !f.online;
      return true;
    });

    if (sortField === 'custom') return filtered;

    const factor = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortField === 'dmxAddress') {
        if (a.universeId !== b.universeId) return (a.universeId - b.universeId) * factor;
        return (a.dmxAddress - b.dmxAddress) * factor;
      }
      if (sortField === 'label') {
        return a.label.localeCompare(b.label, 'zh-CN') * factor;
      }
      if (sortField === 'uid') {
        return a.uid.localeCompare(b.uid) * factor;
      }
      if (sortField === 'temp') {
        return (a.sensors.headTempC - b.sensors.headTempC) * factor;
      }
      return 0;
    });
  }, [fixtures, conflicts, searchQuery, statusFilter, sortField, sortDir]);

  const conflictCount = useMemo(
    () => fixtures.filter((f) => conflicts.has(f.id)).length,
    [fixtures, conflicts]
  );

  const allVisibleChecked =
    filteredAndSortedFixtures.length > 0 &&
    filteredAndSortedFixtures.every((f) => checkedIds.has(f.id));

  const toggleAllVisible = () => {
    if (allVisibleChecked) {
      const next = new Set(checkedIds);
      filteredAndSortedFixtures.forEach((f) => next.delete(f.id));
      setCheckedIds(next);
    } else {
      const next = new Set(checkedIds);
      filteredAndSortedFixtures.forEach((f) => next.add(f.id));
      setCheckedIds(next);
    }
  };

  const toggleRowCheck = (id: string) => {
    const next = new Set(checkedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCheckedIds(next);
  };

  const checkedList = filteredAndSortedFixtures
    .filter((f) => checkedIds.has(f.id))
    .map((f) => f.id);

  // Target fixtures for One-Click Write DMX Address: checked items (in visible order) or all visible fixtures
  const writeTargets = useMemo(() => {
    if (checkedList.length > 0) {
      const set = new Set(checkedList);
      return filteredAndSortedFixtures.filter((f) => set.has(f.id));
    }
    return filteredAndSortedFixtures;
  }, [checkedList, filteredAndSortedFixtures]);

  // Compute live preview plan
  const writePlan = useMemo(() => {
    let cursor = Math.max(1, Math.min(512, startAddr));
    return writeTargets.map((f, idx) => {
      const ch = getActivePersonality(f).channels;
      const assignedStart = cursor;
      const assignedEnd = assignedStart + ch - 1;
      const overflow = assignedEnd > 512;
      const nextCursor =
        stepMode === 'compact' ? assignedStart + ch : assignedStart + Math.max(1, fixedStep);
      cursor = nextCursor;
      const newLabel = renameWithPrefix
        ? `${labelPrefix.trim() || '灯具'} ${String(idx + 1).padStart(2, '0')}`
        : undefined;
      return {
        fixture: f,
        channels: ch,
        newAddress: assignedStart,
        endAddress: assignedEnd,
        overflow,
        newLabel,
      };
    });
  }, [writeTargets, startAddr, stepMode, fixedStep, renameWithPrefix, labelPrefix]);

  const hasWriteOverflow = writePlan.some((p) => p.overflow);

  const handleSortHeaderClick = (field: Exclude<SortField, 'custom'>) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const handleExecuteBatchWrite = () => {
    if (showModeLocked || writePlan.length === 0 || isWriting) return;
    setIsWriting(true);
    setTimeout(() => {
      onBatchWriteAddresses(
        writePlan.map((p) => ({
          fixtureId: p.fixture.id,
          newAddress: p.newAddress,
          newLabel: p.newLabel,
        }))
      );
      setIsWriting(false);
      setWritePanelOpen(false);
    }, 650);
  };

  const renderSortIcon = (field: Exclude<SortField, 'custom'>) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3 h-3 text-slate-600 inline ml-1" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-amber-400 inline ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 text-amber-400 inline ml-1" />
    );
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#090B10]">
      {/* Workspace Toolbar */}
      <div className="p-4 border-b border-[#222938] flex flex-wrap items-center justify-between gap-3 bg-[#0B0E15]">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索灯号、UID、型号或 DMX 地址..."
              className="w-full bg-[#131823] border border-[#222938] focus:border-amber-500 rounded-md pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
          </div>

          <div
            role="tablist"
            aria-label="设备状态筛选"
            className="flex items-center gap-1 p-1 bg-[#11151E] border border-[#222938] rounded-md overflow-x-auto"
          >
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-[#1D2434] text-amber-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {checkedList.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => onBatchIdentify(checkedList, true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25 transition-colors whitespace-nowrap shrink-0"
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span>批量闪烁 ({checkedList.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onBatchIdentify(checkedList, false);
                  setCheckedIds(new Set());
                }}
                className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#161B26] border border-[#263042] text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                停止定位
              </button>
            </>
          )}

          <button
            type="button"
            disabled={showModeLocked || filteredAndSortedFixtures.length === 0}
            onClick={() => setWritePanelOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors disabled:opacity-45 whitespace-nowrap shrink-0 ${
              writePanelOpen
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-amber-500/15 border-amber-500/45 text-amber-300 hover:bg-amber-500/25'
            }`}
          >
            <Hash className="w-3.5 h-3.5" />
            <span>
              {checkedList.length > 0 ? `一键写码 (${checkedList.length}台)` : '一键写码'}
            </span>
          </button>

          {conflictCount > 0 && !showModeLocked && (
            <button
              type="button"
              onClick={onAutoPatchConflicts}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-rose-500/15 border border-rose-500/40 text-rose-200 hover:bg-rose-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>解决 {conflictCount} 处冲突</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#131823] border border-[#222938] text-slate-200 hover:border-[#343E54] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>导出配接表</span>
          </button>
        </div>
      </div>

      {/* One-Click Batch DMX Write-Addressing Drawer Panel */}
      {writePanelOpen && (
        <div className="p-4 border-b border-amber-500/35 bg-[#10141E] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-amber-300">
                一键顺序写码 (Batch SET 0x00F0 DMX_START_ADDRESS)
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                将严格按照当前列表第 1 → 第 {writeTargets.length} 台的排序顺位写入 DMX 起始地址
                {checkedList.length > 0 ? '（仅针对已勾选设备）' : '（当前视图全部设备）'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWritePanelOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-100 rounded"
              aria-label="收起写码面板"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">起始 DMX 地址</label>
              <input
                type="number"
                min={1}
                max={512}
                value={startAddr}
                onChange={(e) =>
                  setStartAddr(Math.max(1, Math.min(512, Number(e.target.value) || 1)))
                }
                className="w-full bg-[#090B10] border border-[#263042] focus:border-amber-500 rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">编址递增方式</label>
              <div className="flex items-center gap-1.5">
                <select
                  value={stepMode}
                  onChange={(e) => setStepMode(e.target.value as StepMode)}
                  className="flex-1 bg-[#090B10] border border-[#263042] rounded px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                >
                  <option value="compact">按通道数紧凑顺延</option>
                  <option value="fixed">固定间隔步长</option>
                </select>
                {stepMode === 'fixed' && (
                  <input
                    type="number"
                    min={1}
                    max={256}
                    value={fixedStep}
                    onChange={(e) =>
                      setFixedStep(Math.max(1, Math.min(256, Number(e.target.value) || 1)))
                    }
                    aria-label="固定步长通道数"
                    className="w-16 bg-[#090B10] border border-[#263042] rounded px-2 py-1.5 text-xs font-mono tabular-nums text-amber-300 focus:outline-none focus:border-amber-500"
                  />
                )}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-300 mb-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={renameWithPrefix}
                  onChange={(e) => setRenameWithPrefix(e.target.checked)}
                  className="rounded border-[#343E54] bg-[#090B10] text-amber-500 focus:ring-amber-500"
                />
                <span>同步按序重命名灯号</span>
              </label>
              <input
                type="text"
                disabled={!renameWithPrefix}
                value={labelPrefix}
                onChange={(e) => setLabelPrefix(e.target.value)}
                placeholder="例如：主桁架-光束"
                className="w-full bg-[#090B10] border border-[#263042] rounded px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-40"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isWriting || hasWriteOverflow || writePlan.length === 0}
                onClick={handleExecuteBatchWrite}
                className="w-full py-1.5 px-4 rounded-md bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                {isWriting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>正在下发写码...</span>
                  </>
                ) : (
                  <>
                    <Hash className="w-3.5 h-3.5" />
                    <span>确认写入 {writePlan.length} 台地址</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Preview Strip */}
          <div className="pt-2 border-t border-[#1D2433] space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">写码预览序列（拖拽下方表格行可随时调整顺位）</span>
              {hasWriteOverflow && (
                <span className="text-rose-400 font-medium inline-flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  部分设备超出 512 通道上限，请调小起始地址或分组分域写码
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {writePlan.map((item, idx) => (
                <div
                  key={item.fixture.id}
                  className={`px-2 py-1 rounded border text-[11px] font-mono tabular-nums ${
                    item.overflow
                      ? 'bg-rose-950/30 border-rose-500/50 text-rose-300'
                      : 'bg-[#0A0D14] border-[#222938] text-slate-300'
                  }`}
                >
                  <span className="text-slate-500 mr-1">#{idx + 1}</span>
                  <span className="font-sans text-slate-200 mr-1.5">
                    {item.newLabel || item.fixture.label}
                  </span>
                  <span className={item.overflow ? 'text-rose-400' : 'text-amber-300 font-semibold'}>
                    {String(item.newAddress).padStart(3, '0')}
                  </span>
                  <span className="text-slate-500">
                    –{String(item.endAddress).padStart(3, '0')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Context, Display Layout & Sort Mode Strip */}
      <div className="px-4 py-2 border-b border-[#1A202C] bg-[#0A0D13] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span>
            {selectedUniverseId === 'all' ? '全剧场设备总表' : `Universe ${selectedUniverseId} 设备列表`}
          </span>
          <span className="text-slate-600">·</span>
          <span>
            显示{' '}
            <span className="font-mono tabular-nums text-slate-200">
              {filteredAndSortedFixtures.length}
            </span>{' '}
            / <span className="font-mono tabular-nums">{fixtures.length}</span> 台
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* 4-Way Display Mode Switcher */}
          <div
            role="group"
            aria-label="灯具显示方式"
            className="flex items-center gap-1 p-0.5 bg-[#11151E] border border-[#222938] rounded-md"
          >
            {LAYOUT_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = displayLayout === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDisplayLayout(opt.id)}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#1D2434] text-amber-400'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-500 hidden sm:inline">排序:</span>
            <select
              value={sortField}
              onChange={(e) => setSortField(e.target.value as SortField)}
              aria-label="选择设备排序方式"
              className="bg-[#131823] border border-[#222938] rounded px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
            >
              <option value="custom">自定义顺位（支持拖拽 / 微调）</option>
              <option value="dmxAddress">按 DMX 地址排序</option>
              <option value="label">按灯号名称排序</option>
              <option value="uid">按 RDM UID 排序</option>
              <option value="temp">按灯头温度排序</option>
            </select>

            {sortField !== 'custom' && (
              <button
                type="button"
                onClick={() => {
                  onApplyCustomOrder(filteredAndSortedFixtures.map((f) => f.id));
                  setSortField('custom');
                }}
                className="px-2 py-1 rounded bg-[#161C29] border border-[#293448] text-xs text-amber-300 hover:border-amber-400 transition-colors whitespace-nowrap"
              >
                固化为自定义顺位
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Fixtures Viewport (List / Grid / Horizontal / Vertical) */}
      <div className="flex-1 overflow-auto">
        {filteredAndSortedFixtures.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-300">未找到匹配的 RDM 灯具</p>
            <p className="mt-1 text-xs text-slate-500">
              尝试清空搜索关键词或切换上方的状态筛选条件。
            </p>
            {(searchQuery || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                }}
                className="mt-4 px-3 py-1.5 text-xs font-medium rounded bg-[#161B26] border border-[#263042] text-slate-200 hover:text-white"
              >
                重置筛选条件
              </button>
            )}
          </div>
        ) : displayLayout === 'grid' ? (
          <FixtureGridView
            fixtures={filteredAndSortedFixtures}
            conflicts={conflicts}
            selectedFixtureId={selectedFixtureId}
            checkedIds={checkedIds}
            isCustomSortable={sortField === 'custom'}
            draggingId={draggingId}
            onSetDraggingId={setDraggingId}
            onSelectFixture={onSelectFixture}
            onToggleCheck={toggleRowCheck}
            onToggleIdentify={onToggleIdentify}
            onReorderFixture={onReorderFixture}
            onMoveFixtureStep={onMoveFixtureStep}
          />
        ) : displayLayout === 'horizontal' ? (
          <FixtureHorizontalView
            fixtures={filteredAndSortedFixtures}
            conflicts={conflicts}
            selectedFixtureId={selectedFixtureId}
            checkedIds={checkedIds}
            isCustomSortable={sortField === 'custom'}
            draggingId={draggingId}
            onSetDraggingId={setDraggingId}
            onSelectFixture={onSelectFixture}
            onToggleCheck={toggleRowCheck}
            onToggleIdentify={onToggleIdentify}
            onReorderFixture={onReorderFixture}
            onMoveFixtureStep={onMoveFixtureStep}
          />
        ) : displayLayout === 'vertical' ? (
          <FixtureVerticalView
            fixtures={filteredAndSortedFixtures}
            conflicts={conflicts}
            selectedFixtureId={selectedFixtureId}
            checkedIds={checkedIds}
            isCustomSortable={sortField === 'custom'}
            draggingId={draggingId}
            onSetDraggingId={setDraggingId}
            onSelectFixture={onSelectFixture}
            onToggleCheck={toggleRowCheck}
            onToggleIdentify={onToggleIdentify}
            onReorderFixture={onReorderFixture}
            onMoveFixtureStep={onMoveFixtureStep}
          />
        ) : (
          <table className="w-full text-left border-collapse min-w-[840px]">
            <thead className="sticky top-0 z-10 bg-[#0D1017] border-b border-[#222938] text-xs font-medium text-slate-400">
              <tr>
                <th className="py-2.5 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    checked={allVisibleChecked}
                    onChange={toggleAllVisible}
                    aria-label="全选当前列表设备"
                    className="rounded border-[#343E54] bg-[#131823] text-amber-500 focus:ring-amber-500"
                  />
                </th>
                <th className="py-2.5 px-2 w-20">顺位</th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => handleSortHeaderClick('label')}
                    className="inline-flex items-center hover:text-slate-100 transition-colors"
                  >
                    <span>灯号与型号</span>
                    {renderSortIcon('label')}
                  </button>
                </th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => handleSortHeaderClick('uid')}
                    className="inline-flex items-center hover:text-slate-100 transition-colors"
                  >
                    <span>RDM UID</span>
                    {renderSortIcon('uid')}
                  </button>
                </th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => handleSortHeaderClick('dmxAddress')}
                    className="inline-flex items-center hover:text-slate-100 transition-colors"
                  >
                    <span>域 / 起始地址</span>
                    {renderSortIcon('dmxAddress')}
                  </button>
                </th>
                <th className="py-2.5 px-3">通道模式</th>
                <th className="py-2.5 px-3">运行状态</th>
                <th className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSortHeaderClick('temp')}
                    className="inline-flex items-center hover:text-slate-100 transition-colors"
                  >
                    <span>温度 / 转速</span>
                    {renderSortIcon('temp')}
                  </button>
                </th>
                <th className="py-2.5 pl-3 pr-4 text-right">定位</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#181E2B] text-xs">
              {filteredAndSortedFixtures.map((fixture, idx) => {
                const personality = getActivePersonality(fixture);
                const endCh = fixture.dmxAddress + personality.channels - 1;
                const conflict = conflicts.get(fixture.id);
                const thermal = isThermalWarning(fixture);
                const isSelected = fixture.id === selectedFixtureId;
                const isCustomSortable = sortField === 'custom';

                return (
                  <tr
                    key={fixture.id}
                    draggable={isCustomSortable}
                    onDragStart={() => setDraggingId(fixture.id)}
                    onDragOver={(e) => {
                      if (isCustomSortable) e.preventDefault();
                    }}
                    onDrop={() => {
                      if (isCustomSortable && draggingId && draggingId !== fixture.id) {
                        onReorderFixture(draggingId, fixture.id);
                      }
                      setDraggingId(null);
                    }}
                    onDragEnd={() => setDraggingId(null)}
                    onClick={() => onSelectFixture(fixture.id)}
                    className={`cursor-pointer transition-colors ${
                      draggingId === fixture.id
                        ? 'opacity-45 bg-[#1B2336]'
                        : isSelected
                        ? 'bg-[#171E2E]'
                        : conflict
                        ? 'bg-rose-950/15 hover:bg-rose-950/25'
                        : 'hover:bg-[#111622]'
                    }`}
                  >
                    <td
                      className="py-2.5 pl-4 pr-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={checkedIds.has(fixture.id)}
                        onChange={() => toggleRowCheck(fixture.id)}
                        aria-label={`选择 ${fixture.label}`}
                        className="rounded border-[#343E54] bg-[#131823] text-amber-500 focus:ring-amber-500"
                      />
                    </td>

                    {/* Physical Order / Reorder Controls */}
                    <td
                      className="py-2.5 px-2 font-mono tabular-nums text-slate-400"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1">
                        {isCustomSortable && (
                          <GripVertical
                            className="w-3.5 h-3.5 text-slate-500 cursor-grab shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="w-5 text-slate-300">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        {isCustomSortable && (
                          <div className="flex items-center">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => onMoveFixtureStep(fixture.id, 'up')}
                              aria-label={`上移 ${fixture.label}`}
                              className="p-0.5 text-slate-500 hover:text-amber-300 disabled:opacity-25"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === filteredAndSortedFixtures.length - 1}
                              onClick={() => onMoveFixtureStep(fixture.id, 'down')}
                              aria-label={`下移 ${fixture.label}`}
                              className="p-0.5 text-slate-500 hover:text-amber-300 disabled:opacity-25"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-100">{fixture.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {fixture.manufacturer} · {fixture.model}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-300">
                      {fixture.uid}
                    </td>

                    <td className="py-2.5 px-3 font-mono tabular-nums">
                      <span className="text-slate-400 mr-1.5">U{fixture.universeId}</span>
                      <span
                        className={`font-semibold ${
                          conflict ? 'text-rose-400' : 'text-amber-300'
                        }`}
                      >
                        {String(fixture.dmxAddress).padStart(3, '0')}
                      </span>
                      <span className="text-slate-500">
                        –{String(endCh).padStart(3, '0')} ({personality.channels}ch)
                      </span>
                    </td>

                    <td className="py-2.5 px-3 text-slate-300">{personality.name}</td>

                    <td className="py-2.5 px-3">
                      {!fixture.online ? (
                        <span className="inline-flex items-center gap-1.5 text-rose-400 font-medium">
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>离线超时</span>
                        </span>
                      ) : conflict ? (
                        <span className="inline-flex items-center gap-1.5 text-rose-400 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>{conflict.outOfBounds ? '通道越界' : '地址冲突'}</span>
                        </span>
                      ) : thermal ? (
                        <span className="inline-flex items-center gap-1.5 text-amber-400 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>高温 {fixture.sensors.headTempC}°C</span>
                        </span>
                      ) : fixture.identifyActive ? (
                        <span className="inline-flex items-center gap-1.5 text-cyan-300 font-medium">
                          <Lightbulb className="w-3.5 h-3.5 shrink-0 animate-pulse" />
                          <span>闪烁定位中</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>在线正常</span>
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                      {fixture.online ? (
                        <>
                          <span className={thermal ? 'text-amber-400 font-semibold' : ''}>
                            {fixture.sensors.headTempC}°C
                          </span>
                          <span className="text-slate-600 mx-1.5">/</span>
                          <span className="text-slate-400">
                            {fixture.sensors.fanRpm.toLocaleString()}
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-600">--</span>
                      )}
                    </td>

                    <td
                      className="py-2.5 pl-3 pr-4 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={!fixture.online}
                        onClick={() => onToggleIdentify(fixture.id)}
                        title="发送 RDM Identify 指令使灯具闪烁"
                        className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                          fixture.identifyActive
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                            : 'bg-[#131823] border-[#263042] text-slate-300 hover:text-white'
                        }`}
                      >
                        {fixture.identifyActive ? '停止' : '识别'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
