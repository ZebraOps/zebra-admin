import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** 合并 Tailwind 类名：后写的覆盖先写的同类属性。shadcn 组件的惯例入口。 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
