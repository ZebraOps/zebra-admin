import { useEffect, useMemo, useRef } from 'react';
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
  const isDark = useThemeStore((s) => s.themeScheme) === 'dark';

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
  }, [oldValue, newValue, ext, isDark, unchanged]);

  if (unchanged) {
    return (
      <div className="zb-diff zb-diff--same" style={{ height }}>
        与当前版本一致，没有差异
      </div>
    );
  }

  return (
    <div className="zb-diff">
      <div className="zb-diff__heads">
        <span className="zb-diff__head zb-diff__head--old">{oldLabel}</span>
        <span className="zb-diff__head zb-diff__head--new">{newLabel}</span>
      </div>
      <div
        ref={host}
        className="zb-diff__host"
        style={{ height }}
        // MergeView 自己往父节点插 DOM，React 不接管这一块
      />
    </div>
  );
}
