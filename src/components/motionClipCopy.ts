import type { Locale } from '../i18n/translations';

export interface MotionClipCopy {
  button: string;
  title: string;
  hint: string;
  record: string;
  stopRecord: string;
  recording: string;
  labelPlaceholder: string;
  defaultLabel: string;
  empty: string;
  play: string;
  stop: string;
  loop: string;
  exportClip: string;
  deleteClip: string;
  importClip: string;
  importFailed: string;
  importDone: string;
  limitReached: string;
}

export const MOTION_CLIP_COPY: Record<Locale, MotionClipCopy> = {
  'zh-CN': {
    button: '动作片段',
    title: '动作片段',
    hint: '录制当前面捕或手动动作，保存后可随时播放、循环或导出为 JSON 分享。',
    record: '录制动作',
    stopRecord: '完成录制',
    recording: '正在录制',
    labelPlaceholder: '片段名称',
    defaultLabel: '动作片段',
    empty: '暂无动作片段，可录制或导入 JSON 文件。',
    play: '播放',
    stop: '停止',
    loop: '循环',
    exportClip: '导出',
    deleteClip: '删除',
    importClip: '导入 JSON',
    importFailed: '导入失败：文件格式不正确或超出大小限制。',
    importDone: '已导入动作片段。',
    limitReached: '片段数量已达上限（32 个）。',
  },
  'zh-TW': {
    button: '動作片段',
    title: '動作片段',
    hint: '錄製目前面捕或手動動作，儲存後可隨時播放、循環或匯出為 JSON 分享。',
    record: '錄製動作',
    stopRecord: '完成錄製',
    recording: '正在錄製',
    labelPlaceholder: '片段名稱',
    defaultLabel: '動作片段',
    empty: '尚無動作片段，可錄製或匯入 JSON 檔案。',
    play: '播放',
    stop: '停止',
    loop: '循環',
    exportClip: '匯出',
    deleteClip: '刪除',
    importClip: '匯入 JSON',
    importFailed: '匯入失敗：檔案格式不正確或超出大小限制。',
    importDone: '已匯入動作片段。',
    limitReached: '片段數量已達上限（32 個）。',
  },
  en: {
    button: 'Motion clips',
    title: 'Motion clips',
    hint: 'Record face-tracking or manual motion, then replay, loop or export it as a JSON file.',
    record: 'Record motion',
    stopRecord: 'Finish recording',
    recording: 'Recording',
    labelPlaceholder: 'Clip name',
    defaultLabel: 'Motion clip',
    empty: 'No motion clips yet. Record one or import a JSON file.',
    play: 'Play',
    stop: 'Stop',
    loop: 'Loop',
    exportClip: 'Export',
    deleteClip: 'Delete',
    importClip: 'Import JSON',
    importFailed: 'Import failed: invalid file format or file too large.',
    importDone: 'Motion clip imported.',
    limitReached: 'Clip limit reached (32).',
  },
  ja: {
    button: 'モーションクリップ',
    title: 'モーションクリップ',
    hint: '顔トラッキングや手動操作の動きを録画・保存し、再生やループ、JSON 書き出しができます。',
    record: '動きを録画',
    stopRecord: '録画を終了',
    recording: '録画中',
    labelPlaceholder: 'クリップ名',
    defaultLabel: 'モーション',
    empty: 'クリップがありません。録画するか JSON を読み込んでください。',
    play: '再生',
    stop: '停止',
    loop: 'ループ',
    exportClip: '書き出し',
    deleteClip: '削除',
    importClip: 'JSON を読み込む',
    importFailed: '読み込みに失敗しました。形式が正しくないか、サイズが大きすぎます。',
    importDone: 'クリップを読み込みました。',
    limitReached: 'クリップの上限（32 個）に達しました。',
  },
  ko: {
    button: '모션 클립',
    title: '모션 클립',
    hint: '페이스 트래킹이나 수동 동작을 녹화해 저장하고 재생, 반복 또는 JSON 내보내기로 공유하세요.',
    record: '모션 녹화',
    stopRecord: '녹화 완료',
    recording: '녹화 중',
    labelPlaceholder: '클립 이름',
    defaultLabel: '모션 클립',
    empty: '저장된 클립이 없습니다. 녹화하거나 JSON을 가져오세요.',
    play: '재생',
    stop: '정지',
    loop: '반복',
    exportClip: '내보내기',
    deleteClip: '삭제',
    importClip: 'JSON 가져오기',
    importFailed: '가져오기 실패: 파일 형식이 올바르지 않거나 크기가 너무 큽니다.',
    importDone: '모션 클립을 가져왔습니다.',
    limitReached: '클립 한도(32개)에 도달했습니다.',
  },
};
