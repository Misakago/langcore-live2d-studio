import type { Locale } from '../i18n/translations.tsx';
import type { AccessoryAnchor } from './accessoryProtocol.ts';

export interface AccessoryCopy {
  button: string;
  title: string;
  paletteKeywords: string;
  tabRepo: string;
  tabWearing: string;
  tabLocal: string;
  close: string;
  disclaimerTitle: string;
  disclaimerBody: string;
  repoPlaceholder: string;
  repoLoad: string;
  repoLoading: string;
  repoUseTemplate: string;
  repoLoadExample: string;
  repoEmpty: string;
  repoNoItems: string;
  repoLoaded: string;
  repoLoadFailed: string;
  wear: string;
  wearing: string;
  takeOff: string;
  limitReached: string;
  expired: string;
  wearingEmpty: string;
  anchorLabel: string;
  anchors: Record<AccessoryAnchor, string>;
  posX: string;
  posY: string;
  size: string;
  remove: string;
  localHint: string;
  localPick: string;
  localInvalid: string;
  localAdded: string;
  shareHint: string;
}

export const ACCESSORY_COPY: Record<Locale, AccessoryCopy> = {
  'zh-CN': {
    button: '配饰库',
    title: '自定义配饰（GitHub 仓库 / 本地）',
    paletteKeywords: 'accessories配饰挂件github仓库repo试戴',
    tabRepo: 'GitHub 仓库',
    tabWearing: '已佩戴',
    tabLocal: '本地试戴',
    close: '关闭',
    disclaimerTitle: '第三方仓库免责声明',
    disclaimerBody: '第三方 GitHub 仓库素材由对应作者自行托管与维护，本项目不对第三方仓库中的素材内容承担责任。',
    repoPlaceholder: 'owner/repo 或 https://github.com/owner/repo',
    repoLoad: '加载',
    repoLoading: '加载中…',
    repoUseTemplate: '使用官方模板建仓',
    repoLoadExample: '加载官方示例仓库',
    repoEmpty: '输入任意符合模板规范的 GitHub 仓库地址，或通过 URL 参数 ?accessories=owner/repo 自动加载。',
    repoNoItems: '该仓库的 accessories.json 中暂无可用 PNG 配饰。',
    repoLoaded: '已加载 {count} 个配饰',
    repoLoadFailed: '加载失败：{msg}',
    wear: '佩戴',
    wearing: '已佩戴',
    takeOff: '摘下',
    limitReached: '最多同时佩戴 {max} 个配饰',
    expired: '部分失效的外部配饰已自动移除',
    wearingEmpty: '当前未佩戴自定义配饰。可从 GitHub 仓库或本地 PNG 添加。',
    anchorLabel: '锚点',
    anchors: { head: '头部', body: '身体', float: '悬浮' },
    posX: '水平位置',
    posY: '垂直位置',
    size: '大小',
    remove: '移除',
    localHint: '选择本地透明 PNG 直接试戴（仅在浏览器本地生效，不上传服务器）。',
    localPick: '选择透明 PNG',
    localInvalid: '请选择有效的透明 PNG 图片（建议 ≤ 512px）',
    localAdded: '已佩戴本地配饰：{name}',
    shareHint: '分享链接会自动附带 ?accessories={repo}',
  },
  'zh-TW': {
    button: '配飾庫',
    title: '自訂配飾（GitHub 倉庫 / 本地）',
    paletteKeywords: 'accessories配飾掛件github倉庫repo試戴',
    tabRepo: 'GitHub 倉庫',
    tabWearing: '已佩戴',
    tabLocal: '本地試戴',
    close: '關閉',
    disclaimerTitle: '第三方倉庫免責聲明',
    disclaimerBody: '第三方 GitHub 倉庫素材由對應作者自行託管與維護，本專案不對第三方倉庫中的素材內容承擔責任。',
    repoPlaceholder: 'owner/repo 或 https://github.com/owner/repo',
    repoLoad: '載入',
    repoLoading: '載入中…',
    repoUseTemplate: '使用官方範本建倉',
    repoLoadExample: '載入官方範例倉庫',
    repoEmpty: '輸入任意符合範本規範的 GitHub 倉庫位址，或透過 URL 參數 ?accessories=owner/repo 自動載入。',
    repoNoItems: '此倉庫的 accessories.json 中暫無可用 PNG 配飾。',
    repoLoaded: '已載入 {count} 個配飾',
    repoLoadFailed: '載入失敗：{msg}',
    wear: '佩戴',
    wearing: '已佩戴',
    takeOff: '摘下',
    limitReached: '最多同時佩戴 {max} 個配飾',
    expired: '部分失效的外部配飾已自動移除',
    wearingEmpty: '目前未佩戴自訂配飾。可從 GitHub 倉庫或本地 PNG 新增。',
    anchorLabel: '錨點',
    anchors: { head: '頭部', body: '身體', float: '懸浮' },
    posX: '水平位置',
    posY: '垂直位置',
    size: '大小',
    remove: '移除',
    localHint: '選擇本地透明 PNG 直接試戴（僅在瀏覽器本地生效，不上傳伺服器）。',
    localPick: '選擇透明 PNG',
    localInvalid: '請選擇有效的透明 PNG 圖片（建議 ≤ 512px）',
    localAdded: '已佩戴本地配飾：{name}',
    shareHint: '分享連結會自動附帶 ?accessories={repo}',
  },
  en: {
    button: 'Accessories',
    title: 'Custom Accessories (GitHub Repo / Local)',
    paletteKeywords: 'accessories github repo custom hat badge prop try-on',
    tabRepo: 'GitHub Repo',
    tabWearing: 'Wearing',
    tabLocal: 'Local PNG',
    close: 'Close',
    disclaimerTitle: 'Third-Party Content Notice',
    disclaimerBody: 'Third-party GitHub repository assets are hosted and maintained by their authors. LangCore Live2D Studio is not responsible for third-party repository content.',
    repoPlaceholder: 'owner/repo or https://github.com/owner/repo',
    repoLoad: 'Load',
    repoLoading: 'Loading…',
    repoUseTemplate: 'Create repo from template',
    repoLoadExample: 'Load official template repo',
    repoEmpty: 'Enter any GitHub repo matching the template schema, or auto-load via ?accessories=owner/repo.',
    repoNoItems: 'No valid PNG accessories found in this repository’s accessories.json.',
    repoLoaded: 'Loaded {count} accessories',
    repoLoadFailed: 'Load failed: {msg}',
    wear: 'Wear',
    wearing: 'Wearing',
    takeOff: 'Take off',
    limitReached: 'You can wear up to {max} accessories at once',
    expired: 'Removed unreachable third-party accessories',
    wearingEmpty: 'No custom accessories worn yet. Load from a GitHub repo or try a local PNG.',
    anchorLabel: 'Anchor',
    anchors: { head: 'Head', body: 'Body', float: 'Float' },
    posX: 'Horizontal',
    posY: 'Vertical',
    size: 'Size',
    remove: 'Remove',
    localHint: 'Pick a local transparent PNG to try on immediately (stays in your browser, never uploaded).',
    localPick: 'Choose PNG',
    localInvalid: 'Please select a valid transparent PNG image (recommended ≤ 512px)',
    localAdded: 'Wearing local accessory: {name}',
    shareHint: 'Share links automatically include ?accessories={repo}',
  },
  ja: {
    button: 'アクセサリ',
    title: 'カスタムアクセサリ（GitHub / ローカル）',
    paletteKeywords: 'accessoriesアクセサリgithubリポジトリ試着',
    tabRepo: 'GitHub',
    tabWearing: '装着中',
    tabLocal: 'ローカル',
    close: '閉じる',
    disclaimerTitle: 'サードパーティ素材の免責事項',
    disclaimerBody: 'サードパーティの GitHub リポジトリ素材は各作者が管理しています。本プロジェクトは外部リポジトリの内容について責任を負いません。',
    repoPlaceholder: 'owner/repo または https://github.com/owner/repo',
    repoLoad: '読込',
    repoLoading: '読込中…',
    repoUseTemplate: 'テンプレートから作成',
    repoLoadExample: '公式テンプレートを試す',
    repoEmpty: 'GitHub リポジトリを入力するか、URL パラメータ ?accessories=owner/repo で自動読み込みできます。',
    repoNoItems: 'accessories.json に有効な PNG 素材がありません。',
    repoLoaded: '{count} 件のアクセサリを読み込みました',
    repoLoadFailed: '読込失敗：{msg}',
    wear: '装着',
    wearing: '装着中',
    takeOff: '外す',
    limitReached: '同時に装着できるのは最大 {max} 個です',
    expired: '読み込めない外部アクセサリを外しました',
    wearingEmpty: 'カスタムアクセサリは未装着です。GitHub またはローカル PNG から追加できます。',
    anchorLabel: 'アンカー',
    anchors: { head: '頭', body: '体', float: '浮遊' },
    posX: '左右',
    posY: '上下',
    size: 'サイズ',
    remove: '削除',
    localHint: 'ローカルの透過 PNG をブラウザ内だけで試着できます（サーバー送信なし）。',
    localPick: 'PNG を選択',
    localInvalid: '有効な透過 PNG 画像を選択してください（推奨 ≤ 512px）',
    localAdded: 'ローカルアクセサリを装着：{name}',
    shareHint: '共有リンクに ?accessories={repo} が含まれます',
  },
  ko: {
    button: '액세서리',
    title: '커스텀 액세서리 (GitHub / 로컬)',
    paletteKeywords: 'accessories액세서리github저장소소품',
    tabRepo: 'GitHub 저장소',
    tabWearing: '착용 중',
    tabLocal: '로컬 PNG',
    close: '닫기',
    disclaimerTitle: '서드파티 저장소 면책 고지',
    disclaimerBody: '서드파티 GitHub 저장소의 에셋은 해당 작성자가 직접 호스팅하고 관리합니다. 본 프로젝트는 외부 저장소 콘텐츠에 대해 책임을 지지 않습니다.',
    repoPlaceholder: 'owner/repo 또는 https://github.com/owner/repo',
    repoLoad: '불러오기',
    repoLoading: '불러오는 중…',
    repoUseTemplate: '공식 템플릿으로 만들기',
    repoLoadExample: '공식 예시 저장소 열기',
    repoEmpty: 'GitHub 저장소 주소를 입력하거나 ?accessories=owner/repo URL 파라미터로 자동 로드할 수 있습니다.',
    repoNoItems: 'accessories.json에 유효한 PNG 액세서리가 없습니다.',
    repoLoaded: '액세서리 {count}개 불러옴',
    repoLoadFailed: '불러오기 실패: {msg}',
    wear: '착용',
    wearing: '착용 중',
    takeOff: '벗기',
    limitReached: '최대 {max}개까지 동시에 착용할 수 있습니다',
    expired: '접근할 수 없는 외부 액세서리를 제거했습니다',
    wearingEmpty: '착용 중인 커스텀 액세서리가 없습니다. GitHub 저장소나 로컬 PNG에서 추가하세요.',
    anchorLabel: '앵커',
    anchors: { head: '머리', body: '몸', float: '부유' },
    posX: '가로',
    posY: '세로',
    size: '크기',
    remove: '제거',
    localHint: '로컬 투명 PNG를 브라우저 안에서 바로 착용해 보세요(서버 업로드 없음).',
    localPick: 'PNG 선택',
    localInvalid: '유효한 투명 PNG 이미지를 선택해 주세요(권장 ≤ 512px)',
    localAdded: '로컬 액세서리 착용: {name}',
    shareHint: '공유 링크에 ?accessories={repo}가 자동 포함됩니다',
  },
};
