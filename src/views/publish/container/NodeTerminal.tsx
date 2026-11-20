import { useEffect, useRef, useState } from 'react';
import { Modal, Space, Button, Input, Upload, message, Tooltip } from 'antd';
import { ExpandOutlined, CompressOutlined, DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { localStg } from '@/utils/storage';

/** 把 http(s) 换成 ws(s)，路径沿用 /cicd（nginx 已透传 Upgrade） */
function wsUrl(path: string) {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${path}`;
}

interface ViewProps {
  path: string; // 例如 /cicd/api/linux-machines/1/terminal
  title: string;
  fullscreen?: boolean;
}

function TerminalView({ path, title, fullscreen }: ViewProps) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!boxRef.current) return;
    const term = new Terminal({
      fontSize: 12.5,
      fontFamily: 'var(--zb-font-mono), Menlo, Consolas, monospace',
      cursorBlink: true,
      scrollback: 2000,
      // 终端是 xterm 画布，不能用 CSS 变量；这里给一套单色 + 低饱和 ANSI，
      // 保证日志里的红绿仍可辨，但整体不跳出黑白灰基调。
      theme: {
        background: '#0C0C0E',
        foreground: '#D8D8D3',
        cursor: '#F2F2EF',
        selectionBackground: '#33333A',
        black: '#1A1A1C',
        red: '#B4736C',
        green: '#7E9A86',
        yellow: '#B79A63',
        blue: '#8B9AA3',
        magenta: '#9C8F9E',
        cyan: '#8FA3A6',
        white: '#D8D8D3',
        brightBlack: '#6B6B66',
        brightRed: '#C98A83',
        brightGreen: '#93AE9A',
        brightYellow: '#C9AD77',
        brightBlue: '#A3B1B9',
        brightMagenta: '#B3A6B4',
        brightCyan: '#A6B7BA',
        brightWhite: '#F2F2EF',
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(boxRef.current);
    try {
      fit.fit();
    } catch {
      /* 尺寸为 0 时忽略 */
    }

    const tk = localStg.get<string>('token');
    const qs = tk ? `?token=${encodeURIComponent(tk)}` : '';
    const ws = new WebSocket(wsUrl(`${path}${qs}`));
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      term.writeln(`\x1b[32m已连接 ${title}\x1b[0m`);
      const sizeMsg = (c: number, r: number) => `\u0000resize:${c}:${r}`;
      ws.send(sizeMsg(term.cols, term.rows));
      term.onResize((s) => ws.send(sizeMsg(s.cols, s.rows)));
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') term.write(ev.data);
      else term.write(new Uint8Array(ev.data as ArrayBuffer));
    };
    ws.onerror = () => term.writeln('\x1b[31m连接出错（鉴权失败或网络不可达）\x1b[0m');
    ws.onclose = () => term.writeln('\x1b[33m\r\n[连接已关闭]\x1b[0m');

    const sub = term.onData((d) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(d);
    });
    const refit = () => {
      try {
        fit.fit();
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('resize', refit);
    const ro = new ResizeObserver(refit);
    if (boxRef.current) ro.observe(boxRef.current);

    return () => {
      sub.dispose();
      ro.disconnect();
      window.removeEventListener('resize', refit);
      ws.close();
      term.dispose();
    };
  }, [path, title]);

  return (
    <div
      ref={boxRef}
      style={{ background: '#0d0d0d', padding: 8, borderRadius: 4, height: fullscreen ? 'calc(100vh - 220px)' : 440 }}
    />
  );
}

interface Props {
  open: boolean;
  path?: string;
  title: string;
  machineId?: number;
  container?: string;
  onClose: () => void;
}

/** 节点 / 容器终端弹窗（SSH 通道） */
export default function NodeTerminal({ open, path, title, machineId, container, onClose }: Props) {
  const [full, setFull] = useState(false);
  const [filePath, setFilePath] = useState('/etc/hostname');

  const tokenQs = () => {
    const tk = localStg.get<string>('token') || '';
    return `token=${encodeURIComponent(tk)}`;
  };

  const handleDownload = () => {
    if (!machineId) return;
    const q = new URLSearchParams({ path: filePath });
    if (container) q.set('container', container);
    window.open(`/cicd/api/linux-machines/${machineId}/download?${q.toString()}&${tokenQs()}`, '_blank');
  };

  const handleUpload = async (file: File) => {
    if (!machineId) return false;
    const q = new URLSearchParams({ dir: filePath.endsWith('/') ? filePath : '/tmp' });
    if (container) q.set('container', container);
    q.set('token', localStg.get<string>('token') || '');
    const fd = new FormData();
    fd.append('file', file);
    try {
      const r = await fetch(`/cicd/api/linux-machines/${machineId}/upload?${q.toString()}`, {
        method: 'POST',
        body: fd
      });
      const body = await r.json();
      if (body?.code !== 200) throw new Error(body?.message || `HTTP ${r.status}`);
      message.success(body?.data?.message || '上传完成');
    } catch (e: any) {
      message.error(e?.message || '上传失败');
    }
    return false;
  };

  return (
    <Modal
      title={
        <Space size={8}>
          <span>终端 · {title}</span>
          <Button
            type="text"
            size="small"
            icon={full ? <CompressOutlined /> : <ExpandOutlined />}
            onClick={() => setFull((v) => !v)}
            title={full ? '退出全屏' : '全屏展开'}
          />
        </Space>
      }
      open={open}
      onCancel={() => {
        setFull(false);
        onClose();
      }}
      footer={null}
      width={full ? '98%' : 1000}
      style={full ? { top: 8, maxWidth: '98vw' } : undefined}
      destroyOnClose
      styles={{ body: { paddingTop: 8 } }}
    >
      <Space style={{ marginBottom: 8 }} wrap>
        <Input
          value={filePath}
          onChange={(e) => setFilePath(e.target.value)}
          style={{ width: 300 }}
          placeholder={container ? '容器内路径，如 /etc/hostname' : '节点路径，如 /var/log'}
        />
        <Tooltip title="下载（目录会打包成 tar）">
          <Button icon={<DownloadOutlined />} onClick={handleDownload}>下载</Button>
        </Tooltip>
        <Upload beforeUpload={handleUpload} showUploadList={false}>
          <Tooltip title="上传到上面填的目录（不是目录则落 /tmp）">
            <Button icon={<UploadOutlined />}>上传</Button>
          </Tooltip>
        </Upload>
      </Space>

      {open && path ? <TerminalView path={path} title={title} fullscreen={full} /> : null}
      <div style={{ marginTop: 6, color: 'var(--zb-text-3)', fontSize: 12 }}>
        交互式 SSH 会话（10 分钟自动断开）；容器终端走 docker exec -it。
      </div>
    </Modal>
  );
}
