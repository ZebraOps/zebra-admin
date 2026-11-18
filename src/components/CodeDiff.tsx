import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from 'antd';
import { FullscreenOutlined, FullscreenExitOutlined } from '@ant-design/icons';
import { MergeView } from '@codemirror/merge';
import { EditorState } from '@codemirror/state';
import { EditorView, lineNumbers } from '@codemirror/view';
import { yaml } from '@codemirror/lang-yaml';
import { StreamLanguage } from '@codemirror/language';
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile';
import { groovy } from '@codemirror/legacy-modes/mode/groovy';
import { oneDark } from '@codemirror/theme-one-dark';
import { useThemeStore } from '@/store/theme';
import type { CodeLang } from '@/components/CodeEditor';

/**
 * 两版代码的并排对比（只读）。
 *
 * 用 CodeMirror 官方的 @codemirror/merge：改动行有底色、行号对齐、相同段落可折叠，
 * 比"两段 pre 自己瞪眼看"可靠得多。
 *
 * 左侧固定是旧的（历史版本），右侧是新的（当前模板）——方向写死，避免调用方传反了
 * 让「+」「-」的语义翻过来。
 *
 * 全屏：再套一层 Modal，而不是把当前容器撑大。历史弹窗本身的 body 是自适应高度，
 * 在里面把 diff 拉高会顶破弹窗、滚动条落在错误的那一层；换一个顶层 Modal 才真正
 * 占满屏幕。
 */
type Props = {
  oldValue: string;
  newValue: string;
  language?: CodeLang;
  height?: number;
  oldLabel?: string;
  newLabel?: string;
};

function langExt(language: CodeLang) {
  if (language === 'yaml') return yaml();
  if (language === 'dockerfile') return StreamLanguage.define(dockerFile);
  if (language === 'groovy') return StreamLanguage.define(groovy);
  return [];
}

export default function CodeDiff({
  oldValue, newValue, language = 'text', height = 320,
  oldLabel = '历史版本', newLabel = '当前版本'
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  // 用实际生效的 darkMode：themeScheme 可能是 'auto'（跟随系统），
  // 这时界面已是暗色但 !== 'dark'，CodeMirror 会套浅色主题 → 行号白底、正文深色看不见
  const isDark = useThemeStore((s) => s.darkMode);

  const unchanged = oldValue.trim() === newValue.trim();
  const ext = useMemo(() => langExt(language), [language]);

  useEffect(() => {
    if (!host.current || unchanged) return;
    const readOnly = [EditorState.readOnly.of(true), EditorView.editable.of(false)];
    const theme = isDark ? [oneDark] : [];
    const view = new MergeView({
      a: {
        doc: oldValue,
        extensions: [lineNumbers(), ...readOnly, ...theme, ext].flat()
      },
      b: {
        doc: newValue,
        extensions: [lineNumbers(), ...readOnly, ...theme, ext].flat()
      },
      parent: host.current,
      highlightChanges: true,
      gutter: true,
      // 相同段落超过 4 行就折叠，中间留 3 行上下文：历史模板动辄上百行，
      // 全部铺开反而看不到改动在哪
      collapseUnchanged: { margin: 3, minSize: 4 }
    });
    return () => view.destroy();
    // full 必须在依赖里：切全屏时宿主节点换到新 Modal 里，view 得重建
  }, [oldValue, newValue, ext, isDark, unchanged, full]);

  const heads = (
    <div className="zb-diff__heads">
      <span className="zb-diff__head zb-diff__head--old">{oldLabel}</span>
      <span className="zb-diff__head zb-diff__head--new">{newLabel}</span>
      <button
        type="button"
        className="zb-diff__full"
        title={full ? '退出全屏' : '全屏对比'}
        onClick={() => setFull((v) => !v)}
      >
        {full ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
        {full ? '退出全屏' : '全屏'}
      </button>
    </div>
  );

  if (unchanged) {
    return (
      <div className="zb-diff zb-diff--same" style={{ height }}>
        与当前版本一致，没有差异
      </div>
    );
  }

  const body = (
    <div className="zb-diff">
      {heads}
      <div
        ref={host}
        className="zb-diff__host"
        style={{ height: full ? 'calc(100vh - 210px)' : height }}
        // MergeView 自己往父节点插 DOM，React 不接管这一块
      />
    </div>
  );

  if (!full) return body;

  return (
    <Modal
      open
      title={`${oldLabel} ↔ ${newLabel}`}
      onCancel={() => setFull(false)}
      footer={null}
      width="92vw"
      style={{ top: 16, maxWidth: 1800 }}
      styles={{ body: { paddingTop: 4 } }}
      destroyOnClose
    >
      {body}
    </Modal>
  );
}
