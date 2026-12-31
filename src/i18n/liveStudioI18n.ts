import type { Locale } from './translations';
import type { LiveStudioExpressionId } from '../engine/liveStudioExpressions';
import type { ScenicBackdropId } from '../stage/scenicBackdrops';

export interface LiveStudioStrings {
  brandSuffix: string;
  shortcuts: string;
  resetAll: string;
  pause: string;
  resume: string;
  liveBadge: string;
  pausedBadge: string;
  snapshot: string;
  fullscreen: string;
  exitFullscreen: string;
  uploadBackground: string;
  zoomOut: string;
  zoomIn: string;
  tabExpression: string;
  tabPerformance: string;
  tabAdjust: string;
  followCursor: string;
  autoBlink: string;
  simulateSpeech: string;
  micLipSync: string;
  cameraTracking: string;
  stopCamera: string;
  privacyMode: string;
  calibrate: string;
  modeTitle: string;
  modeCursor: string;
  modeDemo: string;
  modeManual: string;
  modeGyro: string;
  headPadTitle: string;
  vowelsTitle: string;
  extraExpressionsTitle: string;
  propsTitle: string;
  subParams: string;
  subPhysics: string;
  subLayers: string;
  subTools: string;
  wireframe: string;
  exportRig: string;
  exportCubism: string;
  openMoreTools: string;
  expressions: Record<LiveStudioExpressionId, string>;
  backdrops: Record<ScenicBackdropId, string>;
}

const ZH_TW: LiveStudioStrings = {
  brandSuffix: 'Live Studio',
  shortcuts: '快捷鍵',
  resetAll: '重設',
  pause: '暫停',
  resume: '繼續',
  liveBadge: 'LIVE',
  pausedBadge: 'PAUSED',
  snapshot: '截圖',
  fullscreen: '全螢幕',
  exitFullscreen: '退出全螢幕',
  uploadBackground: '上傳自訂背景',
  zoomOut: '縮小',
  zoomIn: '放大',
  tabExpression: '表情',
  tabPerformance: '演出',
  tabAdjust: '調整',
  followCursor: '跟隨游標',
  autoBlink: '自動眨眼',
  simulateSpeech: '模擬說話',
  micLipSync: '麥克風對嘴',
  cameraTracking: '鏡頭追蹤',
  stopCamera: '停止追蹤',
  privacyMode: '隱私模式',
  calibrate: '校準',
  modeTitle: '互動演出模式',
  modeCursor: '跟隨游標',
  modeDemo: '自動演出（轉頭／轉圈）',
  modeManual: '手動定姿',
  modeGyro: '陀螺儀',
  headPadTitle: '快速轉頭方向',
  vowelsTitle: 'AIUEO 母音嘴型',
  extraExpressionsTitle: '角色專屬表情',
  propsTitle: '角色配件',
  subParams: '參數',
  subPhysics: '物理',
  subLayers: '圖層',
  subTools: '進階',
  wireframe: '網格線框',
  exportRig: '匯出 rig.json',
  exportCubism: '匯出 Cubism 包',
  openMoreTools: '進階工具與套件管理',
  expressions: {
    default: '自然',
    happy: '微笑',
    wink_l: '左眨眼',
    wink_r: '右眨眼',
    surprised: '驚訝',
    confused: '困惑',
    sad: '難過',
    shy: '害羞',
    sleepy: '想睡',
  },
  backdrops: {
    'sunlit-town': '晴空街景',
    'cozy-cafe': '暖陽咖啡',
    'sunset-lane': '黃昏小徑',
    'twilight-city': '星夜街燈',
    transparent: '透明背景',
  },
};

