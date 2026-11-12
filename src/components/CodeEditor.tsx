import { useMemo, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { yaml } from '@codemirror/lang-yaml';
import { StreamLanguage } from '@codemirror/language';
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile';
import { groovy } from '@codemirror/legacy-modes/mode/groovy';
import { Button, Modal, Tooltip } from 'antd';
import { ExpandAltOutlined } from '@ant-design/icons';
import { useThemeStore } from '@/store/theme';

/**
 * 代码编辑框：带语法高亮 + 全屏。
 *
 * 为什么不用 antd 的 TextArea：Dockerfile / Pipeline / 模板 YAML 都是"缩进即语义"，
 * 纯文本框里找不到层级、改一行不知道改哪层。CodeMirror 6 给行号、缩进、高亮和对齐。
 *
 * 语言映射：
 *   yaml       → @codemirror/lang-yaml
 *   dockerfile → @codemirror/legacy-modes/mode/dockerfile
 *   groovy     → @codemirror/legacy-modes/mode/groovy（Jenkinsfile 就是 Groovy）
 *   text       → 不高亮（报错栈、日志这类）
 *
 * 受控组件：value / onChange，可直接放进 antd Form.Item 或 ProForm.Item。
 */
export type CodeLang = 'yaml' | 'dockerfile' | 'groovy' | 'text';

type Props = {
  value?: string;
  onChange?: (v: string) => void;
  language?: CodeLang;
  height?: number;
  readOnly?: boolean;
  placeholder?: string;
  /** 全屏弹窗标题，默认用 language 名 */
  title?: string;
};

function useExtensions(language: CodeLang) {
  return useMemo(() => {
    if (language === 'yaml') return [yaml()];
    if (language === 'dockerfile') return [StreamLanguage.define(dockerFile)];
    if (language === 'groovy') return [StreamLanguage.define(groovy)];
    return [];
  }, [language]);
}

const LANG_LABEL: Record<CodeLang, string> = {
  yaml: 'YAML', dockerfile: 'Dockerfile', groovy: 'Groovy / Jenkinsfile', text: '纯文本'
};

export default function CodeEditor({
  value = '', onChange, language = 'text', height = 220, readOnly = false,
  placeholder, title
}: Props) {
  const extensions = useExtensions(language);
  const isDark = useThemeStore((s) => s.themeScheme) === 'dark';
  const [full, setFull] = useState(false);

  const mirror = (h: number | string) => (
    <CodeMirror
      value={value}
      height={typeof h === 'number' ? `${h}px` : h}
      theme={isDark ? 'dark' : 'light'}
      extensions={extensions}
      editable={!readOnly}
      placeholder={placeholder}
      onChange={(v) => onChange?.(v)}
      basicSetup={{
        lineNumbers: true,
        foldGutter: true,
        highlightActiveLine: !readOnly,
        autocompletion: false,
        // 长行不折行：Dockerfile/Pipeline 按行看，折行会把缩进看乱
        highlightActiveLineGutter: !readOnly
      }}
      style={{ fontSize: 12, border: '1px solid var(--zb-border)', borderRadius: 8, overflow: 'hidden' }}
    />
  );

  return (
    <div className="zb-code">
      <div className="zb-code__bar">
        <span className="zb-code__lang">{LANG_LABEL[language]}</span>
        {/* 只读时也给全屏：历史版本/对比里内容同样要看清楚，只是不能改 */}
        <Tooltip title={readOnly ? '全屏查看（Esc 退出）' : '全屏编辑（Esc 退出）'}>
          <Button size="small" type="text" icon={<ExpandAltOutlined />} onClick={() => setFull(true)}
                  aria-label={readOnly ? '全屏查看' : '全屏编辑'} />
        </Tooltip>
      </div>
      {mirror(height)}
      <Modal
        open={full}
        title={title || `编辑：${LANG_LABEL[language]}`}
        footer={null}
        width="92vw"
        style={{ maxWidth: 1400, top: 24 }}
        onCancel={() => setFull(false)}
        destroyOnClose
      >
        {mirror('74vh')}
      </Modal>
    </div>
  );
}
