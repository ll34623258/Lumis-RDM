# Lumis RDM

舞台灯光 RDM（ANSI E1.20）设备发现、通道编址与场前健康巡检控制台。

当前进度：Electron 桌面壳 + Art-Net UDP 链路 + 真实节点发现 + RDM（ANSI E1.20）TOD 发现与参数读写。

## 开发

```bash
npm install

# Electron 桌面窗口（真实 Art-Net 引擎，仅展示网络中实际发现的设备）
npm run dev:app

# 仅浏览器运行（MOCK 适配器，不启动 UDP，仅用于界面开发）
npm run dev
```

应用不会内置虚拟灯具或虚拟网关。启动后需网络中已有 Art-Net 节点，才能通过扫描发现设备。

## 构建与测试

```bash
npm run lint
npm run test:artnet   # Art-Net / RDM 报文编解码测试
npm run build         # tsc + 前端构建 + Electron 主进程构建
npm run pack:dir      # 生成免安装目录 release/win-unpacked
npm run pack:win      # 生成 Windows 安装包 release/Lumis-RDM-<version>-Setup.exe
npm start             # 启动已构建桌面应用
```

## 目录

```
shared/          共享类型、领域纯函数、LumisApi 契约、状态仓库、IPC 通道
electron/
  artnet/        Art-Net / RDM 编解码、UDP 传输、节点与 RDM 控制器
  engine/        主进程业务引擎（实现 LumisApi）
  ipc.ts         IPC 方法白名单与快照推送
  main.ts        Electron 主进程入口
src/lib/         渲染进程数据适配器（浏览器下回退 MOCK）
src/components/  视图组件
tests/           Art-Net / RDM 协议测试
```

渲染进程通过 preload 暴露的 `window.lumis.api` 调用主进程引擎；主进程在 UDP 6454 上收发 Art-Net 报文，并把节点列表与报文日志以快照形式推送给 UI。浏览器模式自动回退到 `mockApi`，界面行为一致。
