import { useEffect, useMemo, useState } from 'react';
import type { LumisSnapshot } from '../shared/api';
import type {
  ArtNetNetworkConfig,
  ArtNetNode,
  ArtNetPortConfig,
  BatchWritePlanItem,
  ConsoleView,
  NetworkInterfaceInfo,
  RdmFixture,
} from '../shared/types/rdm';
import { computeUniverseConflicts, getActivePersonality } from '../shared/domain/rdm';
import { lumisApi } from './lib/api';
import { TopBar } from './components/TopBar';
import { UniverseSidebar } from './components/UniverseSidebar';
import { DeviceTableView } from './components/DeviceTableView';
import { DmxChannelMapView } from './components/DmxChannelMapView';
import { TopologyView } from './components/TopologyView';
import { ArtNetManagerView } from './components/ArtNetManagerView';
import { DiagnosticsView } from './components/DiagnosticsView';
import { FixtureInspector } from './components/FixtureInspector';

const EMPTY_ARTNET_CONFIG: ArtNetNetworkConfig = {
  adapterName: '未检测到网卡',
  localIp: '0.0.0.0',
  subnetMask: '255.255.255.0',
  udpPort: 6454,
  transmitMode: 'Limited Broadcast (255.255.255.255)',
  artPollIntervalSec: 3,
  rdmOverArtNet: true,
};

