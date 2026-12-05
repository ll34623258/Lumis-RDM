import {
  ConflictInfo,
  DiagnosticIssue,
  RdmFixture,
} from '../types/rdm';

export function computeArtNetPortAddress(net: number, subNet: number, universe: number): number {
  return ((net & 0x7f) << 8) | ((subNet & 0x0f) << 4) | (universe & 0x0f);
}

export function getActivePersonality(fixture: RdmFixture) {
  return (
    fixture.personalities.find((p) => p.id === fixture.activePersonalityId) ||
    fixture.personalities[0]
  );
}

export function computeUniverseConflicts(fixtures: RdmFixture[]): Map<string, ConflictInfo> {
  const map = new Map<string, ConflictInfo>();
  const byUniverse = new Map<number, RdmFixture[]>();

  fixtures.forEach((f) => {
    const list = byUniverse.get(f.universeId) || [];
    list.push(f);
    byUniverse.set(f.universeId, list);
  });

  fixtures.forEach((f) => {
    const ch = getActivePersonality(f).channels;
    const startA = f.dmxAddress;
    const endA = startA + ch - 1;
    const outOfBounds = endA > 512 || startA < 1;
    const peers = (byUniverse.get(f.universeId) || []).filter((other) => other.id !== f.id);
    const overlappingWithIds: string[] = [];

    peers.forEach((other) => {
      const chB = getActivePersonality(other).channels;
      const startB = other.dmxAddress;
      const endB = startB + chB - 1;
      if (startA <= endB && startB <= endA) {
        overlappingWithIds.push(other.id);
      }
    });

    if (overlappingWithIds.length > 0 || outOfBounds) {
      map.set(f.id, {
        fixtureId: f.id,
        overlappingWithIds,
        outOfBounds,
        endChannel: endA,
      });
    }
  });

  return map;
}

export function isThermalWarning(fixture: RdmFixture): boolean {
  return fixture.online && fixture.sensors.headTempC >= 68;
}

export function findNextFreeAddress(
  universeFixtures: RdmFixture[],
  excludeId: string,
  requiredChannels: number
): number {
  const occupied = new Set<number>();
  universeFixtures
    .filter((f) => f.id !== excludeId)
    .forEach((f) => {
      const ch = getActivePersonality(f).channels;
      for (let i = f.dmxAddress; i < f.dmxAddress + ch; i++) {
        if (i >= 1 && i <= 512) occupied.add(i);
      }
    });

  for (let start = 1; start <= 513 - requiredChannels; start++) {
    let fits = true;
    for (let offset = 0; offset < requiredChannels; offset++) {
      if (occupied.has(start + offset)) {
        fits = false;
        break;
      }
    }
    if (fits) return start;
  }
  return 1;
}

export function buildDiagnosticIssues(
  fixtures: RdmFixture[],
  conflicts: Map<string, ConflictInfo>
): DiagnosticIssue[] {
  const issues: DiagnosticIssue[] = [];

  fixtures.forEach((f) => {
    const conflict = conflicts.get(f.id);
    if (conflict) {
      issues.push({
        id: `issue-conflict-${f.id}`,
        severity: 'critical',
        universeId: f.universeId,
        fixtureId: f.id,
        fixtureLabel: f.label,
        uid: f.uid,
        title: conflict.outOfBounds
          ? `DMX 通道越界 (${f.dmxAddress}–${conflict.endChannel})`
          : `DMX 地址重叠冲突 (起始 ${String(f.dmxAddress).padStart(3, '0')})`,
        detail: conflict.outOfBounds
          ? `当前占用了超过 512 上限的通道，末端通道功能将无法受控。`
          : `与同域内 ${conflict.overlappingWithIds.length} 台设备通道区段重合，会导致灯具动作串扰。`,
        suggestedAction: '一键顺延编址',
        actionType: 'fix_conflict',
      });
    }

    if (!f.online) {
      issues.push({
        id: `issue-offline-${f.id}`,
        severity: 'critical',
        universeId: f.universeId,
        fixtureId: f.id,
        fixtureLabel: f.label,
        uid: f.uid,
        title: 'RDM 心跳无响应 (设备离线)',
        detail: `位于 ${f.splitterPort} 链路第 ${f.chainIndex} 位，最后一次轮询超时，请检查 XLR 信号线或电源空开。`,
        suggestedAction: '重发 RDM 探测',
        actionType: 'ping_device',
      });
    }

    if (f.online && f.sensors.headTempC >= 68) {
      issues.push({
        id: `issue-temp-${f.id}`,
        severity: 'warning',
        universeId: f.universeId,
        fixtureId: f.id,
        fixtureLabel: f.label,
        uid: f.uid,
        title: `灯头温度过高 (${f.sensors.headTempC}°C)`,
        detail: `当前风机转速仅 ${f.sensors.fanRpm} RPM，超出安全阈值 65°C，建议切换至强冷模式或清理进风防尘网。`,
        suggestedAction: '切换强冷散热模式',
        actionType: 'set_cooling',
      });
    }

    if (f.online && f.lampHours >= 1800) {
      issues.push({
        id: `issue-lamp-${f.id}`,
        severity: 'warning',
        universeId: f.universeId,
        fixtureId: f.id,
        fixtureLabel: f.label,
        uid: f.uid,
        title: `光源累计工时接近临界 (${f.lampHours.toLocaleString()} h)`,
        detail: `常规放电泡建议 2,000 小时更换，建议在演前预留备机或安排换泡。`,
        suggestedAction: '查看设备详情',
        actionType: 'inspect',
      });
    }
  });

  return issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'critical' ? -1 : 1));
}
