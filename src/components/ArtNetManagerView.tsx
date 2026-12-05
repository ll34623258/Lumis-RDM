import React, { useEffect, useState } from 'react';
import {
  Network,
  Radio,
  RefreshCw,
  Lightbulb,
  Save,
  Terminal,
  CheckCircle2,
  XCircle,
  Sliders,
} from 'lucide-react';
import {
  ArtNetNetworkConfig,
  ArtNetNode,
  ArtNetPortConfig,
  NetworkInterfaceInfo,
} from '../../shared/types/rdm';
import { computeArtNetPortAddress } from '../../shared/domain/rdm';

interface ArtNetManagerViewProps {
  networkConfig: ArtNetNetworkConfig;
  networkInterfaces: NetworkInterfaceInfo[];
  nodes: ArtNetNode[];
  packetLogs: string[];
  showModeLocked: boolean;
  onUpdateNetworkConfig: (patch: Partial<ArtNetNetworkConfig>) => void;
  onSendArtPoll: () => void;
  onUpdateNode: (nodeId: string, patch: Partial<ArtNetNode>) => void;
  onUpdatePort: (nodeId: string, portIndex: number, patch: Partial<ArtNetPortConfig>) => void;
  onFlushNodeTod: (nodeId: string, portIndex: number) => void;
  onClearPacketLogs: () => void;
}