const ZH_CN: LiveStudioStrings = {
  brandSuffix: 'Live Studio',
  shortcuts: '快捷键',
  resetAll: '重设',
  pause: '暂停',
  resume: '继续',
  liveBadge: 'LIVE',
  pausedBadge: 'PAUSED',
  snapshot: '截图',
  fullscreen: '全屏',
  exitFullscreen: '退出全屏',
  uploadBackground: '上传自定义背景',
  zoomOut: '缩小',
  zoomIn: '放大',
  tabExpression: '表情',
  tabPerformance: '演出',
  tabAdjust: '调整',
  followCursor: '跟随光标',
  autoBlink: '自动眨眼',
  simulateSpeech: '模拟说话',
  micLipSync: '麦克风对嘴',
  cameraTracking: '镜头追踪',
  stopCamera: '停止追踪',
  privacyMode: '隐私模式',
  calibrate: '校准',
  modeTitle: '互动演出模式',
  modeCursor: '跟随光标',
  modeDemo: '自动演出（转头／转圈）',
  modeManual: '手动定姿',
  modeGyro: '陀螺仪',
  headPadTitle: '快速转头方向',
  vowelsTitle: 'AIUEO 元音口型',
  extraExpressionsTitle: '角色专属表情',
  propsTitle: '角色配件',
  subParams: '参数',
  subPhysics: '物理',
  subLayers: '图层',
  subTools: '进阶',
  wireframe: '网格线框',
  exportRig: '导出 rig.json',
  exportCubism: '导出 Cubism 包',
  openMoreTools: '进阶工具与扩展包',
  expressions: {
    default: '自然',
    happy: '微笑',
    wink_l: '左眨眼',
    wink_r: '右眨眼',
    surprised: '惊讶',
    confused: '困惑',
    sad: '难过',
    shy: '害羞',
    sleepy: '想睡',
  },
  backdrops: {
    'sunlit-town': '晴空街景',
    'cozy-cafe': '暖阳咖啡',
    'sunset-lane': '黄昏小径',
    'twilight-city': '星夜街灯',
    transparent: '透明背景',
  },
};

const EN: LiveStudioStrings = {
  brandSuffix: 'Live Studio',
  shortcuts: 'Shortcuts',
  resetAll: 'Reset',
  pause: 'Pause',
  resume: 'Resume',
  liveBadge: 'LIVE',
  pausedBadge: 'PAUSED',
  snapshot: 'Snapshot',
  fullscreen: 'Fullscreen',
  exitFullscreen: 'Exit Fullscreen',
  uploadBackground: 'Upload Custom Background',
  zoomOut: 'Zoom Out',
  zoomIn: 'Zoom In',
  tabExpression: 'Expressions',
  tabPerformance: 'Perform',
  tabAdjust: 'Adjust',
  followCursor: 'Follow Cursor',
  autoBlink: 'Auto Blink',
  simulateSpeech: 'Simulate Talk',
  micLipSync: 'Mic Lip-Sync',
  cameraTracking: 'Face Track',
  stopCamera: 'Stop Track',
  privacyMode: 'Privacy Mode',
  calibrate: 'Calibrate',
  modeTitle: 'Motion Mode',
  modeCursor: 'Follow Cursor',
  modeDemo: 'Auto Demo (Turn / Orbit)',
  modeManual: 'Manual Pose',
  modeGyro: 'Gyroscope',
  headPadTitle: 'Head Direction',
  vowelsTitle: 'AIUEO Vowels',
  extraExpressionsTitle: 'Character Expressions',
  propsTitle: 'Character Props',
  subParams: 'Params',
  subPhysics: 'Physics',
  subLayers: 'Layers',
  subTools: 'More',
  wireframe: 'Wireframe Mesh',
  exportRig: 'Export rig.json',
  exportCubism: 'Export Cubism ZIP',
  openMoreTools: 'More Tools & Extensions',
  expressions: {
    default: 'Neutral',
    happy: 'Smile',
    wink_l: 'Left Wink',
    wink_r: 'Right Wink',
    surprised: 'Surprised',
    confused: 'Confused',
    sad: 'Sad',
    shy: 'Shy',
    sleepy: 'Sleepy',
  },
  backdrops: {
    'sunlit-town': 'Sunlit Street',
    'cozy-cafe': 'Warm Cafe',
    'sunset-lane': 'Sunset Lane',
    'twilight-city': 'Twilight City',
    transparent: 'Transparent',
  },
};

