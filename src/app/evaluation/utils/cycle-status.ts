import { CycleStatus } from '../models/evaluation.models';

/** 週期狀態的顯示：文字＋圖示＋色調（對應 .app-status 的 approved／pending） */
export const CYCLE_STATUS_VIEW: Record<CycleStatus, { label: string; icon: string; tone: string }> = {
  active: { label: '進行中', icon: 'radio_button_checked', tone: 'approved' },
  expired_pending: { label: '已截止，待確認', icon: 'hourglass_bottom', tone: 'pending' },
  closed: { label: '已關閉', icon: 'lock', tone: '' },
};