export const ArtNetManagerView: React.FC<ArtNetManagerViewProps> = ({
  networkConfig,
  networkInterfaces,
  nodes,
  packetLogs,
  showModeLocked,
  onUpdateNetworkConfig,
  onSendArtPoll,
  onUpdateNode,
  onUpdatePort,
  onFlushNodeTod,
  onClearPacketLogs,
}) => {
  const [selectedNodeId, setSelectedNodeId] = useState<string>(nodes[0]?.id || '');

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || nodes[0] || null;

  // Draft IP settings for ArtIpProg
  const [draftIp, setDraftIp] = useState<string>(selectedNode?.ip || '');
  const [draftMask, setDraftMask] = useState<string>(selectedNode?.subnetMask || '');
  const [draftShortName, setDraftShortName] = useState<string>(selectedNode?.shortName || '');
  const [draftLongName, setDraftLongName] = useState<string>(selectedNode?.longName || '');

  useEffect(() => {
    if (!selectedNode) return;
    setDraftIp(selectedNode.ip);
    setDraftMask(selectedNode.subnetMask);
    setDraftShortName(selectedNode.shortName);
    setDraftLongName(selectedNode.longName);
  }, [
    selectedNode?.id,
    selectedNode?.ip,
    selectedNode?.subnetMask,
    selectedNode?.shortName,
    selectedNode?.longName,
  ]);

  const handleSelectNode = (node: ArtNetNode) => {
    setSelectedNodeId(node.id);
    setDraftIp(node.ip);
    setDraftMask(node.subnetMask);
    setDraftShortName(node.shortName);
    setDraftLongName(node.longName);
  };

  const handleTriggerPoll = () => {
    onSendArtPoll();
  };

  const handleApplyIpProg = () => {
    if (!selectedNode || showModeLocked) return;
    onUpdateNode(selectedNode.id, {
      ip: draftIp.trim() || selectedNode.ip,
      subnetMask: draftMask.trim() || selectedNode.subnetMask,
    });
  };

  const handleApplyNodeName = () => {
    if (!selectedNode || showModeLocked) return;
    onUpdateNode(selectedNode.id, {
      shortName: draftShortName.trim() || selectedNode.shortName,
      longName: draftLongName.trim() || selectedNode.longName,
    });
  };

  const interfaceStatusText = (iface: NetworkInterfaceInfo) => {
    if (iface.status === 'Disconnected') return ' · 未连接';
    if (iface.status === 'Tentative') return ' · 未就绪';
    if (iface.status && iface.status !== 'Up') return ` · ${iface.status}`;
    return '';
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#090B10] overflow-y-auto">
      {/* Top Art-Net Interface & Protocol Toolbar */}
      <div className="p-4 border-b border-[#222938] bg-[#0B0E15] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Art-Net 4 协议与网络网关管理
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              配置本机 Art-Net 监听网卡、管理局域网 ArtPollReply 节点、远程修改 IP 与 Port-Address 映射
            </p>
          </div>

          <button
            type="button"
            onClick={handleTriggerPoll}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>发送 ArtPoll 发现节点</span>
          </button>
        </div>

        {/* Local Adapter & Art-Net Global Settings */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-1">
          <div className="lg:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">绑定网络接口</label>
            <select
              disabled={showModeLocked}
              value={networkConfig.localIp}
              onChange={(e) => {
                const iface = networkInterfaces.find((item) => item.address === e.target.value);
                if (!iface) return;
                onUpdateNetworkConfig({
                  adapterName: iface.name,
                  localIp: iface.address,
                  subnetMask: iface.netmask,
                });
              }}
              className="w-full bg-[#131823] border border-[#222938] rounded px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
            >
              {!networkInterfaces.some((item) => item.address === networkConfig.localIp) && (
                <option value={networkConfig.localIp}>
                  {networkConfig.adapterName} ({networkConfig.localIp}) · 未检测到
                </option>
              )}
              {networkInterfaces.map((iface) => (
                <option key={`${iface.name}|${iface.address}`} value={iface.address}>
                  {iface.name} · {iface.address} · {iface.netmask}
                  {iface.isVirtual ? ' · 虚拟网卡' : ''}
                  {interfaceStatusText(iface)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">发包广播模式</label>
            <select
              disabled={showModeLocked}
              value={networkConfig.transmitMode}
              onChange={(e) => {
                const mode = e.target.value as ArtNetNetworkConfig['transmitMode'];
                onUpdateNetworkConfig({ transmitMode: mode });
              }}
              className="w-full bg-[#131823] border border-[#222938] rounded px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
            >
              <option value="Directed Broadcast">定向广播 (Directed)</option>
              <option value="Unicast">单播优先 (Unicast)</option>
              <option value="Limited Broadcast (255.255.255.255)">
                全局广播 (255.255.255.255)
              </option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              UDP 端口 / ArtPoll 周期
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                disabled={showModeLocked}
                value={networkConfig.udpPort}
                onChange={(e) =>
                  onUpdateNetworkConfig({ udpPort: Number(e.target.value) || 6454 })
                }
                aria-label="Art-Net UDP 端口"
                className="w-20 bg-[#131823] border border-[#222938] rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
              />
              <select
                disabled={showModeLocked}
                value={networkConfig.artPollIntervalSec}
                onChange={(e) =>
                  onUpdateNetworkConfig({ artPollIntervalSec: Number(e.target.value) })
                }
                aria-label="ArtPoll 轮询周期"
                className="flex-1 bg-[#131823] border border-[#222938] rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
              >
                <option value={2.5}>2.5s</option>
                <option value={3}>3.0s</option>
                <option value={5}>5.0s</option>
                <option value={10}>10s</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              RDM over Art-Net (ArtRdm)
            </label>
            <button
              type="button"
              disabled={showModeLocked}
              onClick={() => {
                const next = !networkConfig.rdmOverArtNet;
                onUpdateNetworkConfig({ rdmOverArtNet: next });
              }}
              className={`w-full px-3 py-1.5 rounded border text-xs font-medium transition-colors text-left flex items-center justify-between disabled:opacity-60 ${
                networkConfig.rdmOverArtNet
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-[#131823] border-[#222938] text-slate-400'
              }`}
            >
              <span>{networkConfig.rdmOverArtNet ? '已开启 ArtRdm' : '仅单向 ArtDmx'}</span>
              <Radio className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Discovered Nodes List + Selected Node Port & IP Config */}
      <div className="p-4 lg:p-6 space-y-6">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Discovered Art-Net Nodes */}
          <div className="xl:col-span-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">
                已发现节点 ArtPollReply ({nodes.length})
              </span>
              <span className="font-mono text-slate-500 tabular-nums">
                {networkConfig.localIp} / {networkConfig.subnetMask}
              </span>
            </div>

            <div className="space-y-2">
              {nodes.map((node) => {
                const isSelected = selectedNode?.id === node.id;
                const activePorts = node.ports.filter((p) => p.direction !== 'Disabled').length;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => handleSelectNode(node)}
                    className={`w-full text-left p-3.5 rounded-lg border transition-colors ${
                      isSelected
                        ? 'bg-[#171E2E] border-amber-500/60'
                        : 'bg-[#11151E] border-[#222938] hover:border-[#343E54]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-100 truncate">
                        {node.shortName}
                      </span>
                      {node.status === 'online' ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-400 shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          在线
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-rose-400 shrink-0">
                          <XCircle className="w-3.5 h-3.5" />
                          离线
                        </span>
                      )}
                    </div>

                    <div className="mt-1 text-xs text-slate-400 truncate">{node.longName}</div>

                    <div className="mt-2.5 pt-2 border-t border-[#1D2434] flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                      <span className="text-amber-300">{node.ip}</span>
                      <span>
                        {activePorts}/{node.ports.length} 端口 · {node.artDmxPacketsPerSec} pkt/s
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Node Detail & Port Matrix */}
          {selectedNode && (
            <div className="xl:col-span-8 space-y-5">
              {/* Node Header & Locate LED */}
              <div className="p-4 rounded-lg border border-[#222938] bg-[#11151E] space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-400 font-mono">
                      <span>MAC {selectedNode.mac}</span>
                      <span>·</span>
                      <span>OEM {selectedNode.oemCode}</span>
                      <span>·</span>
                      <span>{selectedNode.estaCode}</span>
                      <span>·</span>
                      <span>{selectedNode.firmwareVersion}</span>
                    </div>
                    <h3 className="mt-1 text-base font-semibold text-slate-100">
                      {selectedNode.shortName}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !selectedNode.locateLedActive;
                      onUpdateNode(selectedNode.id, { locateLedActive: next });
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
                      selectedNode.locateLedActive
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-[#161C29] border-[#293448] text-slate-200 hover:text-white'
                    }`}
                  >
                    <Lightbulb
                      className={`w-3.5 h-3.5 ${
                        selectedNode.locateLedActive ? 'text-cyan-300 animate-pulse' : ''
                      }`}
                    />
                    <span>
                      {selectedNode.locateLedActive
                        ? '网关指示灯闪烁中 (停止)'
                        : '闪烁网关定位灯 (Locate)'}
                    </span>
                  </button>
                </div>

                {/* Remote ArtAddress & ArtIpProg Form */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#1E2534]">
                  {/* ArtAddress Name Config */}
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                      <Sliders className="w-3.5 h-3.5 text-amber-400" />
                      <span>节点命名 (ArtAddress)</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      <input
                        type="text"
                        maxLength={17}
                        disabled={showModeLocked}
                        value={draftShortName}
                        onChange={(e) => setDraftShortName(e.target.value)}
                        placeholder="Short Name (≤17字符)"
                        className="bg-[#0C0F16] border border-[#222938] rounded px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={63}
                          disabled={showModeLocked}
                          value={draftLongName}
                          onChange={(e) => setDraftLongName(e.target.value)}
                          placeholder="Long Name 描述"
                          className="flex-1 bg-[#0C0F16] border border-[#222938] rounded px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
                        />
                        <button
                          type="button"
                          disabled={showModeLocked}
                          onClick={handleApplyNodeName}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#182030] border border-[#2A354A] text-xs font-medium text-slate-200 hover:border-amber-400 hover:text-amber-300 disabled:opacity-50 shrink-0"
                        >
                          <Save className="w-3 h-3" />
                          <span>写入</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* ArtIpProg Remote IP Config */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                        <Network className="w-3.5 h-3.5 text-amber-400" />
                        <span>远程 IP 配置 (ArtIpProg)</span>
                      </div>
                      <button
                        type="button"
                        disabled={showModeLocked}
                        onClick={() => {
                          const nextDhcp = !selectedNode.dhcpEnabled;
                          onUpdateNode(selectedNode.id, { dhcpEnabled: nextDhcp });
                        }}
                        className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                          selectedNode.dhcpEnabled
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            : 'bg-[#0C0F16] border-[#263042] text-slate-400'
                        }`}
                      >
                        {selectedNode.dhcpEnabled ? 'DHCP 自动' : '静态 IP'}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        disabled={showModeLocked || selectedNode.dhcpEnabled}
                        value={draftIp}
                        onChange={(e) => setDraftIp(e.target.value)}
                        placeholder="IP 地址"
                        className="bg-[#0C0F16] border border-[#222938] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-50"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          disabled={showModeLocked || selectedNode.dhcpEnabled}
                          value={draftMask}
                          onChange={(e) => setDraftMask(e.target.value)}
                          placeholder="子网掩码"
                          className="flex-1 min-w-0 bg-[#0C0F16] border border-[#222938] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-50"
                        />
                        <button
                          type="button"
                          disabled={showModeLocked}
                          onClick={handleApplyIpProg}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#182030] border border-[#2A354A] text-xs font-medium text-slate-200 hover:border-amber-400 hover:text-amber-300 disabled:opacity-50 shrink-0"
                        >
                          <Save className="w-3 h-3" />
                          <span>应用</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Port Matrix Table (Net / Sub-Net / Universe / RDM / Merge / Rate) */}
              <div className="rounded-lg border border-[#222938] bg-[#11151E] overflow-hidden">
                <div className="px-4 py-3 border-b border-[#1E2534] flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-200">
                    DMX 物理端口与 Art-Net Port-Address 映射
                  </h4>
                  <span className="text-[11px] font-mono text-slate-400">
                    Net (0–127) : Sub-Net (0–15) : Universe (0–15)
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[680px]">
                    <thead className="bg-[#0D1017] border-b border-[#1E2534] text-[11px] font-medium text-slate-400">
                      <tr>
                        <th className="py-2.5 px-3">端口</th>
                        <th className="py-2.5 px-3">方向 / 协议</th>
                        <th className="py-2.5 px-3">Net : Sub : Uni</th>
                        <th className="py-2.5 px-3">绝对 Port-Addr</th>
                        <th className="py-2.5 px-3">RDM / TOD</th>
                        <th className="py-2.5 px-3">合并 / 帧率</th>
                        <th className="py-2.5 px-3 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1A202D] text-xs">
                      {selectedNode.ports.map((port) => {
                        const portAddr = computeArtNetPortAddress(
                          port.net,
                          port.subNet,
                          port.universe
                        );
                        return (
                          <tr key={port.portIndex} className="hover:bg-[#151A26]">
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-100">
                                Port {port.portIndex}
                              </div>
                              <div className="text-[11px] text-slate-400 truncate max-w-[140px]">
                                {port.label}
                              </div>
                            </td>

                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-1.5">
                                <select
                                  disabled={showModeLocked}
                                  value={port.direction}
                                  onChange={(e) => {
                                    const dir = e.target.value as ArtNetPortConfig['direction'];
                                    onUpdatePort(selectedNode.id, port.portIndex, {
                                      direction: dir,
                                    });
                                  }}
                                  className="bg-[#0C0F16] border border-[#222938] rounded px-1.5 py-1 text-xs text-slate-200 focus:outline-none"
                                >
                                  <option value="Output">输出 Out</option>
                                  <option value="Input">输入 In</option>
                                  <option value="Disabled">禁用</option>
                                </select>
                                <select
                                  disabled={showModeLocked || port.direction === 'Disabled'}
                                  value={port.protocol}
                                  onChange={(e) => {
                                    const proto = e.target.value as ArtNetPortConfig['protocol'];
                                    onUpdatePort(selectedNode.id, port.portIndex, {
                                      protocol: proto,
                                    });
                                  }}
                                  className="bg-[#0C0F16] border border-[#222938] rounded px-1.5 py-1 text-xs text-slate-200 focus:outline-none disabled:opacity-40"
                                >
                                  <option value="Art-Net 4">Art-Net 4</option>
                                  <option value="sACN">sACN</option>
                                </select>
                              </div>
                            </td>

                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-1 font-mono tabular-nums">
                                <input
                                  type="number"
                                  min={0}
                                  max={127}
                                  disabled={showModeLocked || port.direction === 'Disabled'}
                                  value={port.net}
                                  onChange={(e) =>
                                    onUpdatePort(selectedNode.id, port.portIndex, {
                                      net: Math.max(0, Math.min(127, Number(e.target.value) || 0)),
                                    })
                                  }
                                  aria-label="Art-Net Net"
                                  className="w-11 bg-[#0C0F16] border border-[#222938] rounded px-1.5 py-1 text-center text-xs text-slate-100 disabled:opacity-40"
                                />
                                <span className="text-slate-500">:</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={15}
                                  disabled={showModeLocked || port.direction === 'Disabled'}
                                  value={port.subNet}
                                  onChange={(e) =>
                                    onUpdatePort(selectedNode.id, port.portIndex, {
                                      subNet: Math.max(
                                        0,
                                        Math.min(15, Number(e.target.value) || 0)
                                      ),
                                    })
                                  }
                                  aria-label="Art-Net Sub-Net"
                                  className="w-10 bg-[#0C0F16] border border-[#222938] rounded px-1.5 py-1 text-center text-xs text-slate-100 disabled:opacity-40"
                                />
                                <span className="text-slate-500">:</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={15}
                                  disabled={showModeLocked || port.direction === 'Disabled'}
                                  value={port.universe}
                                  onChange={(e) =>
                                    onUpdatePort(selectedNode.id, port.portIndex, {
                                      universe: Math.max(
                                        0,
                                        Math.min(15, Number(e.target.value) || 0)
                                      ),
                                    })
                                  }
                                  aria-label="Art-Net Universe"
                                  className="w-10 bg-[#0C0F16] border border-[#222938] rounded px-1.5 py-1 text-center text-xs text-amber-300 font-semibold disabled:opacity-40"
                                />
                              </div>
                            </td>

                            <td className="py-2.5 px-3 font-mono tabular-nums">
                              <span className="text-slate-200">
                                0x{portAddr.toString(16).toUpperCase().padStart(4, '0')}
                              </span>
                              <span className="text-slate-500 ml-1.5">(U{portAddr + 1})</span>
                            </td>

                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={showModeLocked || port.direction !== 'Output'}
                                  onClick={() => {
                                    const nextRdm = !port.rdmEnabled;
                                    onUpdatePort(selectedNode.id, port.portIndex, {
                                      rdmEnabled: nextRdm,
                                    });
                                  }}
                                  className={`px-2 py-1 rounded text-[11px] font-medium border disabled:opacity-40 ${
                                    port.rdmEnabled && port.direction === 'Output'
                                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                      : 'bg-[#0C0F16] border-[#263042] text-slate-400'
                                  }`}
                                >
                                  {port.rdmEnabled ? 'RDM 开' : 'RDM 关'}
                                </button>
                                <span className="font-mono tabular-nums text-[11px] text-slate-400">
                                  {port.todDeviceCount} UID
                                </span>
                              </div>
                            </td>

                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={showModeLocked || port.direction !== 'Output'}
                                  onClick={() => {
                                    const nextMerge = port.mergeMode === 'HTP' ? 'LTP' : 'HTP';
                                    onUpdatePort(selectedNode.id, port.portIndex, {
                                      mergeMode: nextMerge,
                                    });
                                  }}
                                  className="px-2 py-1 rounded bg-[#0C0F16] border border-[#222938] text-[11px] font-mono text-slate-200 hover:border-amber-400 disabled:opacity-40"
                                >
                                  {port.mergeMode}
                                </button>
                                <span className="font-mono tabular-nums text-[11px] text-slate-400">
                                  {port.refreshRateHz}Hz
                                </span>
                              </div>
                            </td>

                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                disabled={
                                  showModeLocked ||
                                  port.direction !== 'Output' ||
                                  !port.rdmEnabled
                                }
                                onClick={() => {
                                  onFlushNodeTod(selectedNode.id, port.portIndex);
                                }}
                                className="px-2.5 py-1 rounded bg-[#161C29] border border-[#293448] text-[11px] font-medium text-slate-200 hover:border-amber-400 hover:text-amber-300 disabled:opacity-35 whitespace-nowrap"
                              >
                                刷新 TOD
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Art-Net Packet Monitor Log */}
              <div className="rounded-lg border border-[#222938] bg-[#0B0E15] p-3.5">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                    <Terminal className="w-3.5 h-3.5 text-amber-400" />
                    <span>Art-Net 协议报文交互记录 (UDP {networkConfig.udpPort})</span>
                  </div>
                  <button
                    type="button"
                    onClick={onClearPacketLogs}
                    className="text-[11px] text-slate-500 hover:text-slate-300"
                  >
                    清空记录
                  </button>
                </div>
                {packetLogs.length === 0 ? (
                  <div className="text-xs text-slate-500 py-2">
                    暂无新报文，操作上方配置或点击「发送 ArtPoll」查看实时报文交互。
                  </div>
                ) : (
                  <div className="space-y-1 font-mono text-[11px] text-slate-300 max-h-32 overflow-y-auto">
                    {packetLogs.map((line, i) => (
                      <div key={i} className="leading-relaxed text-slate-300/90">
                        {line}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