export default function App() {
  const [snapshot, setSnapshot] = useState<LumisSnapshot | null>(null);
  const [activeView, setActiveView] = useState<ConsoleView>('devices');
  const [selectedUniverseId, setSelectedUniverseId] = useState<number | 'all'>('all');
  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(null);
  const [noticeText, setNoticeText] = useState<string | null>(null);
  const [networkInterfaces, setNetworkInterfaces] = useState<NetworkInterfaceInfo[]>([]);

  useEffect(() => {
    if (activeView !== 'artnet') return;
    let active = true;
    const loadInterfaces = async () => {
      try {
        const list = await lumisApi.getNetworkInterfaces();
        if (active) setNetworkInterfaces(list);
      } catch {
        // 枚举失败时保留现有列表，不影响 Art-Net 页面渲染
      }
    };
    void loadInterfaces();
    return () => {
      active = false;
    };
  }, [activeView]);

  useEffect(() => {
    let active = true;
    const unsubscribe = lumisApi.subscribe((next) => {
      if (active) setSnapshot(next);
    });

    void lumisApi.getSnapshot().then((initial) => {
      if (active) setSnapshot((prev) => prev ?? initial);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const universes = snapshot?.universes ?? [];
  const fixtures = snapshot?.fixtures ?? [];
  const artNetConfig = snapshot?.artNetConfig ?? EMPTY_ARTNET_CONFIG;
  const artNetNodes = snapshot?.artNetNodes ?? [];
  const packetLogs = snapshot?.packetLogs ?? [];
  const showModeLocked = snapshot?.showModeLocked ?? false;
  const isScanning = snapshot?.isScanning ?? false;

  const conflicts = useMemo(() => computeUniverseConflicts(fixtures), [fixtures]);

  const visibleFixtures = useMemo(() => {
    if (selectedUniverseId === 'all') return fixtures;
    return fixtures.filter((f) => f.universeId === selectedUniverseId);
  }, [fixtures, selectedUniverseId]);

  const selectedFixture = useMemo(
    () => fixtures.find((f) => f.id === selectedFixtureId) || null,
    [fixtures, selectedFixtureId]
  );

  const showToast = (msg: string) => {
    setNoticeText(msg);
    setTimeout(() => {
      setNoticeText((prev) => (prev === msg ? null : prev));
    }, 3600);
  };

  const handleUpdateFixture = (id: string, patch: Partial<RdmFixture>) => {
    void lumisApi.updateFixture(id, patch);
  };

  const handleToggleIdentify = (id: string) => {
    void lumisApi.toggleIdentify(id);
  };

  const handleBatchIdentify = async (ids: string[], active: boolean) => {
    const { count } = await lumisApi.batchIdentify(ids, active);
    showToast(active ? `已开启 ${count} 台设备闪烁定位` : '已停止批量闪烁定位');
  };

  const handleResolveSingleConflict = async (fixtureId: string) => {
    const result = await lumisApi.resolveConflict(fixtureId);
    if (!result) return;
    showToast(
      `已为「${result.fixtureLabel}」自动分配空闲起始地址 ${String(result.address).padStart(3, '0')}`
    );
  };

  const handleAutoPatchUniverse = async (targetUniverseId?: number) => {
    if (showModeLocked) return;
    await lumisApi.autoPatchUniverse(targetUniverseId);
    showToast(
      targetUniverseId
        ? `已完成 U${targetUniverseId} 自动顺延编址，通道冲突已清除`
        : '已完成全网冲突域自动顺延编址'
    );
  };

  const handleScanDiscovery = async () => {
    if (isScanning || showModeLocked) return;
    const { discovered, total } = await lumisApi.scanDiscovery();

    if (discovered) {
      setSelectedUniverseId(discovered.universeId);
      setSelectedFixtureId(discovered.id);
      setActiveView('devices');
      showToast(
        `新发现设备：${discovered.manufacturer} ${discovered.model} (UID ${discovered.uid})，默认地址 001`
      );
      return;
    }

    showToast(`RDM 增量扫描完成 · 共确认 ${total} 台设备在线响应`);
  };

  const handleSetHighCooling = async (fixtureId: string) => {
    if (showModeLocked) return;
    await lumisApi.setHighCooling(fixtureId);
    showToast('已下发 PID 切换至强冷散热模式，灯头温度已回落至安全范围');
  };

  const handlePingDevice = async (fixtureId: string) => {
    await lumisApi.pingDevice(fixtureId);
    showToast('RDM 探测成功：设备心跳已恢复在线');
  };

  const handleExportCsv = () => {
    const header = ['Universe', '灯号', '厂商', '型号', 'RDM UID', '起始地址', '占用通道', '通道模式', '状态'];
    const rows = visibleFixtures.map((f) => {
      const p = getActivePersonality(f);
      const status = !f.online ? '离线' : conflicts.has(f.id) ? '地址冲突' : '在线';
      return [
        `U${f.universeId}`,
        f.label,
        f.manufacturer,
        f.model,
        f.uid,
        String(f.dmxAddress).padStart(3, '0'),
        String(p.channels),
        p.name,
        status,
      ].join(',');
    });
    const csvContent = '\uFEFF' + [header.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lumis-rdm-patch-u${selectedUniverseId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('已导出 DMX 配接表 (.csv)');
  };

  const handleSendArtPoll = async () => {
    const { discovered, onlineCount } = await lumisApi.sendArtPoll();

    if (discovered) {
      showToast(`ArtPollReply 新发现网关节点：${discovered.shortName} (${discovered.ip})`);
      return;
    }

    showToast(`ArtPoll 轮询完成 · ${onlineCount} 台 Art-Net 节点在线`);
  };

  const handleUpdateArtNetNode = async (nodeId: string, patch: Partial<ArtNetNode>) => {
    await lumisApi.updateArtNetNode(nodeId, patch);
    if (patch.ip || patch.shortName) {
      showToast('已向网关节点下发远程配置并同步更新拓扑视图');
    }
  };

  const handleUpdateArtNetPort = (
    nodeId: string,
    portIndex: number,
    patch: Partial<ArtNetPortConfig>
  ) => {
    void lumisApi.updateArtNetPort(nodeId, portIndex, patch);
  };

  const handleFlushNodeTod = async (nodeId: string, portIndex: number) => {
    const node = artNetNodes.find((item) => item.id === nodeId);
    if (!node) return;
    await lumisApi.flushNodeTod(nodeId, portIndex);
    showToast(`已向 ${node.shortName} Port ${portIndex} 发送 ArtTodControl (Flush) 刷新设备表`);
  };

  const handleReorderFixture = (dragId: string, targetId: string) => {
    void lumisApi.reorderFixture(dragId, targetId);
  };

  const handleMoveFixtureStep = (id: string, direction: 'up' | 'down') => {
    const visibleIds = visibleFixtures.map((fixture) => fixture.id);
    void lumisApi.moveFixtureStep(id, direction, visibleIds);
  };

  const handleApplyCustomOrder = async (orderedIds: string[]) => {
    await lumisApi.applyCustomOrder(orderedIds);
    showToast('已将当前排序固化为自定义顺位，可继续微调或直接一键写码');
  };

  const handleBatchWriteAddresses = async (items: BatchWritePlanItem[]) => {
    if (showModeLocked) return;
    const { count } = await lumisApi.batchWriteAddresses(items);
    showToast(`已完成 ${count} 台设备一键 RDM 写码 (SET 0x00F0 DMX_START_ADDRESS)`);
  };

  if (!snapshot) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#090B10] text-sm text-slate-400">
        正在连接 Art-Net 引擎…
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#090B10] text-slate-100 overflow-hidden">
      <TopBar
        activeView={activeView}
        onChangeView={setActiveView}
        onScanDiscovery={handleScanDiscovery}
        isScanning={isScanning}
        showModeLocked={showModeLocked}
      />

      {noticeText && (
        <div
          role="status"
          className="px-6 py-2 bg-[#141A26] border-b border-amber-500/40 text-xs text-amber-200 flex items-center justify-between gap-4 shrink-0"
        >
          <span>{noticeText}</span>
          <button
            type="button"
            onClick={() => setNoticeText(null)}
            className="text-slate-400 hover:text-slate-100 text-xs"
          >
            关闭
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <UniverseSidebar
          universes={universes}
          selectedUniverseId={selectedUniverseId}
          onSelectUniverse={(id) => {
            setSelectedUniverseId(id);
          }}
          fixtures={fixtures}
          conflicts={conflicts}
          showModeLocked={showModeLocked}
          onToggleShowMode={async () => {
            const next = !showModeLocked;
            await lumisApi.setShowModeLocked(next);
            showToast(
              next
                ? '已启用演出锁定模式：暂停后台轮询与参数写入'
                : '已解锁调试模式：恢复 RDM 双向配置'
            );
          }}
        />

        <main className="flex-1 flex flex-col xl:flex-row min-w-0 min-h-0 overflow-hidden">
          {activeView === 'devices' && (
            <DeviceTableView
              fixtures={visibleFixtures}
              conflicts={conflicts}
              selectedFixtureId={selectedFixtureId}
              selectedUniverseId={selectedUniverseId}
              showModeLocked={showModeLocked}
              onSelectFixture={setSelectedFixtureId}
              onToggleIdentify={handleToggleIdentify}
              onAutoPatchConflicts={() =>
                void handleAutoPatchUniverse(
                  selectedUniverseId === 'all' ? undefined : selectedUniverseId
                )
              }
              onBatchIdentify={handleBatchIdentify}
              onReorderFixture={handleReorderFixture}
              onMoveFixtureStep={handleMoveFixtureStep}
              onApplyCustomOrder={handleApplyCustomOrder}
              onBatchWriteAddresses={handleBatchWriteAddresses}
              onExportCsv={handleExportCsv}
            />
          )}

          {activeView === 'dmx512' && (
            <DmxChannelMapView
              universes={universes}
              selectedUniverseId={selectedUniverseId}
              onSelectUniverse={(id) => setSelectedUniverseId(id)}
              fixtures={fixtures}
              conflicts={conflicts}
              selectedFixtureId={selectedFixtureId}
              showModeLocked={showModeLocked}
              onSelectFixture={setSelectedFixtureId}
              onMoveFixtureAddress={(id, addr) => {
                handleUpdateFixture(id, { dmxAddress: addr });
                showToast(`已将起始地址调整为 ${String(addr).padStart(3, '0')}`);
              }}
              onAutoPatchUniverse={(uid) => void handleAutoPatchUniverse(uid)}
            />
          )}

          {activeView === 'topology' && (
            <TopologyView
              universes={universes}
              selectedUniverseId={selectedUniverseId}
              onSelectUniverse={(id) => setSelectedUniverseId(id)}
              fixtures={fixtures}
              conflicts={conflicts}
              selectedFixtureId={selectedFixtureId}
              onSelectFixture={setSelectedFixtureId}
              controllerIp={artNetConfig.localIp}
            />
          )}

          {activeView === 'artnet' && (
            <ArtNetManagerView
              networkConfig={artNetConfig}
              networkInterfaces={networkInterfaces}
              nodes={artNetNodes}
              packetLogs={packetLogs}
              showModeLocked={showModeLocked}
              onClearPacketLogs={() => {
                void lumisApi.clearPacketLogs();
              }}
              onUpdateNetworkConfig={(patch) => {
                void lumisApi.updateNetworkConfig(patch);
              }}
              onSendArtPoll={handleSendArtPoll}
              onUpdateNode={handleUpdateArtNetNode}
              onUpdatePort={handleUpdateArtNetPort}
              onFlushNodeTod={handleFlushNodeTod}
            />
          )}

          {activeView === 'diagnostics' && (
            <DiagnosticsView
              fixtures={fixtures}
              conflicts={conflicts}
              showModeLocked={showModeLocked}
              onSelectFixture={(id) => {
                setSelectedFixtureId(id);
                setActiveView('devices');
              }}
              onResolveConflict={handleResolveSingleConflict}
              onSetHighCooling={handleSetHighCooling}
              onPingDevice={handlePingDevice}
            />
          )}

          {activeView !== 'artnet' && (
            <FixtureInspector
              fixture={selectedFixture}
              conflict={selectedFixture ? conflicts.get(selectedFixture.id) : undefined}
              showModeLocked={showModeLocked}
              onClose={() => setSelectedFixtureId(null)}
              onUpdateFixture={handleUpdateFixture}
              onResolveSingleConflict={handleResolveSingleConflict}
            />
          )}
        </main>
      </div>
    </div>
  );
}
