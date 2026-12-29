import { demo, loadLab, saveLab, type Lab } from './lab.ts'

export const storeKey = 'jushuo:workspace:v3'
export type PropagationSession = { lab: Lab; error: string }

// A new tab or an immediate reload can observe storage before the lazy view mounts.
// Initialise the journal on entry, without touching a damaged or older copy.
export function openPropagation(): PropagationSession {
  let lab: Lab
  try {
    const current = localStorage.getItem(storeKey)
    const stored = current ?? localStorage.getItem('jushuo:workspace:v2')
    lab = stored ? loadLab(stored) : demo()
    if (current) return { lab, error: '' }
  } catch {
    return { lab: demo(), error: '无法恢复本地记录，已打开校园示例。请导出快照以保存新进度。' }
  }
  try {
    localStorage.setItem(storeKey, saveLab(lab))
    return { lab, error: '' }
  } catch {
    return { lab, error: '浏览器存储空间不足，请导出快照以保存进度。' }
  }
}
