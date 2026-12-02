/**
 * 共享 UI 组件出口。
 *
 * 约定：页面里一律 `import { CommandButton } from '@/components/ui'`，
 * 不要深链到具体文件 —— 以后组件换实现（比如把它挪到一个包里）时，
 * 只需要改这一行，不用全站搜 import 路径。
 */
export { default as CommandButton } from './CommandButton';
export type { CommandButtonProps } from './CommandButton';
export { installGlobalButtonFx } from './particle-button';