const JA: LiveStudioStrings = {
  brandSuffix: 'Live Studio',
  shortcuts: 'ショートカット',
  resetAll: 'リセット',
  pause: '一時停止',
  resume: '再開',
  liveBadge: 'LIVE',
  pausedBadge: 'PAUSED',
  snapshot: '撮影',
  fullscreen: '全画面',
  exitFullscreen: '全画面終了',
  uploadBackground: '背景画像をアップロード',
  zoomOut: '縮小',
  zoomIn: '拡大',
  tabExpression: '表情',
  tabPerformance: '演出',
  tabAdjust: '調整',
  followCursor: 'カーソル追従',
  autoBlink: '自動まばたき',
  simulateSpeech: '発話テスト',
  micLipSync: 'マイクリップシンク',
  cameraTracking: 'カメラ追跡',
  stopCamera: '追跡停止',
  privacyMode: 'プライバシー',
  calibrate: 'キャリブレーション',
  modeTitle: 'モーションモード',
  modeCursor: 'カーソル追従',
  modeDemo: '自動デモ演出',
  modeManual: '手動ポーズ',
  modeGyro: 'ジャイロ',
  headPadTitle: '顔の向き',
  vowelsTitle: 'AIUEO 母音',
  extraExpressionsTitle: 'キャラ専用表情',
  propsTitle: 'アクセサリー',
  subParams: 'パラメータ',
  subPhysics: '物理',
  subLayers: 'レイヤー',
  subTools: '詳細',
  wireframe: 'ワイヤーフレーム',
  exportRig: 'rig.json を書き出し',
  exportCubism: 'Cubism ZIP 書き出し',
  openMoreTools: '詳細ツール・拡張',
  expressions: {
    default: '自然',
    happy: '微笑み',
    wink_l: '左ウィンク',
    wink_r: '右ウィンク',
    surprised: '驚き',
    confused: '困惑',
    sad: '悲しみ',
    shy: '照れ',
    sleepy: '眠い',
  },
  backdrops: {
    'sunlit-town': '晴天の街並み',
    'cozy-cafe': 'カフェ室内',
    'sunset-lane': '夕暮れの路地',
    'twilight-city': '夜景ライト',
    transparent: '透過背景',
  },
};

const KO: LiveStudioStrings = {
  brandSuffix: 'Live Studio',
  shortcuts: '단축키',
  resetAll: '초기화',
  pause: '일시정지',
  resume: '계속',
  liveBadge: 'LIVE',
  pausedBadge: 'PAUSED',
  snapshot: '스크린샷',
  fullscreen: '전체화면',
  exitFullscreen: '전체화면 종료',
  uploadBackground: '배경 이미지 업로드',
  zoomOut: '축소',
  zoomIn: '확대',
  tabExpression: '표정',
  tabPerformance: '연출',
  tabAdjust: '조정',
  followCursor: '커서 따라가기',
  autoBlink: '자동 눈 깜빡임',
  simulateSpeech: '말하기 시뮬',
  micLipSync: '마이크 립싱크',
  cameraTracking: '카메라 추적',
  stopCamera: '추적 중지',
  privacyMode: '프라이버시',
  calibrate: '보정',
  modeTitle: '모션 모드',
  modeCursor: '커서 따라가기',
  modeDemo: '자동 데모 연출',
  modeManual: '수동 포즈',
  modeGyro: '자이로',
  headPadTitle: '고개 방향',
  vowelsTitle: 'AIUEO 모음 입모양',
  extraExpressionsTitle: '캐릭터 전용 표정',
  propsTitle: '캐릭터 소품',
  subParams: '파라미터',
  subPhysics: '물리',
  subLayers: '레이어',
  subTools: '더보기',
  wireframe: '와이어프레임',
  exportRig: 'rig.json 내보내기',
  exportCubism: 'Cubism ZIP 내보내기',
  openMoreTools: '고급 도구 및 확장',
  expressions: {
    default: '자연',
    happy: '미소',
    wink_l: '왼쪽 윙크',
    wink_r: '오른쪽 윙크',
    surprised: '놀람',
    confused: '당황',
    sad: '슬픔',
    shy: '수줍음',
    sleepy: '졸림',
  },
  backdrops: {
    'sunlit-town': '맑은 거리',
    'cozy-cafe': '따뜻한 카페',
    'sunset-lane': '노을 골목',
    'twilight-city': '밤거리 불빛',
    transparent: '투명 배경',
  },
};

export const LIVE_STUDIO_I18N: Readonly<Record<Locale, LiveStudioStrings>> = {
  'zh-TW': ZH_TW,
  'zh-CN': ZH_CN,
  en: EN,
  ja: JA,
  ko: KO,
};
