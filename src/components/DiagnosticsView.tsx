import React, { useState } from 'react';
import {
  Activity,
  Download,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Loader2,
  Wrench,
} from 'lucide-react';
import { ConflictInfo, DiagnosticIssue, RdmFixture } from '../../shared/types/rdm';
import { buildDiagnosticIssues } from '../../shared/domain/rdm';

interface DiagnosticsViewProps {
  fixtures: RdmFixture[];
  conflicts: Map<string, ConflictInfo>;
  showModeLocked: boolean;
  onSelectFixture: (id: string) => void;
  onResolveConflict: (fixtureId: string) => void;
  onSetHighCooling: (fixtureId: string) => void;
  onPingDevice: (fixtureId: string) => void;
}

export const DiagnosticsView: React.FC<DiagnosticsViewProps> = ({
  fixtures,
  conflicts,
  showModeLocked,
  onSelectFixture,
  onResolveConflict,
  onSetHighCooling,
  onPingDevice,
}) => {
  const [isRunningCheck, setIsRunningCheck] = useState(false);
  const [lastCheckTime, setLastCheckTime] = useState<string>('刚刚自动巡检');

  const issues = buildDiagnosticIssues(fixtures, conflicts);
  const criticalCount = issues.filter((i) => i.severity === 'critical').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  const onlineFixtures = fixtures.filter((f) => f.online);
  const avgLatency =
    onlineFixtures.length > 0
      ? onlineFixtures.reduce((sum, f) => sum + f.rdmLatencyMs, 0) / onlineFixtures.length
      : 0;

  const handleRunDiagnostics = () => {
    setIsRunningCheck(true);
    setTimeout(() => {
      setIsRunningCheck(false);
      const now = new Date();
      setLastCheckTime(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(
          2,
          '0'
        )}:${String(now.getSeconds()).padStart(2, '0')} 完成全网体检`
      );
    }, 900);
  };

  const handleExportReport = () => {
    const lines = [
      'Lumis RDM 舞台灯光场前健康巡检报告',
      `生成时间: ${new Date().toLocaleString('zh-CN')}`,
      `受检设备总数: ${fixtures.length} 台 (在线 ${onlineFixtures.length} 台)`,
      `严重问题: ${criticalCount} 项 | 预警提醒: ${warningCount} 项`,
      '------------------------------------------------------------',
      ...issues.map(
        (i, idx) =>
          `${idx + 1}. [${i.severity === 'critical' ? '严重' : '预警'}] U${i.universeId} · ${
            i.fixtureLabel
          } (${i.uid}) — ${i.title}\n   说明: ${i.detail}`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lumis-rdm-inspection-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAction = (issue: DiagnosticIssue) => {
    if (issue.actionType === 'fix_conflict') {
      onResolveConflict(issue.fixtureId);
    } else if (issue.actionType === 'set_cooling') {
      onSetHighCooling(issue.fixtureId);
    } else if (issue.actionType === 'ping_device') {
      onPingDevice(issue.fixtureId);
    } else {
      onSelectFixture(issue.fixtureId);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#090B10] overflow-y-auto">
      {/* Header Toolbar */}
      <div className="p-4 border-b border-[#222938] bg-[#0B0E15] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">场前 RDM 全网健康巡检</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            上次巡检状态：{lastCheckTime} · 检测地址重叠、设备掉线、灯头温升与光源工时
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#131823] border border-[#222938] text-slate-200 hover:border-[#343E54] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>导出巡检报告</span>
          </button>
          <button
            type="button"
            disabled={isRunningCheck || showModeLocked}
            onClick={handleRunDiagnostics}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {isRunningCheck ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>正在扫描传感器...</span>
              </>
            ) : (
              <>
                <Activity className="w-3.5 h-3.5" />
                <span>立即全网体检</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="p-6 space-y-6">
        {/* 4-column Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg border border-[#222938] bg-[#11151E]">
            <div className="text-xs text-slate-400">受检设备总数</div>
            <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-50">
              {fixtures.length}
              <span className="text-xs font-normal text-slate-400 ml-1.5">台</span>
            </div>
          </div>

          <div className="p-4 rounded-lg border border-[#222938] bg-[#11151E]">
            <div className="text-xs text-slate-400">严重冲突 / 离线</div>
            <div
              className={`mt-1.5 text-2xl font-mono font-semibold tabular-nums ${
                criticalCount > 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {criticalCount}
              <span className="text-xs font-normal text-slate-400 ml-1.5">项</span>
            </div>
          </div>

          <div className="p-4 rounded-lg border border-[#222938] bg-[#11151E]">
            <div className="text-xs text-slate-400">高温 / 工时预警</div>
            <div
              className={`mt-1.5 text-2xl font-mono font-semibold tabular-nums ${
                warningCount > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {warningCount}
              <span className="text-xs font-normal text-slate-400 ml-1.5">项</span>
            </div>
          </div>

          <div className="p-4 rounded-lg border border-[#222938] bg-[#11151E]">
            <div className="text-xs text-slate-400">平均 RDM 往返延迟</div>
            <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-50">
              {avgLatency.toFixed(1)}
              <span className="text-xs font-normal text-slate-400 ml-1.5">ms</span>
            </div>
          </div>
        </div>

        {/* Issue List */}
        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-slate-300">
            异常排查与一键修复清单 ({issues.length})
          </h3>

          {issues.length === 0 ? (
            <div className="p-8 rounded-lg border border-emerald-500/30 bg-emerald-950/10 flex flex-col items-center text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mb-2" />
              <div className="text-sm font-semibold text-emerald-200">
                全网设备状态良好，满足开演条件
              </div>
              <p className="mt-1 text-xs text-slate-400">
                未检测到 DMX 地址冲突、设备离线或传感器温度越限问题。
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {issues.map((issue) => (
                <div
                  key={issue.id}
                  onClick={() => onSelectFixture(issue.fixtureId)}
                  className="p-4 rounded-lg border border-[#222938] bg-[#11151E] hover:border-[#323D54] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {issue.severity === 'critical' ? (
                        <span className="inline-flex items-center gap-1 text-rose-400 font-semibold">
                          <XCircle className="w-3.5 h-3.5" />
                          严重异常
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          预警提示
                        </span>
                      )}
                      <span className="text-slate-600">·</span>
                      <span className="font-mono text-slate-300">
                        U{issue.universeId} · {issue.fixtureLabel}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="font-mono text-slate-500">{issue.uid}</span>
                    </div>
                    <div className="text-sm font-semibold text-slate-100">{issue.title}</div>
                    <p className="text-xs text-slate-400 leading-relaxed">{issue.detail}</p>
                  </div>

                  <div
                    className="shrink-0 flex items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={
                        showModeLocked &&
                        (issue.actionType === 'fix_conflict' ||
                          issue.actionType === 'set_cooling')
                      }
                      onClick={() => handleAction(issue)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#182030] border border-[#2B364D] text-slate-100 hover:border-amber-400 hover:text-amber-300 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      <span>{issue.suggestedAction}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
