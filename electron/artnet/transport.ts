import dgram from 'node:dgram';

export interface ArtNetTransportOptions {
  port: number;
  onPacket: (packet: Buffer, remote: dgram.RemoteInfo) => void;
  onLog: (line: string) => void;
}

export class ArtNetTransport {
  private socket: dgram.Socket | null = null;
  private port: number;
  private bound = false;
  private readonly onPacket: ArtNetTransportOptions['onPacket'];
  private readonly onLog: ArtNetTransportOptions['onLog'];

  constructor(options: ArtNetTransportOptions) {
    this.port = options.port;
    this.onPacket = options.onPacket;
    this.onLog = options.onLog;
  }

  get canReceive(): boolean {
    return this.bound;
  }

  async start(port = this.port): Promise<boolean> {
    this.stop();
    this.port = port;

    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.socket = socket;

    socket.on('message', (packet, remote) => {
      this.onPacket(packet, remote);
    });

    socket.on('error', (error) => {
      this.onLog(`UDP 监听错误：${error.message}`);
    });

    const bound = await new Promise<boolean>((resolve) => {
      const handleError = (error: Error) => {
        this.onLog(`无法绑定 UDP ${this.port}：${error.message}`);
        this.bound = false;
        resolve(false);
      };

      socket.once('error', handleError);
      socket.bind({ port: this.port, address: '0.0.0.0', exclusive: false }, () => {
        socket.removeListener('error', handleError);
        try {
          socket.setBroadcast(true);
        } catch (error) {
          this.onLog(`无法启用 UDP 广播：${(error as Error).message}`);
        }
        this.bound = true;
        resolve(true);
      });
    });

    if (bound) {
      this.onLog(`Art-Net UDP 已监听 0.0.0.0:${this.port}`);
    }
    return bound;
  }

  stop() {
    if (!this.socket) return;
    try {
      this.socket.close();
    } catch {
      // socket 已关闭时忽略
    }
    this.socket = null;
    this.bound = false;
  }

  send(packet: Buffer, address: string, port = this.port) {
    if (!this.socket) return;
    this.socket.send(packet, 0, packet.length, port, address, (error) => {
      if (error) {
        this.onLog(`UDP 发送失败 → ${address}:${port} · ${error.message}`);
      }
    });
  }

  broadcast(packet: Buffer, address = '255.255.255.255') {
    this.send(packet, address, this.port);
  }
}

export function directedBroadcast(ip: string, subnetMask: string): string | null {
  const ipParts = ip.split('.').map((part) => Number(part));
  const maskParts = subnetMask.split('.').map((part) => Number(part));
  if (ipParts.length !== 4 || maskParts.length !== 4) return null;
  if (ipParts.some((part) => Number.isNaN(part)) || maskParts.some((part) => Number.isNaN(part))) {
    return null;
  }

  const broadcast = ipParts.map((part, index) => (part & maskParts[index]) | (~maskParts[index] & 0xff));
  if (broadcast.join('.') === ip) return null;
  return broadcast.join('.');
}
