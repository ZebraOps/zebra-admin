import { vi } from 'vitest';

// jsdom 未实现 URL.createObjectURL / revokeObjectURL，downloadFile 测试需要
if (!('createObjectURL' in URL)) {
  (URL as unknown as { createObjectURL: ReturnType<typeof vi.fn> }).createObjectURL = vi.fn(() => 'blob:fake');
}
if (!('revokeObjectURL' in URL)) {
  (URL as unknown as { revokeObjectURL: ReturnType<typeof vi.fn> }).revokeObjectURL = vi.fn();
}

// jsdom 下 <a>.click() 会触发 "Not implemented: navigation" 噪音；downloadFile 测试只关心副作用
HTMLAnchorElement.prototype.click = vi.fn();
