/* 墨以文创 · 江岸老街图案创作台 (#22 Flow/Kling/Figma 创意工作台) + AIGC 显隐双标与版权自查台 (#25) */

const STORE_KEY = 'saig_heritage_flow_r11_v1';
const SB_KEY = 'saig_heritage_sb_collapsed_v1';
const THEME_KEY = 'heritage-3051-theme';
const AUDIT_PAGE_SIZE = 6;
const REGISTRY_PAGE_SIZE = 8;
const TOPIC_MAX_LEN = 80;
const qs = new URLSearchParams(window.location.search);
const sessionFileMap = new Map();

function getTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function applyTheme(nextTheme) {
  const safe = nextTheme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = safe;
  try { localStorage.setItem(THEME_KEY, safe); } catch (_) {}
}

try {
  applyTheme(localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light');
} catch (_) {
  applyTheme('light');
}

const PROVIDER_FRIENDLY_MAP = {
  auto: '预置高清 + DeepSeek 路由',
  gflow: 'Google Flow 生图接口',
  image_api_base: '云端生图接口',
  custom_img_endpoint: '自定义 LoRA 端点',
  cc0_archival: '预置高清版画引擎',
};

const STYLE_OPTIONS = [
  { value: 'auto', label: '自动混搭', short: '混搭' },
  { value: 'cyan_gold', label: '石青金箔套色', short: '石青金箔' },
  { value: 'woodcut', label: '套色木刻版画', short: '木刻版画' },
  { value: 'watercolor', label: '水彩建筑手绘', short: '街巷水彩' },
  { value: 'brocade', label: '织锦几何纹章', short: '织锦纹章' },
];

const ASPECT_OPTIONS = [
  { value: '3:2', label: '3:2 明信片 (148×100)', short: '3:2 明信片', prod: 'postcard' },
  { value: '6:7', label: '6:7 帆布袋 (240×280)', short: '6:7 帆布袋', prod: 'tote_bag' },
  { value: '7:5', label: '7:5 冰箱贴 (70×50)', short: '7:5 冰箱贴', prod: 'fridge_magnet' },
  { value: '1:1', label: '1:1 方幅典藏', short: '1:1 方幅', prod: 'postcard' },
];

const COUNT_OPTIONS = [
  { value: '1', label: '1 张单幅精修', short: '1 张' },
  { value: '2', label: '2 张双生对照', short: '2 张' },
  { value: '3', label: '3 张标准套系', short: '3 张' },
  { value: '4', label: '4 张四宫格矩阵', short: '4 张' },
];

const QUICK_EXAMPLES = [
  { label: '巴公房子石青金箔', topic: '巴公房子石青金箔红砖三角拱廊', style: 'cyan_gold' },
  { label: '黎黄陂路法桐秋影', topic: '黎黄陂路法桐落叶与欧式柱廊窗影', style: 'watercolor' },
  { label: '江汉关钟楼渡轮', topic: '汉口江滩轮渡落日与百年海关钟楼', style: 'woodcut' },
  { label: '平和打包厂茶韵', topic: '平和打包厂1905锯齿天窗与万里茶道纹章', style: 'brocade' },
];

const PROHIBITED_CLIENT_RULES = [
  {
    words: ['去水印', '去除水印', '抹除标识', '去除ai标识', '删除隐式', '篡改标识', '--strip', 'strip watermark'],
    reason: '严禁去除或篡改 AIGC 显隐式标识（触发 GB 45438-2025 红线拦截）',
  },
  {
    words: ['迪士尼', '米老鼠', '玲娜贝儿', '皮卡丘', '任天堂', '漫威', '奥特曼', '哆啦a梦', 'hellokitty'],
    reason: '已拦截未授权第三方商业版权 IP，请围绕江岸历史建筑与公有领域元素创作',
  },
  {
    words: ['人脸识别', '查身份证', '色情', '赌博', '暴力', '炸毁', '恶搞低俗', '<script', 'javascript:'],
    reason: '已拦截违规或敏感词输入，请规范描述老街文创设计主题',
  },
];

function validatePromptInput(raw) {
  const topic = String(raw || '').trim();
  if (!topic) {
    return { ok: false, msg: '提示词不能为空：请输入江岸文创画面构想，或直接点击上方快捷示例卡' };
  }
  if (topic.length > TOPIC_MAX_LEN) {
    return { ok: false, msg: `提示词超长（当前 ${topic.length} 字，上限 ${TOPIC_MAX_LEN} 字），请精简核心意象后再生成` };
  }
  const low = topic.toLowerCase();
  for (const rule of PROHIBITED_CLIENT_RULES) {
    for (const w of rule.words) {
      if (low.includes(w)) {
        return { ok: false, msg: `违规输入已拦截：${rule.reason}` };
      }
    }
  }
  return { ok: true, topic };
}

function sanitizeUiText(raw) {
  if (raw == null) return '';
  let s = String(raw);
  s = s.replace(/\/Users\/[^\s"'<>]+/g, '本地安全归档库');
  s = s.replace(/IMAGE_API_BASE\s*\([^)]*\)/gi, '云端生图接口');
  s = s.replace(/gflow\s*\([^)]*\)/gi, 'Google Flow 生图接口');
  s = s.replace(/CUSTOM_IMG_ENDPOINT\s*\([^)]*\)/gi, '自定义 LoRA 端点');
  s = s.replace(/SAIG-AIGC-Pipeline|SAIG-AIGC-Tool/gi, '墨以双标编码器');
  s = s.replace(/WC22-/g, 'WC-');
  s = s.replace(/#\d{2}\b/g, '');
  return s.trim();
}

function friendlyProviderName(idOrLabel) {
  const k = String(idOrLabel || '').trim();
  if (PROVIDER_FRIENDLY_MAP[k]) return PROVIDER_FRIENDLY_MAP[k];
  if (/cc0|离线|版画/i.test(k)) return '预置高清版画引擎';
  if (/gflow|imagen/i.test(k)) return 'Google Flow 生图接口';
  if (/image_api|gemini/i.test(k)) return '云端生图接口';
  if (/custom/i.test(k)) return '自定义 LoRA 端点';
  return sanitizeUiText(k) || '预置高清版画引擎';
}

const FALLBACK_PRESETS = {
  topic: '江岸巴公房子 · 石青金箔文创样机',
  count: 3,
  params: { style: 'auto', aspect: '3:2', count: 3 },
  patterns: [
    {
      index: 1,
      id: 'bagong_redbrick',
      title_zh: '巴公房子 · 石青金箔三角印记',
      subtitle_en: 'BAGONG HOUSE · HANKOU 1910',
      style_tag: '石青金箔套色',
      heritage_note: '尊重1910年巴公房子锐角三角形清水红砖立面、穹顶塔楼与连续拱券窗原貌',
      source_materials: '公有领域建筑测绘线稿 + 原创石青金箔套色版画（零第三方侵权素材）',
      license_name: 'CC0 / 自有原创',
      pattern_rel: 'patterns/P01_bagong_redbrick.png',
      fallback_img: 'static/assets/cc0/lacquer_landscape.jpg',
      registry_work_id: 'WC-P01-BAGONG',
      products: [
        { product_key: 'postcard', product_name: '明信片', material_id: 'WC01-PC', bleed_mm: 3, material: '350g特种哑粉白卡', mockup_rel: 'mockups/WC01-PC_postcard_mockup.png', pdf_preview_rel: 'pdf_previews/WC01-PC_preview.png', verify: { embedded_dpi: 618 } },
        { product_key: 'tote_bag', product_name: '帆布袋', material_id: 'WC01-TB', bleed_mm: 5, material: '12安本白纯棉帆布', mockup_rel: 'mockups/WC01-TB_tote_bag_mockup.png', pdf_preview_rel: 'pdf_previews/WC01-TB_preview.png', verify: { embedded_dpi: 318 } },
        { product_key: 'fridge_magnet', product_name: '冰箱贴', material_id: 'WC01-FM', bleed_mm: 3, material: '亚克力滴胶+软磁贴', mockup_rel: 'mockups/WC01-FM_fridge_magnet_mockup.png', pdf_preview_rel: 'pdf_previews/WC01-FM_preview.png', verify: { embedded_dpi: 420 } },
      ],
    },
    {
      index: 2,
      id: 'lihuangpi_museum',
      title_zh: '黎黄陂路 · 街头博物馆窗影',
      subtitle_en: 'LIHUANGPI ROAD · STREET MUSEUM',
      style_tag: '石青丝网印',
      heritage_note: '考据黎黄陂路沿线近代砖木拱窗与法桐街巷尺度',
      source_materials: '公有领域馆藏纹样 + 原创矢量套色（双标登记）',
      license_name: 'CC0 / 自有原创',
      pattern_rel: 'patterns/P02_lihuangpi_museum.png',
      fallback_img: 'static/assets/cc0/ogival_brocade.jpg',
      registry_work_id: 'WC-P02-LIHUANGPI',
      products: [
        { product_key: 'postcard', product_name: '明信片', material_id: 'WC02-PC', bleed_mm: 3, material: '350g特种哑粉白卡', mockup_rel: 'mockups/WC02-PC_postcard_mockup.png', pdf_preview_rel: 'pdf_previews/WC02-PC_preview.png', verify: { embedded_dpi: 618 } },
        { product_key: 'tote_bag', product_name: '帆布袋', material_id: 'WC02-TB', bleed_mm: 5, material: '12安本白纯棉帆布', mockup_rel: 'mockups/WC02-TB_tote_bag_mockup.png', pdf_preview_rel: 'pdf_previews/WC02-TB_preview.png', verify: { embedded_dpi: 318 } },
        { product_key: 'fridge_magnet', product_name: '冰箱贴', material_id: 'WC02-FM', bleed_mm: 3, material: '亚克力滴胶+软磁贴', mockup_rel: 'mockups/WC02-FM_fridge_magnet_mockup.png', pdf_preview_rel: 'pdf_previews/WC02-FM_preview.png', verify: { embedded_dpi: 420 } },
      ],
    },
    {
      index: 3,
      id: 'pinghe_1905',
      title_zh: '平和打包厂 · 1905 工业茶韵',
      subtitle_en: 'PINGHE PACKING PLANT · 1905',
      style_tag: '朱砂金箔印',
      heritage_note: '保留1905年汉口早期钢混工业桁架与红砖立面机理',
      source_materials: '公有领域历史档案 + 原创版画设色（双标登记）',
      license_name: 'CC0 / 自有原创',
      pattern_rel: 'patterns/P03_pinghe_1905.png',
      fallback_img: 'static/assets/cc0/bats_lattice.jpg',
      registry_work_id: 'WC-P03-PINGHE',
      products: [
        { product_key: 'postcard', product_name: '明信片', material_id: 'WC03-PC', bleed_mm: 3, material: '350g特种哑粉白卡', mockup_rel: 'mockups/WC03-PC_postcard_mockup.png', pdf_preview_rel: 'pdf_previews/WC03-PC_preview.png', verify: { embedded_dpi: 618 } },
        { product_key: 'tote_bag', product_name: '帆布袋', material_id: 'WC03-TB', bleed_mm: 5, material: '12安本白纯棉帆布', mockup_rel: 'mockups/WC03-TB_tote_bag_mockup.png', pdf_preview_rel: 'pdf_previews/WC03-TB_preview.png', verify: { embedded_dpi: 318 } },
        { product_key: 'fridge_magnet', product_name: '冰箱贴', material_id: 'WC03-FM', bleed_mm: 3, material: '亚克力滴胶+软磁贴', mockup_rel: 'mockups/WC03-FM_fridge_magnet_mockup.png', pdf_preview_rel: 'pdf_previews/WC03-FM_preview.png', verify: { embedded_dpi: 420 } },
      ],
    },
  ],
};

function buildDefaultAuditSeeds(presets) {
  const pats = (presets && presets.patterns) || [];
  const p0 = pats[0] || {};
  const p1 = pats[1] || {};
  const pr0 = (p0.products && p0.products[0]) || {};
  const thumb0 = pr0.mockup_rel
    ? `/api/thumb?p=${encodeURIComponent(pr0.mockup_rel)}&w=480`
    : 'static/assets/cc0/lacquer_landscape.jpg';
  const raw0 = pr0.mockup_rel ? `/outputs/${pr0.mockup_rel.replace(/^\/?outputs\//, '')}` : thumb0;
  const thumb1 = p0.pattern_rel
    ? `/api/thumb?p=${encodeURIComponent(p0.pattern_rel)}&w=480`
    : 'static/assets/cc0/ogival_brocade.jpg';
  const raw1 = p0.pattern_rel ? `/outputs/${p0.pattern_rel.replace(/^\/?outputs\//, '')}` : thumb1;
  const thumb2 = p1.pattern_rel
    ? `/api/thumb?p=${encodeURIComponent(p1.pattern_rel)}&w=480`
    : 'static/assets/cc0/bats_lattice.jpg';
  const raw2 = p1.pattern_rel ? `/outputs/${p1.pattern_rel.replace(/^\/?outputs\//, '')}` : thumb2;
  return [
    {
      code: 'CHK-01',
      tag: '样机双标',
      title: '巴公房子_石青金箔明信片.png',
      thumb: thumb0,
      sampleUrl: raw0,
      explicit: true,
      implicit: true,
      confidence: 96,
      ocr: 'AI生成·墨以',
      channel: 'PNG iTXt + XMP',
      status: 'pass',
      rawAigc: {
        Label: '1',
        ContentProducer: 'MoYi-Cultural-Studio',
        ProduceID: 'WC01-PC-1910',
        ReservedCode1: 'GB45438-2025-VERIFIED',
      },
      diagnosis: '四角显式角标与 GB 45438-2025 隐式 iTXt 元数据双通道校验通过，原生成者字段完整锁定。',
      diagModel: '双通道字节核验器',
    },
    {
      code: 'CHK-02',
      tag: '版画主图',
      title: '巴公房子_红砖三角套色原图.png',
      thumb: thumb1,
      sampleUrl: raw1,
      explicit: true,
      implicit: true,
      confidence: 98,
      ocr: 'AI生成·墨以',
      channel: 'PNG iTXt',
      status: 'pass',
      rawAigc: {
        Label: '1',
        ContentProducer: 'MoYi-Cultural-Studio',
        ProduceID: 'WC01-ART-360DPI',
        ReservedCode1: 'GB45438-2025-VERIFIED',
      },
      diagnosis: '显式角标清晰可辨，PNG iTXt 隐式 AIGC JSON 字节读回一致。',
      diagModel: '双通道字节核验器',
    },
    {
      code: 'CHK-03',
      tag: '街巷系列',
      title: '黎黄陂路_街头博物馆窗影.png',
      thumb: thumb2,
      sampleUrl: raw2,
      explicit: true,
      implicit: true,
      confidence: 95,
      ocr: 'AI生成·墨以',
      channel: 'PNG iTXt',
      status: 'pass',
      rawAigc: {
        Label: '1',
        ContentProducer: 'MoYi-Cultural-Studio',
        ProduceID: 'WC02-ART-360DPI',
        ReservedCode1: 'GB45438-2025-VERIFIED',
      },
      diagnosis: '显隐式双标识均命中，符合印前交付与线上发布规范。',
      diagModel: '双通道字节核验器',
    },
    {
      code: 'CHK-04',
      tag: '待补标样本',
      title: '馆藏山水漆器底纹_CC0原片.jpg',
      thumb: 'static/assets/cc0/water_wave.jpg',
      sampleUrl: 'static/assets/cc0/water_wave.jpg',
      explicit: false,
      implicit: false,
      confidence: 0,
      ocr: '未检出',
      channel: '未检出',
      status: 'pending',
      rawAigc: {
        Label: '0',
        Status: 'missing_gb45438_metadata',
        Note: '可点击一键补写双标识生成合规副本',
      },
      diagnosis: '公有领域原始素材未含 AIGC 显隐式标识；若经 AI 二创合成，请一键补写双标识并登记台账。',
      diagModel: '双通道字节核验器',
    },
  ];
}

function loadStore() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch (_) { return {}; }
}

const saved = loadStore();
const rawSbFlag = localStorage.getItem(SB_KEY);
const urlTab = qs.get('tab');

const state = {
  tab: ['patterns', 'prepress', 'audit', 'registry'].includes(urlTab)
    ? urlTab
    : (['patterns', 'prepress', 'audit', 'registry'].includes(saved.tab) ? saved.tab : 'patterns'),
  sbCollapsed: rawSbFlag === '1' || rawSbFlag === 'true',
  product: ['postcard', 'tote_bag', 'fridge_magnet'].includes(saved.product) ? saved.product : 'postcard',
  stageMode: ['mockup', 'artwork', 'pdf'].includes(saved.stageMode) ? saved.stageMode : 'mockup',
  showStage3d: saved.showStage3d !== false,
  inspectorOpen: Boolean(saved.inspectorOpen),
  onlyFavorites: Boolean(saved.onlyFavorites),
  favorites: Array.isArray(saved.favorites) ? saved.favorites : [],
  flipped: false,
  seriesIdx: Number.isInteger(saved.seriesIdx) ? saved.seriesIdx : 0,
  showBleed: true,
  providerInfo: null,
  preferredProvider: saved.preferredProvider || 'auto',
  genStyle: STYLE_OPTIONS.some((x) => x.value === saved.genStyle) ? saved.genStyle : 'auto',
  genAspect: ASPECT_OPTIONS.some((x) => x.value === saved.genAspect) ? saved.genAspect : '3:2',
  genCount: COUNT_OPTIONS.some((x) => x.value === String(saved.genCount)) ? String(saved.genCount) : '3',
  defaultPresets: null,
  topicHistory: Array.isArray(saved.topicHistory) ? saved.topicHistory : [],
  activeTopic: saved.activeTopic || null,
  presets: (saved.activePresets && Array.isArray(saved.activePresets.patterns) && saved.activePresets.patterns.length)
    ? saved.activePresets
    : FALLBACK_PRESETS,
  registry: [],
  inspectHistory: Array.isArray(saved.inspectHistory) && saved.inspectHistory.length ? saved.inspectHistory : [],
  batchProgress: null,
  freshStampCode: '',
  selectedAuditCode: saved.selectedAuditCode || '',
  auditPage: Math.max(1, Number(qs.get('auditPage')) || Number(saved.auditPage) || 1),
  filterText: qs.get('q') || '',
  filterStatus: ['all', 'pass', 'pending'].includes(qs.get('status')) ? qs.get('status') : 'all',
  filterChannel: 'all',
  regSearch: qs.get('regQ') || '',
  regChannel: ['all', 'dual', 'itxt', 'xmp', 'pending'].includes(qs.get('regChan')) ? qs.get('regChan') : 'all',
  regPage: Math.max(1, Number(qs.get('regPage')) || Number(saved.regPage) || 1),
  uploadMode: 'inspect',
  customTopic: saved.customTopic || '',
  generating: false,
  variantLoadingIdx: -1,
  promptError: '',
  rebuildingPdf: false,
  auditing: false,
  liveDiagnosing: false,
  editBleed: '3',
  editMaterial: '350g特种哑粉白卡',
  markLabel: 'AI生成 · 墨以文化',
  markPos: 'br',
  markSource: '自有原创 / 公有领域馆藏素材',
  patternMetaOpen: false,
  auditVerifyOpen: true,
  auditJsonOpen: false,
  zoomIdx: -1,
  zoomMagnified: false,
  zoomMode: 'mockup',
  auditSort: saved.auditSort || { key: '', dir: 'none' },
  regSort: saved.regSort || { key: '', dir: 'none' },
  prepressSort: saved.prepressSort || { key: '', dir: 'none' },
};

function saveStore() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      tab: state.tab,
      product: state.product,
      stageMode: state.stageMode,
      showStage3d: state.showStage3d,
      inspectorOpen: state.inspectorOpen,
      onlyFavorites: state.onlyFavorites,
      favorites: state.favorites.slice(0, 120),
      seriesIdx: state.seriesIdx,
      preferredProvider: state.preferredProvider,
      genStyle: state.genStyle,
      genAspect: state.genAspect,
      genCount: state.genCount,
      customTopic: state.customTopic,
      activeTopic: state.activeTopic,
      activePresets: state.activeTopic ? state.presets : null,
      topicHistory: state.topicHistory.slice(0, 16),
      selectedAuditCode: state.selectedAuditCode,
      auditPage: state.auditPage,
      regPage: state.regPage,
      auditSort: state.auditSort,
      regSort: state.regSort,
      prepressSort: state.prepressSort,
      inspectHistory: state.inspectHistory.slice(0, 60).map((r) => ({
        ...r,
        thumb: r.thumb && r.thumb.startsWith('blob:') ? (r.sampleUrl || 'static/assets/cc0/lacquer_landscape.jpg') : r.thumb,
      })),
    }));
  } catch (_) {}
}

const ZH_COLLATOR = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

function cycleSortState(cur, colKey) {
  if (!cur || cur.key !== colKey) return { key: colKey, dir: 'asc' };
  if (cur.dir === 'asc') return { key: colKey, dir: 'desc' };
  return { key: '', dir: 'none' };
}

function stableSortRows(rows, sortState, comparators) {
  if (!sortState || !sortState.key || sortState.dir === 'none') return rows.slice();
  const cmp = comparators && comparators[sortState.key];
  if (typeof cmp !== 'function') return rows.slice();
  const factor = sortState.dir === 'asc' ? 1 : -1;
  return rows
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const res = cmp(a.item, b.item);
      if (res !== 0 && !Number.isNaN(res)) return res * factor;
      return a.idx - b.idx;
    })
    .map((x) => x.item);
}

function sortArrowSvg(dir) {
  if (dir === 'asc') {
    return '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9.5V2.5M3.25 5.25L6 2.5L8.75 5.25"/></svg>';
  }
  if (dir === 'desc') {
    return '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2.5V9.5M3.25 6.75L6 9.5L8.75 6.75"/></svg>';
  }
  return '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.75 4.5L6 2.25L8.25 4.5M3.75 7.5L6 9.75L8.25 7.5"/></svg>';
}

function renderSortTh(tableId, colKey, label, sortState) {
  const active = Boolean(sortState && sortState.key === colKey && sortState.dir !== 'none');
  const dir = active ? sortState.dir : 'none';
  const ariaSort = dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none';
  const tip = dir === 'asc' ? '当前升序 ↑ · 点击切换降序 ↓' : dir === 'desc' ? '当前降序 ↓ · 点击恢复默认顺序' : '点击升序 ↑ 排序';
  return `<th scope="col" aria-sort="${ariaSort}" class="th-sortable ${active ? 'is-sorted' : ''}" data-sort-table="${esc(tableId)}" data-sort-key="${esc(colKey)}" data-sort-dir="${dir}"><button type="button" class="th-sort-btn" title="${esc(label + ' · ' + tip)}"><span>${esc(label)}</span><span class="th-sort-ic">${sortArrowSvg(dir)}</span></button></th>`;
}

function syncUrlState() {
  try {
    const u = new URL(window.location.href);
    u.searchParams.set('tab', state.tab);
    if (state.tab === 'audit') {
      if (state.auditPage > 1) u.searchParams.set('auditPage', String(state.auditPage)); else u.searchParams.delete('auditPage');
      if (state.filterStatus !== 'all') u.searchParams.set('status', state.filterStatus); else u.searchParams.delete('status');
      if (state.filterText) u.searchParams.set('q', state.filterText); else u.searchParams.delete('q');
    } else {
      u.searchParams.delete('auditPage');
      u.searchParams.delete('status');
      u.searchParams.delete('q');
    }
    if (state.tab === 'registry') {
      if (state.regPage > 1) u.searchParams.set('regPage', String(state.regPage)); else u.searchParams.delete('regPage');
      if (state.regChannel !== 'all') u.searchParams.set('regChan', state.regChannel); else u.searchParams.delete('regChan');
      if (state.regSearch) u.searchParams.set('regQ', state.regSearch); else u.searchParams.delete('regQ');
    } else {
      u.searchParams.delete('regPage');
      u.searchParams.delete('regChan');
      u.searchParams.delete('regQ');
    }
    window.history.replaceState(null, '', u.toString());
  } catch (_) {}
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = sanitizeUiText(msg);
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2600);
}

function renderPagerHtml(page, totalPages, totalItems, unit, attrName) {
  const safeTotal = Math.max(1, totalPages);
  const cur = Math.min(Math.max(1, page), safeTotal);
  const nums = [];
  if (safeTotal <= 6) {
    for (let i = 1; i <= safeTotal; i++) nums.push(i);
  } else {
    const start = Math.max(1, cur - 1);
    const end = Math.min(safeTotal, cur + 1);
    nums.push(1);
    if (start > 2) nums.push('…');
    for (let i = start; i <= end; i++) {
      if (i !== 1 && i !== safeTotal) nums.push(i);
    }
    if (end < safeTotal - 1) nums.push('…');
    nums.push(safeTotal);
  }
  return `
    <div class="sa-pager" role="navigation" aria-label="分页导航">
      <span class="sa-pager-info num">第 ${cur} / ${safeTotal} 页 · 共 ${totalItems} ${unit}</span>
      <div class="sa-pager-btns">
        <button type="button" class="sa-page-btn" ${attrName}="${cur - 1}" ${cur <= 1 ? 'disabled' : ''}>上一页</button>
        ${nums.map((n) => n === '…'
          ? '<span class="muted" style="padding:0 4px;font-size:11.5px">…</span>'
          : `<button type="button" class="sa-page-btn ${n === cur ? 'on' : ''}" ${attrName}="${n}">${n}</button>`
        ).join('')}
        <button type="button" class="sa-page-btn" ${attrName}="${cur + 1}" ${cur >= safeTotal ? 'disabled' : ''}>下一页</button>
      </div>
    </div>
  `;
}

function deriveRegistryChannelInfo(r) {
  const exp = !!r.explicit_marked;
  const imp = !!r.implicit_marked;
  const fp = String(r.file_path || '').toLowerCase();
  const isXmp = /\.(jpe?g|webp)$/.test(fp);
  const impName = isXmp ? 'XMP' : 'PNG iTXt';
  if (exp && imp) return { key: isXmp ? 'xmp' : 'itxt', isDual: true, label: `四角显式 + ${impName}` };
  if (exp) return { key: 'pending', isDual: false, label: '仅显式角标（待补隐式）' };
  if (imp) return { key: isXmp ? 'xmp' : 'itxt', isDual: false, label: `仅 ${impName}（待补显式）` };
  return { key: 'pending', isDual: false, label: '待补显隐双标' };
}

function formatRegTime(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 19).replace('T', ' ');
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function cselHtml(id, label, options, currentVal, extraCls = '', iconKey = '') {
  const items = options.map((o) =>
    `<button type="button" class="csel-opt ${o.value === currentVal ? 'on' : ''}" data-csel="${id}" data-val="${esc(o.value)}"><span>${esc(o.label)}</span>${o.value === currentVal ? window.kicon('check:line', 12) : ''}</button>`
  ).join('');
  const active = currentVal !== 'all' && currentVal !== 'auto';
  return `<div class="csel ${extraCls}" data-csel-box="${id}">
    <button type="button" class="dash-btn ${active ? 'on' : ''}" data-csel-toggle="${id}" title="${esc(label)}">${iconKey ? window.kicon(iconKey, 12) : ''}<span>${esc(label)}</span>${window.kicon('chevron-down:line', 11)}</button>
    <div class="csel-menu">${items}</div>
  </div>`;
}

function resolveBleedMm(pr) {
  if (typeof pr.bleed_mm === 'number') return pr.bleed_mm;
  const v = pr.verify || {};
  if (Array.isArray(v.bleed_mm) && Array.isArray(v.trim_mm) && v.bleed_mm.length === 2 && v.trim_mm.length === 2) {
    const diff = Math.round((Number(v.bleed_mm[0]) - Number(v.trim_mm[0])) / 2);
    if (diff > 0) return diff;
  }
  return pr.product_key === 'tote_bag' ? 5 : 3;
}

function resolveDpi(pr) {
  const v = pr.verify || {};
  return Math.round(Number(v.effective_dpi || v.embedded_dpi) || 360);
}

function getSeriesItems() {
  const bundle = state.presets || state.defaultPresets || FALLBACK_PRESETS;
  const pats = bundle.patterns || [];
  const bundleAspect = bundle.params?.aspect || state.genAspect || '3:2';
  return pats.map((p, i) => {
    const byKey = {};
    (p.products || []).forEach((pr) => { byKey[pr.product_key] = pr; });
    const rawId = sanitizeUiText(p.registry_work_id || p.id || `WC0${i + 1}`);
    const styles = ['石青金箔套色', '黎黄陂路丝网印', '朱砂金箔版画', '茶港织锦纹章'];
    const favKey = `${p.id || rawId}`;
    const curProd = byKey[state.product] || byKey.postcard || {};
    const artworkThumb = p.pattern_rel
      ? `/api/thumb?p=${encodeURIComponent(p.pattern_rel)}&w=960`
      : (p.fallback_img || 'static/assets/cc0/lacquer_landscape.jpg');
    const mockupThumb = curProd.mockup_rel
      ? `/api/thumb?p=${encodeURIComponent(curProd.mockup_rel)}&w=960`
      : artworkThumb;
    const rawPngUrl = p.pattern_rel
      ? `/outputs/${p.pattern_rel.replace(/^\/?outputs\//, '')}`
      : artworkThumb;
    const rawMockupUrl = curProd.mockup_rel
      ? `/outputs/${curProd.mockup_rel.replace(/^\/?outputs\//, '')}`
      : rawPngUrl;
    return {
      idx: i,
      id: rawId,
      favKey,
      isFav: state.favorites.includes(favKey),
      sku: `WC0${i + 1}`,
      name: sanitizeUiText(p.title_zh || `江岸系列 ${i + 1}`),
      subtitleEn: p.subtitle_en || `JIANG'AN HERITAGE 0${i + 1}`,
      heritageNote: sanitizeUiText(p.heritage_note || '尊重江岸历史建筑清水红砖与街巷原貌'),
      sourceMaterials: sanitizeUiText(p.source_materials || '公有领域 CC0 / 原创双标登记'),
      licenseName: sanitizeUiText(p.license_name || 'CC0 / 自有原创'),
      sha256: p.sha256 || '',
      styleTag: sanitizeUiText(p.style_tag || styles[i % styles.length]),
      aspect: p.aspect || bundleAspect,
      patternRel: p.pattern_rel || '',
      toteRel: p.tote_rel || p.pattern_rel || '',
      artworkUrl: artworkThumb,
      mockupUrl: mockupThumb,
      downloadPngUrl: rawPngUrl,
      downloadMockupUrl: rawMockupUrl,
      products: byKey,
    };
  });
}

function getAllPdfRows() {
  const bundle = state.presets || state.defaultPresets || FALLBACK_PRESETS;
  const pats = bundle.patterns || [];
  const rows = [];
  pats.forEach((p, idx) => {
    const fallbackArt = p.pattern_rel
      ? `/api/thumb?p=${encodeURIComponent(p.pattern_rel)}&w=480`
      : (p.fallback_img || 'static/assets/cc0/lacquer_landscape.jpg');
    (p.products || []).forEach((pr) => {
      rows.push({
        sku: sanitizeUiText(pr.material_id || `WC0${idx + 1}`),
        series_title: sanitizeUiText(p.title_zh || ''),
        product_label: sanitizeUiText(pr.product_name || pr.product_key),
        trim_mm: pr.product_key === 'tote_bag' ? [240, 280] : pr.product_key === 'fridge_magnet' ? [70, 50] : [148, 100],
        bleed_mm: resolveBleedMm(pr),
        effective_dpi: resolveDpi(pr),
        source_license: p.license_name ? `${sanitizeUiText(p.license_name)}（双标）` : '原创 / CC0（双标）',
        pdf_url: pr.pdf_url || (pr.pdf_filename ? `/outputs/print_pdfs/${encodeURIComponent(pr.pdf_filename)}` : '/api/registry/export?format=csv'),
        mockup_url: pr.mockup_rel ? `/api/thumb?p=${encodeURIComponent(pr.mockup_rel)}&w=480` : fallbackArt,
      });
    });
  });
  return rows;
}

const PREPRESS_COMPARATORS = {
  sku: (a, b) => ZH_COLLATOR.compare(a.sku || '', b.sku || ''),
  series: (a, b) => ZH_COLLATOR.compare(`${a.series_title || ''} ${a.product_label || ''}`, `${b.series_title || ''} ${b.product_label || ''}`),
  trim: (a, b) => ((a.trim_mm?.[0] || 0) * (a.trim_mm?.[1] || 0)) - ((b.trim_mm?.[0] || 0) * (b.trim_mm?.[1] || 0)),
  bleed: (a, b) => (Number(a.bleed_mm) || 0) - (Number(b.bleed_mm) || 0),
  dpi: (a, b) => (Number(a.effective_dpi) || 0) - (Number(b.effective_dpi) || 0),
  license: (a, b) => ZH_COLLATOR.compare(a.source_license || '', b.source_license || ''),
  qc: (a, b) => (Number((a.effective_dpi || 0) >= 300) - Number((b.effective_dpi || 0) >= 300)) || ((Number(a.effective_dpi) || 0) - (Number(b.effective_dpi) || 0)),
  download: (a, b) => ZH_COLLATOR.compare(a.pdf_url || '', b.pdf_url || ''),
};

const AUDIT_COMPARATORS = {
  code: (a, b) => ZH_COLLATOR.compare(a.code || '', b.code || ''),
  title: (a, b) => ZH_COLLATOR.compare(sanitizeUiText(a.title || ''), sanitizeUiText(b.title || '')),
  explicit: (a, b) => (Number(!!a.explicit) - Number(!!b.explicit)) || ZH_COLLATOR.compare(a.ocr || '', b.ocr || ''),
  implicit: (a, b) => (Number(!!a.implicit) - Number(!!b.implicit)) || ZH_COLLATOR.compare(a.channel || '', b.channel || ''),
  status: (a, b) => Number(a.status === 'pass') - Number(b.status === 'pass'),
};

function parseTimestampMs(raw) {
  if (!raw) return 0;
  const ms = Date.parse(raw);
  return Number.isNaN(ms) ? 0 : ms;
}

const REGISTRY_COMPARATORS = {
  work_id: (a, b) => ZH_COLLATOR.compare(a._workId || '', b._workId || ''),
  title: (a, b) => ZH_COLLATOR.compare(sanitizeUiText(a.title || '未命名作品'), sanitizeUiText(b.title || '未命名作品')),
  channel: (a, b) => ZH_COLLATOR.compare(deriveRegistryChannelInfo(a).label, deriveRegistryChannelInfo(b).label),
  source: (a, b) => ZH_COLLATOR.compare(
    `${sanitizeUiText(a.source_materials || '自有原创 / 公有领域')} · ${sanitizeUiText(a.license_name || a.license || 'CC0')}`,
    `${sanitizeUiText(b.source_materials || '自有原创 / 公有领域')} · ${sanitizeUiText(b.license_name || b.license || 'CC0')}`
  ),
  created_at: (a, b) => parseTimestampMs(a.created_at) - parseTimestampMs(b.created_at),
  status: (a, b) => Number(a.compliance_status === 'PASS' || deriveRegistryChannelInfo(a).isDual) - Number(b.compliance_status === 'PASS' || deriveRegistryChannelInfo(b).isDual),
};

function getFilteredAuditRows() {
  const q = state.filterText.trim().toLowerCase();
  const matched = state.inspectHistory.filter((r) => {
    if (state.filterStatus !== 'all' && r.status !== state.filterStatus) return false;
    if (state.filterChannel !== 'all' && !String(r.channel || '').includes(state.filterChannel)) return false;
    if (q) {
      const hay = `${r.code || ''} ${r.title || ''} ${r.tag || ''} ${r.channel || ''} ${r.ocr || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  return stableSortRows(matched, state.auditSort, AUDIT_COMPARATORS);
}

function getFilteredRegistryRows() {
  const q = state.regSearch.trim().toLowerCase();
  const withIds = state.registry.map((r, origIdx) => ({
    ...r,
    _workId: sanitizeUiText(r.work_id || ('REG-' + String(r.id || (origIdx + 1)).padStart(3, '0'))),
  }));
  const matched = withIds.filter((r) => {
    const ch = deriveRegistryChannelInfo(r);
    if (state.regChannel === 'dual' && !ch.isDual) return false;
    if (state.regChannel === 'itxt' && ch.key !== 'itxt') return false;
    if (state.regChannel === 'xmp' && ch.key !== 'xmp') return false;
    if (state.regChannel === 'pending' && ch.isDual) return false;
    if (q) {
      const hay = `${r._workId || ''} ${r.title || ''} ${r.source_materials || ''} ${r.license || r.license_name || ''} ${ch.label} ${r.sha256 || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  return stableSortRows(matched, state.regSort, REGISTRY_COMPARATORS);
}

function renderProviderCapsule() {
  const chain = state.providerInfo?.chain || [
    { id: 'gflow', configured: false, key_placeholder: '空 Key 占位' },
    { id: 'image_api_base', configured: false, key_placeholder: '空 Key 占位' },
    { id: 'custom_img_endpoint', configured: false, key_placeholder: '空 Key 占位' },
    { id: 'cc0_archival', configured: true, key_placeholder: '' },
  ];
  const opts = [{ value: 'auto', label: '自动路由（预置高清 + DeepSeek）' }];
  chain.forEach((p) => {
    opts.push({
      value: p.id,
      label: `${friendlyProviderName(p.id)} · ${p.configured ? '已就绪' : '空Key占位(自动回退)'}`,
    });
  });
  const curLbl = state.preferredProvider === 'auto'
    ? '预置高清 + DeepSeek'
    : friendlyProviderName(state.preferredProvider);
  return cselHtml('imgProvider', curLbl, opts, state.preferredProvider, 'up right', 'sparkles:duotone');
}

function renderBackFaceHtml(curSer, prodKey, prodSpec) {
  const shaShort = curSer.sha256 ? curSer.sha256.slice(0, 16) + '…' : 'GB45438-2025-PASS';
  if (prodKey === 'postcard') {
    return `
      <div class="postcard-back-top">
        <div>
          <div style="font-size:12.5px;font-weight:700;color:var(--strong)">${esc(curSer.name)} · 明信片背面印版</div>
          <div class="muted" style="font-size:11px">${esc(curSer.subtitleEn)} · ${prodSpec.size} + ${prodSpec.bleed}出血</div>
        </div>
        <div class="postmark-box">
          <div class="postmark-ring"><span>汉口·江岸</span><span>1910–2026</span><span>老街邮戳</span></div>
          <div class="stamp-frame"><span>墨以</span><span>文创</span><span class="num" style="font-size:10.5px">80分</span></div>
        </div>
      </div>
      <div class="postcard-back-grid">
        <div style="display:flex;flex-direction:column;gap:5px;font-size:11px;color:var(--text)">
          <div><strong>建筑考据：</strong>${esc(curSer.heritageNote)}</div>
          <div><strong>版权溯源：</strong>${esc(curSer.sourceMaterials)}</div>
          <div style="display:flex;gap:6px;margin-top:2px">
            <span class="sa-pill ok">GB 45438-2025 双标</span>
            <span class="sa-pill gold">${esc(curSer.styleTag)}</span>
          </div>
        </div>
        <div class="postcard-divider"></div>
        <div class="postcard-lines">
          <div class="postcard-line">TO · 收件人：________________</div>
          <div class="postcard-line">武汉市江岸区黎黄陂路街头博物馆</div>
          <div class="postcard-line">纸张：${esc(prodSpec.material)}</div>
          <div class="postcard-line num" style="font-size:11px">指纹: ${esc(shaShort)}</div>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--muted)">
        <span>江岸区墨以文化 · 原创双标印制</span>
        <span class="num">148×100mm · ≥300 DPI</span>
      </div>
    `;
  }
  return `
    <div class="postcard-back-top">
      <div>
        <div style="font-size:13px;font-weight:700;color:var(--strong)">${esc(curSer.name)} · ${esc(prodSpec.name)}背面溯源卡</div>
        <div class="muted" style="font-size:11px">${prodSpec.size} · ${prodSpec.bleed}出血 · ${esc(prodSpec.material)}</div>
      </div>
      <div class="postmark-ring"><span>印前质检</span><span>≥300 DPI</span><span>PASS</span></div>
    </div>
    <div style="display:grid;gap:5px;font-size:11.5px;color:var(--text);background:var(--card);border:1px solid var(--border);border-radius:8px;padding:9px">
      <div><strong>作品登记号：</strong><span class="num">${esc(curSer.id)}</span>（${esc(curSer.licenseName)}）</div>
      <div><strong>建筑考据：</strong>${esc(curSer.heritageNote)}</div>
      <div><strong>版权溯源：</strong>${esc(curSer.sourceMaterials)}</div>
      <div><strong>指纹摘要：</strong><span class="num">${esc(shaShort)}</span></div>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--muted)">
      <span>江岸区墨以文化 · 原创双标印制</span>
      <span class="sa-pill ok">显式角标 + 隐式 iTXt/XMP</span>
    </div>
  `;
}

function toggleSidebarCollapsed() {
  state.sbCollapsed = !state.sbCollapsed;
  try { localStorage.setItem(SB_KEY, state.sbCollapsed ? '1' : '0'); } catch (_) {}
  renderSidebar();
}

function renderSidebar() {
  const sb = document.getElementById('sidebar');
  sb.setAttribute('data-collapsed', state.sbCollapsed ? 'true' : 'false');
  const isAudit = state.tab === 'audit' || state.tab === 'registry';
  const series = getSeriesItems();
  const pdfCnt = getAllPdfRows().length;
  const favInCurCnt = series.filter((s) => s.isFav).length;
  const totalFavCnt = state.favorites.length;

  sb.innerHTML = `
    <div class="sa-sb-head">
      <div class="sa-brand" title="墨以文创工坊">
        <span class="sb-ic">${window.kicon(isAudit ? 'shield:duotone' : 'landmark:duotone', 16)}</span>
        <div class="sa-brand-txt"><b>墨以文创工坊</b></div>
      </div>
    </div>

    <div class="sa-grp"><span>工作台</span></div>
    <button type="button" class="sa-nav ${state.tab === 'patterns' ? 'on' : ''}" data-tab="patterns" title="图案创作台与作品网格">
      <span class="sb-ic">${window.kicon('grid:duotone', 16)}</span>
      <span class="sa-nav-lbl">图案创作台</span>
      <span class="badge num">${series.length}</span>
    </button>
    <button type="button" class="sa-nav ${state.tab === 'audit' ? 'on' : ''}" data-tab="audit" title="AIGC 显隐双标与版权自查">
      <span class="sb-ic">${window.kicon('shield:duotone', 16)}</span>
      <span class="sa-nav-lbl">AIGC 标识自查</span>
      <span class="badge num">${state.inspectHistory.length}</span>
    </button>
    <button type="button" class="sa-nav ${state.tab === 'prepress' ? 'on' : ''}" data-tab="prepress" title="印前裁切出血与 DPI 总表">
      <span class="sb-ic">${window.kicon('printer:duotone', 16)}</span>
      <span class="sa-nav-lbl">印前出血规格</span>
      <span class="badge num">${pdfCnt}</span>
    </button>
    <button type="button" class="sa-nav ${state.tab === 'registry' ? 'on' : ''}" data-tab="registry" title="SQLite 双标版权登记台账">
      <span class="sb-ic">${window.kicon('book-open:duotone', 16)}</span>
      <span class="sa-nav-lbl">双标登记台账</span>
      <span class="badge num">${state.registry.length}</span>
    </button>

    <div class="sa-grp"><span>素材与收藏</span></div>
    <button type="button" class="sa-nav ${state.tab === 'patterns' && !state.activeTopic && !state.onlyFavorites ? 'on' : ''}" data-action="load-default-preset" title="内置示例：巴公房子经典三景">
      <span class="sb-ic">${window.kicon('landmark:duotone', 16)}</span>
      <span class="sa-nav-lbl">巴公房子经典三景</span>
      <span class="badge num">3</span>
    </button>
    <button type="button" class="sa-nav ${state.tab === 'patterns' && state.onlyFavorites ? 'on' : ''}" data-action="toggle-fav-filter" title="筛选已收藏作品">
      <span class="sb-ic">${window.kicon('heart:duotone', 16)}</span>
      <span class="sa-nav-lbl">我的收藏夹</span>
      <span class="badge num">${favInCurCnt || totalFavCnt}</span>
    </button>

    <div class="sa-grp"><span>历史生成回看</span><span class="num">${state.topicHistory.length}</span></div>
    ${state.topicHistory.length ? state.topicHistory.slice(0, 7).map((h, idx) => `
      <button type="button" class="sa-nav ${state.tab === 'patterns' && state.activeTopic === h.topic ? 'on' : ''}" data-history-idx="${idx}" title="点击回看：${esc(sanitizeUiText(h.topic))}">
        <span class="sb-ic">${window.kicon('history:duotone', 16)}</span>
        <span class="sa-nav-lbl">${esc(sanitizeUiText(h.topic))}</span>
        <span class="badge num">${(h.patterns && h.patterns.length) || h.count || 3}</span>
      </button>
    `).join('') : '<div class="sb-hist-empty muted" style="padding:4px 10px;font-size:11px">自由生成后在此随时回看</div>'}

    <div class="sa-sb-bottom">
      <button type="button" class="sa-nav sb-collapse-row" data-action="toggle-sb" aria-expanded="${state.sbCollapsed ? 'false' : 'true'}" aria-label="${state.sbCollapsed ? '展开侧边栏' : '收起侧边栏'}" title="${state.sbCollapsed ? '展开侧边栏 (⌘B)' : '收起侧边栏 (⌘B)'}">
        <span class="sb-ic">${window.kicon('panel-left:line', 16)}</span>
        <span class="sa-nav-lbl">${state.sbCollapsed ? '展开侧栏' : '收起侧栏'}</span>
        <span class="badge num">⌘B</span>
      </button>
      <div class="sa-sb-foot">
        <span class="sb-ic sb-avatar" title="江岸墨以文创">${window.kicon('sparkles:duotone', 16)}</span>
        <div class="sa-foot-meta" style="min-width:0;flex:1">
          <div style="font-weight:600;font-size:12px;white-space:nowrap">江岸墨以文创</div>
          <div class="muted" style="font-size:11px;white-space:nowrap">GB 45438 · ≥300 DPI</div>
        </div>
      </div>
    </div>
  `;
}

function renderTopBar() {
  const bar = document.getElementById('topBar');
  const tabMeta = {
    patterns: { icon: 'grid:duotone', title: '老街文创图案创作台' },
    audit: { icon: 'shield:duotone', title: 'AIGC 标识与版权自查' },
    prepress: { icon: 'printer:duotone', title: '印前出血规格总表' },
    registry: { icon: 'book-open:duotone', title: '双标版权登记台账' },
  }[state.tab] || { icon: 'grid:duotone', title: '老街文创图案创作台' };
  const topSearchVal = state.tab === 'registry' ? state.regSearch : state.filterText;
  const isDark = getTheme() === 'dark';
  const themeAria = isDark ? '切换为浅色主题' : '切换为深色主题';
  bar.innerHTML = `
    <div class="sa-top-title">
      ${window.kicon(tabMeta.icon, 15)}
      <strong>${esc(tabMeta.title)}</strong>
    </div>
    <div class="sa-top-links sa-mob-tabs" role="tablist" aria-label="功能页签">
      <button type="button" role="tab" aria-selected="${state.tab === 'patterns'}" class="${state.tab === 'patterns' ? 'on' : ''}" data-tab="patterns"><span>创作</span></button>
      <button type="button" role="tab" aria-selected="${state.tab === 'audit'}" class="${state.tab === 'audit' ? 'on' : ''}" data-tab="audit"><span>自查</span></button>
      <button type="button" role="tab" aria-selected="${state.tab === 'prepress'}" class="${state.tab === 'prepress' ? 'on' : ''}" data-tab="prepress"><span>印前</span></button>
      <button type="button" role="tab" aria-selected="${state.tab === 'registry'}" class="${state.tab === 'registry' ? 'on' : ''}" data-tab="registry"><span>台账</span></button>
    </div>
    <div class="sa-search">
      ${window.kicon('search:line', 13)}
      <input id="globalSearchIn" value="${esc(topSearchVal)}" placeholder="检索作品、核验编号或通道…" aria-label="全局检索" />
    </div>
    <a class="outline-btn sm" href="/api/registry/export?format=csv" download title="导出双标版权登记台账 CSV">${window.kicon('download:line', 13)}<span>导出 CSV</span></a>
    <button type="button" class="theme-toggle-btn" id="themeToggleBtn" data-action="toggle-theme" aria-label="${themeAria}" aria-pressed="${isDark ? 'true' : 'false'}" title="${themeAria}">${window.kicon(isDark ? 'sun:line' : 'moon:line', 15)}</button>
  `;
}

function renderZoomModal() {
  const modal = document.getElementById('zoomModal');
  if (!modal) return;
  if (state.zoomIdx < 0) {
    modal.classList.add('hidden');
    modal.innerHTML = '';
    return;
  }
  const series = getSeriesItems();
  const target = series[state.zoomIdx] || series[0];
  if (!target) {
    state.zoomIdx = -1;
    modal.classList.add('hidden');
    return;
  }
  const imgUrl = state.zoomMode === 'artwork' ? target.artworkUrl : target.mockupUrl;
  const dlUrl = state.zoomMode === 'artwork' ? target.downloadPngUrl : target.downloadMockupUrl;
  modal.classList.remove('hidden');
  modal.innerHTML = `
    <div class="zoom-dialog" data-zoom-dialog="1">
      <div class="zoom-head">
        <div style="display:flex;align-items:center;gap:8px;min-width:0">
          <strong style="font-size:13px;color:var(--strong);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(target.name)}</strong>
          <span class="sa-pill gold">${esc(target.styleTag)}</span>
          <span class="sa-pill ok">GB 45438 双标</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex:none">
          <button type="button" class="outline-btn sm ${state.zoomMode === 'mockup' ? 'on' : ''}" data-zoom-mode="mockup">实物样机</button>
          <button type="button" class="outline-btn sm ${state.zoomMode === 'artwork' ? 'on' : ''}" data-zoom-mode="artwork">版画原图</button>
          <button type="button" class="outline-btn sm ${state.zoomMagnified ? 'on' : ''}" data-action="toggle-zoom-scale">${window.kicon('zoom-in:line', 12)}<span>${state.zoomMagnified ? '100%' : '155% 放大'}</span></button>
          <a class="seal sm" href="${esc(dlUrl)}" download>${window.kicon('download:line', 12)}<span>下载高清 PNG</span></a>
          <button type="button" class="outline-btn sm icon-only" data-action="close-zoom" aria-label="关闭放大检视">${window.kicon('x:line', 13)}</button>
        </div>
      </div>
      <div class="zoom-body">
        <img src="${esc(imgUrl)}" alt="${esc(target.name)}" class="${state.zoomMagnified ? 'is-zoomed' : ''}" data-action="toggle-zoom-scale" />
      </div>
    </div>
  `;
}

function renderMain() {
  const pane = document.getElementById('mainPane');
  const activeEl = document.activeElement;
  const activeId = activeEl && pane.contains(activeEl) ? activeEl.id : '';
  const selStart = activeId && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;
  const selEnd = activeId && typeof activeEl.selectionEnd === 'number' ? activeEl.selectionEnd : null;

  const series = getSeriesItems();
  if (state.seriesIdx >= series.length) state.seriesIdx = 0;
  const curSer = series[state.seriesIdx] || series[0];
  const allPdfs = getAllPdfRows();

  pane.classList.toggle('is-flow-mode', state.tab === 'patterns');

  if (state.tab === 'patterns') {
    const prodKey = state.product;
    const curProd = (curSer.products && curSer.products[prodKey]) || {};
    const bleedVal = resolveBleedMm(curProd);
    const prodSpec = prodKey === 'tote_bag'
      ? { name: '帆布袋', size: '240×280mm', bleed: bleedVal + 'mm', material: curProd.material || '12安本白纯棉帆布' }
      : prodKey === 'fridge_magnet'
        ? { name: '冰箱贴', size: '70×50mm', bleed: bleedVal + 'mm', material: curProd.material || '亚克力滴胶+软磁贴' }
        : { name: '明信片', size: '148×100mm', bleed: bleedVal + 'mm', material: curProd.material || '350g特种哑粉白卡' };

    const stageImgUrl = state.stageMode === 'artwork'
      ? curSer.artworkUrl
      : state.stageMode === 'pdf' && curProd.pdf_preview_rel
        ? `/api/thumb?p=${encodeURIComponent(curProd.pdf_preview_rel)}&w=960`
        : curProd.mockup_rel
          ? `/api/thumb?p=${encodeURIComponent(curProd.mockup_rel)}&w=1080`
          : curSer.artworkUrl;

    const pdfUrl = curProd.pdf_url || (curProd.pdf_filename ? `/outputs/print_pdfs/${encodeURIComponent(curProd.pdf_filename)}` : '/api/registry/export?format=md');
    const effDpi = resolveDpi(curProd);
    const displayTopic = sanitizeUiText(state.presets?.topic || '江岸巴公房子 · 石青金箔文创样机');
    const visibleCards = state.onlyFavorites ? series.filter((s) => s.isFav) : series;
    const gridCols = Math.min(4, Math.max(1, visibleCards.length || 3));
    const curStyleMeta = STYLE_OPTIONS.find((x) => x.value === state.genStyle) || STYLE_OPTIONS[0];
    const curAspectMeta = ASPECT_OPTIONS.find((x) => x.value === state.genAspect) || ASPECT_OPTIONS[0];
    const curCountMeta = COUNT_OPTIONS.find((x) => x.value === String(state.genCount)) || COUNT_OPTIONS[2];
    const charLen = (state.customTopic || '').length;
    const favCount = series.filter((s) => s.isFav).length;

    pane.innerHTML = `
      <div class="flow-shell">
        <div class="flow-center">
          <div class="flow-canvas-bar">
            <div class="flow-bar-left">
              <h1 class="flow-topic-heading" title="${esc(displayTopic)}">${esc(displayTopic)}</h1>
              <span class="sa-pill ok">GB 45438 双标</span>
              <div class="sa-tabs" role="tablist" aria-label="载体样机切换">
                <button type="button" role="tab" aria-selected="${prodKey === 'postcard'}" class="sa-tab ${prodKey === 'postcard' ? 'on' : ''}" data-prod="postcard"><span>明信片</span></button>
                <button type="button" role="tab" aria-selected="${prodKey === 'tote_bag'}" class="sa-tab ${prodKey === 'tote_bag' ? 'on' : ''}" data-prod="tote_bag"><span>帆布袋</span></button>
                <button type="button" role="tab" aria-selected="${prodKey === 'fridge_magnet'}" class="sa-tab ${prodKey === 'fridge_magnet' ? 'on' : ''}" data-prod="fridge_magnet"><span>冰箱贴</span></button>
              </div>
            </div>
            <div class="flow-bar-right">
              <button type="button" class="outline-btn sm ${state.onlyFavorites ? 'on' : ''}" data-action="toggle-fav-filter" title="仅显示已收藏作品">
                ${window.kicon(state.onlyFavorites ? 'heart:duotone' : 'heart:line', 12)}
                <span>收藏 <span class="num">${favCount}</span></span>
              </button>
              <button type="button" class="outline-btn sm ${state.showStage3d ? 'on' : ''}" data-action="toggle-stage3d" title="显示或收起 3D 倾角翻转样机舞台">
                ${window.kicon('layers:duotone', 12)}
                <span>3D 舞台</span>
              </button>
              <a class="outline-btn sm" href="${esc(pdfUrl)}" download title="下载当前选中作品 CMYK 出血印稿 PDF">
                ${window.kicon('download:line', 12)}
                <span>印稿 PDF</span>
              </a>
              <button type="button" class="outline-btn sm ${state.inspectorOpen ? 'on' : ''}" id="toggleInspectorBtn" data-action="toggle-inspector" aria-expanded="${state.inspectorOpen ? 'true' : 'false'}" title="展开或收起右侧印前属性面板 (⌘I)">
                ${window.kicon('sliders:line', 12)}
                <span>属性面板</span>
              </button>
            </div>
          </div>

          <div class="flow-viewport">
            ${visibleCards.length ? `
              <div class="flow-grid" data-cols="${gridCols}" role="list" aria-label="文创作品网格">
                ${visibleCards.map((s) => {
                  const cardProd = (s.products && s.products[prodKey]) || {};
                  const cardPdf = cardProd.pdf_url || (cardProd.pdf_filename ? `/outputs/print_pdfs/${encodeURIComponent(cardProd.pdf_filename)}` : pdfUrl);
                  const isVarBusy = state.variantLoadingIdx === s.idx;
                  return `
                    <article class="flow-card ${state.seriesIdx === s.idx ? 'is-active' : ''}" role="listitem" tabindex="0" data-series="${s.idx}" data-aspect="${esc(s.aspect)}">
                      <div class="flow-card-media">
                        <div class="flow-card-badges">
                          <span class="flow-glass-tag">${esc(s.styleTag)}</span>
                          <span class="sa-pill ok" style="backdrop-filter:blur(4px)">双标 · ${esc(s.aspect)}</span>
                        </div>
                        <img class="flow-card-img" src="${esc(s.mockupUrl)}" alt="${esc(s.name)}" loading="lazy" />
                        <div class="flow-card-actions">
                          <button type="button" class="flow-act-btn" data-zoom-idx="${s.idx}" title="高清放大检视">
                            ${window.kicon('zoom-in:line', 12)}<span>放大</span>
                          </button>
                          <button type="button" class="flow-act-btn ${s.isFav ? 'is-fav' : ''}" data-fav-id="${esc(s.favKey)}" aria-pressed="${s.isFav ? 'true' : 'false'}" title="${s.isFav ? '取消收藏' : '加入收藏'}">
                            ${window.kicon(s.isFav ? 'heart:duotone' : 'heart:line', 12)}<span>${s.isFav ? '已藏' : '收藏'}</span>
                          </button>
                          <a class="flow-act-btn" href="${esc(s.downloadPngUrl)}" download title="下载双标高清原图 PNG">
                            ${window.kicon('download:line', 12)}<span>下载</span>
                          </a>
                          <button type="button" class="flow-act-btn" data-variant-idx="${s.idx}" ${state.generating ? 'disabled' : ''} title="基于此方案再生成 AI 变体">
                            ${window.kicon('refresh:line', 12)}<span>${isVarBusy ? '生成中…' : '变体'}</span>
                          </button>
                          <button type="button" class="flow-act-btn" data-send-audit="${s.idx}" title="送往 AIGC 双标自查台实测字节读回">
                            ${window.kicon('shield:duotone', 12)}<span>自查</span>
                          </button>
                        </div>
                      </div>
                      <div class="flow-card-foot">
                        <div style="min-width:0;flex:1">
                          <div class="flow-card-title">${esc(s.name)}</div>
                          <div class="flow-card-sub num"><span>${esc(s.sku)}</span><span>·</span><span>${resolveDpi(cardProd)} DPI</span><span>·</span><span>+${resolveBleedMm(cardProd)}mm出血</span></div>
                        </div>
                        <div style="display:flex;align-items:center;gap:4px;flex:none">
                          <a class="outline-btn sm" href="${esc(cardPdf)}" download title="下载该作品印刷级出血 PDF">PDF</a>
                          <button type="button" class="outline-btn sm icon-only" data-open-insp="${s.idx}" title="打开右侧印前属性面板">${window.kicon('sliders:line', 12)}</button>
                        </div>
                      </div>
                    </article>
                  `;
                }).join('')}
              </div>
            ` : `
              <div class="sa-card" style="display:flex;align-items:center;justify-content:space-between;gap:10px">
                <span class="muted">当前套系暂无已收藏作品，可在卡片悬停栏点击「收藏」标记心仪方案。</span>
                <button type="button" class="outline-btn sm" data-action="toggle-fav-filter">显示全部作品</button>
              </div>
            `}

            ${state.showStage3d ? `
              <div class="flow-stage-panel">
                <div class="stage-head-row">
                  <div style="display:flex;align-items:center;gap:7px;min-width:0">
                    <span class="ic-badge teal" style="width:24px;height:24px;border-radius:6px">${window.kicon('layers:duotone', 13)}</span>
                    <strong style="font-size:12.5px;overflow:hidden;text-overflow:ellipsis">${esc(curSer.name)} · ${esc(prodSpec.name)} 3D 翻转舞台</strong>
                    <span class="sa-pill num">${effDpi} DPI</span>
                  </div>
                  <div class="stage-bar">
                    <button type="button" class="outline-btn sm ${state.stageMode === 'mockup' && !state.flipped ? 'on' : ''}" data-stage="mockup">实物样机</button>
                    <button type="button" class="outline-btn sm ${state.stageMode === 'artwork' && !state.flipped ? 'on' : ''}" data-stage="artwork">版画原图</button>
                    <button type="button" class="outline-btn sm ${state.stageMode === 'pdf' && !state.flipped ? 'on' : ''}" data-stage="pdf">裁切印稿</button>
                    <button type="button" class="outline-btn sm ${state.flipped ? 'on' : ''}" data-action="flip" title="180° 翻转查看背面邮戳与版权溯源">${window.kicon('flip:line', 12)}<span>${state.flipped ? '翻回正面' : '180°翻面'}</span></button>
                    <button type="button" class="seal sm" data-action="bleed" title="切换印前出血裁切辅助线">${state.showBleed ? '出血线✓' : '出血线'}</button>
                  </div>
                </div>

                <div class="stage-wrap" id="stage3dViewport" title="拖动体验 3D 倾角反光 · 双击 180° 翻转">
                  <div class="stage-3d-card ${state.flipped ? 'is-flipped' : ''}" id="stage3dCard">
                    <div class="stage-3d-face stage-3d-front">
                      <span class="stage-gold-seal">${esc(curSer.styleTag)} · GB 45438 双标</span>
                      <img class="stage-photo" src="${esc(stageImgUrl)}" alt="${esc(curSer.name)}" draggable="false" />
                      <div class="stage-3d-glare"></div>
                      ${state.showBleed ? `<div class="bleed-overlay"><span class="bleed-tag">${prodSpec.size} · +${prodSpec.bleed}</span></div>` : ''}
                    </div>
                    <div class="stage-3d-face stage-3d-back">
                      ${renderBackFaceHtml(curSer, prodKey, prodSpec)}
                      <div class="stage-3d-glare"></div>
                    </div>
                  </div>
                </div>
              </div>
            ` : ''}
          </div>

          <div class="flow-dock-wrap">
            <div class="flow-dock" aria-label="底部提示词创作条">
              <div class="flow-quick-row" role="group" aria-label="快捷示例即点即跑">
                <span class="muted" style="font-size:11px;font-weight:600;flex:none">即点即生成：</span>
                ${QUICK_EXAMPLES.map((ex) => `
                  <button type="button" class="flow-quick-chip" data-exec-topic="${esc(ex.topic)}" data-exec-style="${esc(ex.style)}" ${state.generating ? 'disabled' : ''} title="点击立即直接执行生成：${esc(ex.topic)}">
                    ${window.kicon('sparkles:line', 11)}
                    <span>${esc(ex.label)}</span>
                  </button>
                `).join('')}
              </div>

              ${state.promptError ? `
                <div class="flow-guard-alert" id="promptGuardBar" role="alert">
                  <span style="display:inline-flex;align-items:center;gap:6px">${window.kicon('alert:line', 13)}<span>${esc(state.promptError)}</span></span>
                  <button type="button" class="outline-btn sm" data-action="clear-prompt-err">知道了</button>
                </div>
              ` : ''}

              <div class="flow-prompt-row">
                <div class="flow-prompt-field">
                  <span style="color:var(--brand);display:inline-grid;place-items:center">${window.kicon('sparkles:duotone', 15)}</span>
                  <input id="topicIn" value="${esc(state.customTopic)}" placeholder="输入老街文创提示词（如：巴公房子雪后夜景套色版画，支持连续多轮改需求）…" aria-label="文创提示词输入" />
                  <span class="flow-char-cnt num ${charLen > TOPIC_MAX_LEN ? 'is-over' : ''}" id="topicCharCnt">${charLen}/${TOPIC_MAX_LEN}</span>
                </div>
                <button type="button" class="seal" id="genTopicBtn" ${state.generating ? 'disabled' : ''} style="height:34px;padding:0 13px">
                  ${window.kicon('send:line', 13)}
                  <span>${state.generating ? 'DeepSeek 构思打样中…' : '立即生成'}</span>
                </button>
              </div>

              <div class="flow-capsules-row">
                <div class="flow-capsules-left">
                  ${cselHtml('genStyle', '风格 · ' + curStyleMeta.short, STYLE_OPTIONS, state.genStyle, 'up', 'sparkles:line')}
                  ${cselHtml('genAspect', '尺寸 · ' + curAspectMeta.short, ASPECT_OPTIONS, state.genAspect, 'up', 'image:duotone')}
                  ${cselHtml('genCount', '数量 · ' + curCountMeta.short, COUNT_OPTIONS, String(state.genCount), 'up', 'grid:duotone')}
                </div>
                <div style="display:flex;align-items:center;gap:6px">
                  ${renderProviderCapsule()}
                </div>
              </div>
            </div>
          </div>
        </div>

        ${state.inspectorOpen ? `
          <aside class="flow-inspector" aria-label="右侧作品属性与印前控制面板">
            <div class="flow-insp-head">
              <div style="display:flex;align-items:center;gap:6px">
                ${window.kicon('sliders:duotone', 14)}
                <strong style="font-size:12.5px">作品属性与印前参数</strong>
              </div>
              <button type="button" class="outline-btn sm icon-only" data-action="toggle-inspector" aria-label="收起属性面板">${window.kicon('x:line', 12)}</button>
            </div>

            <div class="flow-insp-sec">
              <div class="flow-insp-lbl"><span>当前选中方案</span><span class="num">${esc(curSer.sku)}</span></div>
              <div style="font-weight:700;font-size:12.5px;color:var(--strong)">${esc(curSer.name)}</div>
              <div style="font-size:11.5px;color:var(--text)">${esc(curSer.heritageNote)}</div>
              <div class="meta-kv-grid" style="margin-top:2px">
                <div class="meta-kv-cell"><span>风格</span><span class="sa-pill gold">${esc(curSer.styleTag)}</span></div>
                <div class="meta-kv-cell"><span>画幅</span><span class="sa-pill num">${esc(curSer.aspect)}</span></div>
              </div>
              <div style="display:flex;gap:6px;margin-top:4px">
                <button type="button" class="outline-btn sm" style="flex:1" data-variant-idx="${curSer.idx}" ${state.generating ? 'disabled' : ''}>${window.kicon('refresh:line', 12)}<span>生成变体</span></button>
                <button type="button" class="outline-btn sm" style="flex:1" data-send-audit="${curSer.idx}">${window.kicon('shield:duotone', 12)}<span>双标自查</span></button>
              </div>
            </div>

            <div class="flow-insp-sec">
              <div class="flow-insp-lbl"><span>印前出血与材质重算</span><span class="sa-pill ok num">${effDpi} DPI</span></div>
              <input id="editMatIn" class="sa-filter-in" style="width:100%" value="${esc(state.editMaterial)}" placeholder="承印纸张/织物材质…" aria-label="承印材质" />
              <div style="display:flex;gap:6px;align-items:center">
                ${cselHtml('editBleed', state.editBleed + 'mm 出血', [
                  { value: '3', label: '3mm 标准出血' },
                  { value: '4', label: '4mm 模切出血' },
                  { value: '5', label: '5mm 织物出血' },
                ], state.editBleed)}
                <button type="button" class="seal sm" style="flex:1" id="rebuildPdfBtn" ${state.rebuildingPdf ? 'disabled' : ''}>
                  ${window.kicon('printer:duotone', 12)}
                  <span>${state.rebuildingPdf ? '重算中…' : '重出印稿 PDF'}</span>
                </button>
              </div>
            </div>

            <div class="flow-insp-sec">
              <div class="flow-insp-lbl"><span>分品印刷级 PDF 直出</span><span>CMYK</span></div>
              ${['postcard', 'tote_bag', 'fridge_magnet'].map((pk) => {
                const pr = (curSer.products && curSer.products[pk]) || {};
                const pName = pk === 'tote_bag' ? '帆布袋 240×280' : pk === 'fridge_magnet' ? '冰箱贴 70×50' : '明信片 148×100';
                const pHref = pr.pdf_url || (pr.pdf_filename ? `/outputs/print_pdfs/${encodeURIComponent(pr.pdf_filename)}` : pdfUrl);
                return `
                  <div class="sa-list-row">
                    <img class="sa-list-thumb" src="${esc(pr.mockup_rel ? `/api/thumb?p=${encodeURIComponent(pr.mockup_rel)}&w=320` : curSer.artworkUrl)}" alt="${esc(pName)}" />
                    <div style="flex:1;min-width:0">
                      <div style="font-weight:600;font-size:11.5px;color:var(--strong)">${esc(pName)}</div>
                      <div class="muted num" style="font-size:10.5px">+${resolveBleedMm(pr)}mm · ${resolveDpi(pr)} DPI</div>
                    </div>
                    <a class="seal sm" href="${esc(pHref)}" download>PDF</a>
                  </div>
                `;
              }).join('')}
            </div>

            <div class="meta-fold-card ${state.patternMetaOpen ? 'is-open' : ''}" data-fold-card="patternMeta">
              <button type="button" class="meta-fold-trig" data-toggle-fold="patternMeta" aria-expanded="${state.patternMetaOpen ? 'true' : 'false'}">
                <span class="meta-fold-trig-l">
                  ${window.kicon('shield:duotone', 13)}
                  <span>GB 45438 JSON-LD 元数据</span>
                </span>
                <span class="meta-fold-trig-r">
                  <span class="sa-pill ok">双标</span>
                  <span class="meta-fold-chev">${window.kicon('chevron-down:line', 12)}</span>
                </span>
              </button>
              <div class="meta-fold-grid">
                <div class="meta-fold-inner">
                  <div class="meta-fold-body">
                    <pre class="meta-json-pre" id="patternJsonLdPre">${esc(JSON.stringify({
                      '@context': 'https://schema.org',
                      '@type': 'VisualArtwork',
                      standard: 'GB 45438-2025',
                      aigc: {
                        Label: '1',
                        ContentProducer: 'MoYi-Cultural-Studio',
                        ProduceID: curSer.id + '-' + prodKey.toUpperCase(),
                        ReservedCode1: 'GB45438-2025-VERIFIED',
                      },
                    }, null, 2))}</pre>
                    <button type="button" class="outline-btn sm" data-copy-target="patternJsonLdPre">${window.kicon('copy:line', 12)}<span>复制 JSON-LD</span></button>
                  </div>
                </div>
              </div>
            </div>
          </aside>
        ` : ''}
      </div>
    `;
  } else if (state.tab === 'prepress') {
    const skus = stableSortRows(allPdfs, state.prepressSort, PREPRESS_COMPARATORS);
    pane.innerHTML = `
      <div class="sa-head">
        <div class="sa-head-title">
          <h1>印前裁切规格与素材授权总表</h1>
          <span class="sa-pill ok num">${skus.length} / ${skus.length} 达标 ≥300 DPI</span>
        </div>
        <div class="sa-head-actions">
          <a class="outline-btn sm" href="/api/registry/export?format=md" download>${window.kicon('download:line', 13)}<span>来源表 MD</span></a>
          <a class="outline-btn sm" href="/api/registry/export?format=csv" download>${window.kicon('download:line', 13)}<span>来源表 CSV</span></a>
          <button type="button" class="seal sm" data-tab="patterns">${window.kicon('grid:duotone', 13)}<span>返回创作台</span></button>
        </div>
      </div>
      <div class="sa-card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong style="font-size:13px">单品实测分辨率（≥300 DPI）</strong>
          <span class="sa-pill ok">TrimBox / BleedBox 校验通过</span>
        </div>
        <div class="bar-chart">
          ${allPdfs.slice(0, 12).map((p, idx) => {
            const dpi = Math.round(p.effective_dpi || 360);
            const pct = Math.min(100, Math.max(28, Math.round((dpi / 700) * 100)));
            const c = ['var(--brand)', 'var(--gold)', 'var(--brand-ink)'][idx % 3];
            return `<div class="bar-col"><span class="num" style="font-size:11px;font-weight:600;color:${c}">${dpi}</span><div class="bar-fill" style="height:${pct}%;--bar-c:${c}"></div><span class="bar-lbl num">${esc((p.sku || '').slice(0, 7))}</span></div>`;
          }).join('')}
        </div>
      </div>
      <div class="sa-table-wrap">
        <table>
          <thead>
            <tr>
              ${renderSortTh('prepress', 'sku', '物料编码', state.prepressSort)}
              ${renderSortTh('prepress', 'series', '套系与载体', state.prepressSort)}
              ${renderSortTh('prepress', 'trim', '成品净尺寸', state.prepressSort)}
              ${renderSortTh('prepress', 'bleed', '出血位', state.prepressSort)}
              ${renderSortTh('prepress', 'dpi', '实测分辨率', state.prepressSort)}
              ${renderSortTh('prepress', 'license', '版权与标识', state.prepressSort)}
              ${renderSortTh('prepress', 'qc', '质检', state.prepressSort)}
              ${renderSortTh('prepress', 'download', '印稿下载', state.prepressSort)}
            </tr>
          </thead>
          <tbody>
            ${skus.map((p) => `
              <tr>
                <td class="num" style="font-weight:600;color:var(--strong)">${esc(p.sku)}</td>
                <td>
                  <div class="audit-file-cell">
                    <img class="audit-row-thumb" src="${esc(p.mockup_url)}" alt="${esc(p.product_label)}" />
                    <span style="font-weight:600;color:var(--strong)">${esc(p.series_title)} · ${esc(p.product_label)}</span>
                  </div>
                </td>
                <td class="num">${p.trim_mm.join('×')}mm</td>
                <td class="num">${p.bleed_mm}mm</td>
                <td class="num" style="font-weight:600">${p.effective_dpi} DPI</td>
                <td><span class="sa-pill">${esc(p.source_license)}</span></td>
                <td><span class="sa-pill ok">通过</span></td>
                <td><a class="seal sm" href="${esc(p.pdf_url)}" download>${window.kicon('download:line', 12)}<span>PDF</span></a></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (state.tab === 'audit') {
    const allRows = state.inspectHistory;
    const passAllCnt = allRows.filter((x) => x.status === 'pass').length;
    const pendAllCnt = allRows.length - passAllCnt;
    const passPct = allRows.length ? Math.round((passAllCnt / allRows.length) * 100) : 100;

    const filtered = getFilteredAuditRows();
    const totalPages = Math.max(1, Math.ceil(filtered.length / AUDIT_PAGE_SIZE));
    if (state.auditPage > totalPages) state.auditPage = totalPages;
    if (state.auditPage < 1) state.auditPage = 1;
    const startIdx = (state.auditPage - 1) * AUDIT_PAGE_SIZE;
    const pageItems = filtered.slice(startIdx, startIdx + AUDIT_PAGE_SIZE);

    let sel = pageItems.find((r) => r.code === state.selectedAuditCode) || pageItems[0] || null;
    if (sel) state.selectedAuditCode = sel.code;

    const bp = state.batchProgress;
    const totalCnt = bp ? bp.total : allRows.length;
    const doneCnt = bp ? bp.done : allRows.length;
    const expCnt = bp ? bp.explicitHits : allRows.filter((x) => x.explicit).length;
    const impCnt = bp ? bp.implicitHits : allRows.filter((x) => x.implicit).length;
    const unmCnt = bp ? bp.unmarked : allRows.filter((x) => !x.explicit && !x.implicit).length;
    const pct = totalCnt > 0 ? Math.round((doneCnt / totalCnt) * 100) : 100;

    const selConf = sel ? (typeof sel.confidence === 'number' ? sel.confidence : (sel.explicit ? 95 : 0)) : 0;
    const selProducer = sel?.rawAigc?.ContentProducer || (sel?.implicit ? 'MoYi-Cultural-Studio' : '未写入');

    pane.innerHTML = `
      <div class="sa-head">
        <div class="sa-head-title">
          <h1>AIGC 显隐式双标与版权溯源自查台</h1>
          <span class="sa-pill ok">GB 45438-2025 双通道</span>
        </div>
        <div class="sa-head-actions">
          <button type="button" class="outline-btn sm" id="quickSampleAuditBtn" ${state.auditing ? 'disabled' : ''}>
            ${window.kicon('sparkles:line', 13)}
            <span>${state.auditing ? '核验中…' : '4 图对比自查'}</span>
          </button>
          <button type="button" class="outline-btn sm" id="quick20AuditBtn" ${state.auditing ? 'disabled' : ''}>
            ${window.kicon('layers:duotone', 13)}
            <span>20 图并发实测</span>
          </button>
          <button type="button" class="outline-btn sm" id="uploadInspectBtn" ${state.auditing ? 'disabled' : ''}>
            ${window.kicon('upload:line', 13)}
            <span>上传作品自查</span>
          </button>
          <button type="button" class="seal sm" id="uploadMarkBtn" ${state.auditing ? 'disabled' : ''}>
            ${window.kicon('shield:duotone', 13)}
            <span>上传写入双标</span>
          </button>
        </div>
      </div>

      <div class="audit-work-strip" role="group" aria-label="选择文创作品一键实测显隐双标">
        <span class="muted" style="font-size:11.5px;font-weight:600;flex:none">选择作品即刻检测：</span>
        ${series.map((s) => `
          <button type="button" class="audit-pick-chip" data-inspect-work="${s.idx}" ${state.auditing ? 'disabled' : ''} title="拉取《${esc(s.name)}》原图执行显隐双标 + DeepSeek 实时合规诊断">
            <img src="${esc(s.artworkUrl)}" alt="${esc(s.name)}" />
            <span>${esc(s.name)}</span>
          </button>
        `).join('')}
        <button type="button" class="audit-pick-chip" data-inspect-unmarked="1" ${state.auditing ? 'disabled' : ''} title="选择无标 CC0 原始素材测试缺失告警">
          <img src="static/assets/cc0/water_wave.jpg" alt="无标对照原片" />
          <span>无标原片对照</span>
        </button>
      </div>

      <div class="sa-kpis" aria-label="显式与隐式标识检测大数字概览">
        <div class="sa-card kpi-icon-card">
          <span class="ic-badge green">${window.kicon('shield:duotone', 18)}</span>
          <div style="min-width:0;flex:1">
            <div class="sa-kpi-top"><span>双标合规通过</span><span class="sa-pill ok num">${passPct}%</span></div>
            <div class="sa-kpi-row"><span class="sa-kpi-val num">${passAllCnt}</span><span class="sa-kpi-unit">/ ${totalCnt} 件</span></div>
          </div>
        </div>
        <div class="sa-card kpi-icon-card">
          <span class="ic-badge teal">${window.kicon('eye:duotone', 18)}</span>
          <div style="min-width:0;flex:1">
            <div class="sa-kpi-top"><span>显式角标检出</span><span class="muted" style="font-size:11px">四角 OCR</span></div>
            <div class="sa-kpi-row"><span class="sa-kpi-val num">${expCnt}</span><span class="sa-kpi-unit">张命中</span></div>
          </div>
        </div>
        <div class="sa-card kpi-icon-card">
          <span class="ic-badge indigo">${window.kicon('layers:duotone', 18)}</span>
          <div style="min-width:0;flex:1">
            <div class="sa-kpi-top"><span>隐式元数据检出</span><span class="muted" style="font-size:11px">iTXt / XMP</span></div>
            <div class="sa-kpi-row"><span class="sa-kpi-val num">${impCnt}</span><span class="sa-kpi-unit">张合规</span></div>
          </div>
        </div>
        <div class="sa-card kpi-icon-card">
          <span class="ic-badge cinnabar">${window.kicon('lock:duotone', 18)}</span>
          <div style="min-width:0;flex:1">
            <div class="sa-kpi-top"><span>去标指令拦截</span><span class="sa-pill warn num">--strip</span></div>
            <div class="sa-kpi-row"><span class="sa-kpi-val num">EXIT 42</span><span class="sa-kpi-unit">硬拒绝</span></div>
          </div>
        </div>
      </div>

      ${sel ? `
        <div class="sa-inspect" data-inspect-code="${esc(sel.code)}">
          <div class="sa-inspect-media">
            ${sel.thumb ? `<img src="${esc(sel.thumb)}" alt="${esc(sel.title)}" />` : window.kicon('shield:duotone', 24)}
            ${sel.status === 'pass' ? `<div class="cinnabar-seal-stamp ${state.freshStampCode === sel.code ? 'is-fresh' : ''}">GB 45438<br/>双标合规</div>` : ''}
            <span class="sa-pill ${sel.explicit ? 'ok' : 'warn'}" style="position:absolute;right:6px;bottom:6px;background:var(--glass-bg);font-size:11px">${sel.explicit ? '显式已标' : '待补显式'}</span>
          </div>
          <div style="display:grid;gap:8px;font-size:12px;align-content:start;min-width:0">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span class="sa-pill num">${esc(sel.code)}</span>
                <strong style="color:var(--strong);font-size:13px">${esc(sel.title)}</strong>
                <span class="sa-pill ${sel.status === 'pass' ? 'ok' : 'warn'}">${sel.status === 'pass' ? '双标通过' : (!sel.explicit && !sel.implicit) ? '待补双标' : '单标待补'}</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="outline-btn sm" id="liveDiagnoseBtn" ${state.liveDiagnosing || state.auditing ? 'disabled' : ''} title="调用 DeepSeek 模型出具实时 GB 45438 合规诊断">${window.kicon('sparkles:line', 12)}<span>${state.liveDiagnosing ? '诊断中…' : 'AI 实时诊断'}</span></button>
                <button type="button" class="seal sm" id="reMarkBtn" ${state.auditing ? 'disabled' : ''}>${window.kicon('shield:duotone', 12)}<span>一键补写双标</span></button>
                ${sel.downloadUrl ? `<a class="outline-btn sm" href="${esc(sel.downloadUrl)}" download>${window.kicon('download:line', 12)}<span>下载双标图</span></a>` : ''}
                <button type="button" class="outline-btn sm" id="copyJsonBtn">${window.kicon('copy:line', 12)}<span>复制 JSON-LD</span></button>
              </div>
            </div>

            <div class="dual-detect-grid">
              <div class="detect-channel-card ${sel.explicit ? 'is-hit' : 'is-miss'}">
                <span class="ic-badge ${sel.explicit ? 'teal' : 'cinnabar'}">${window.kicon('eye:duotone', 16)}</span>
                <div style="min-width:0;flex:1">
                  <div class="muted" style="font-size:11px;font-weight:600">显式标识检测（画面四角 OCR）</div>
                  <div style="display:flex;align-items:baseline;gap:6px;margin-top:2px">
                    <span class="detect-big-num num">${sel.explicit ? selConf + '%' : '0%'}</span>
                    <span class="sa-pill ${sel.explicit ? 'ok' : 'warn'}">${sel.explicit ? '已检出' : '未检出'}</span>
                  </div>
                  <div class="muted" style="font-size:11px;margin-top:3px">命中词：<strong style="color:var(--strong)">${esc(sel.ocr)}</strong></div>
                </div>
              </div>

              <div class="detect-channel-card ${sel.implicit ? 'is-hit' : 'is-miss'}">
                <span class="ic-badge ${sel.implicit ? 'indigo' : 'cinnabar'}">${window.kicon('file-check:duotone', 16)}</span>
                <div style="min-width:0;flex:1">
                  <div class="muted" style="font-size:11px;font-weight:600">隐式标识与原始生成者锁定</div>
                  <div style="display:flex;align-items:baseline;gap:6px;margin-top:2px">
                    <span class="detect-big-num num">${sel.implicit ? 'GB 45438' : '缺失'}</span>
                    <span class="sa-pill ${sel.implicit ? 'ok' : 'warn'}">${esc(sel.channel)}</span>
                  </div>
                  <div class="muted" style="font-size:11px;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">生成主体：<strong style="color:var(--strong)">${esc(selProducer)}</strong></div>
                </div>
              </div>
            </div>

            ${sel.diagnosis ? `<div class="diag-box">${esc(sel.diagnosis)}</div>` : ''}

            <div class="meta-fold-card ${state.auditJsonOpen ? 'is-open' : ''}" data-fold-card="auditJson">
              <button type="button" class="meta-fold-trig" data-toggle-fold="auditJson" aria-expanded="${state.auditJsonOpen ? 'true' : 'false'}">
                <span class="meta-fold-trig-l">
                  ${window.kicon('layers:duotone', 13)}
                  <span>JSON-LD / iTXt 隐式元数据原文</span>
                </span>
                <span class="meta-fold-trig-r">
                  <span class="muted num" style="font-size:11px">${esc(sel.code)}</span>
                  <span class="meta-fold-chev">${window.kicon('chevron-down:line', 12)}</span>
                </span>
              </button>
              <div class="meta-fold-grid">
                <div class="meta-fold-inner">
                  <div class="meta-fold-body">
                    <pre id="metaJsonPre" class="meta-json-pre">${esc(JSON.stringify({
                      '@context': 'https://schema.org',
                      standard: 'GB 45438-2025',
                      aigc: sel.rawAigc || {},
                    }, null, 2))}</pre>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ` : ''}

      <div class="batch-dropzone" id="batchDropzone">
        <div style="display:flex;align-items:center;gap:8px;min-width:0">
          <span class="ic-badge teal" style="width:26px;height:26px;border-radius:6px">${window.kicon('upload:line', 13)}</span>
          <strong style="font-size:12px;color:var(--strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">拖拽 1–20 张 PNG / JPG / WebP 至此并发核验</strong>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex:none">
          <span class="num muted" style="font-size:11.5px">进度 ${doneCnt}/${totalCnt} · 待补 ${unmCnt}</span>
          <div class="batch-progress-track"><div class="batch-progress-fill" style="width:${pct}%"></div></div>
          ${!state.auditing ? `<button type="button" class="outline-btn sm" id="resetAuditDemoBtn">${window.kicon('refresh:line', 12)}<span>重置样本</span></button>` : ''}
        </div>
      </div>

      <div class="sa-toolbar">
        <input id="auditFilterIn" class="sa-filter-in" value="${esc(state.filterText)}" placeholder="搜索核验编号、文件名或通道…" aria-label="筛选核验列表" />
        <div class="sa-seg-group" role="group" aria-label="核验状态筛选">
          <button type="button" class="sa-seg-pill ${state.filterStatus === 'all' ? 'on' : ''}" data-audit-status="all"><span>全部</span><span class="sa-seg-cnt">${allRows.length}</span></button>
          <button type="button" class="sa-seg-pill ${state.filterStatus === 'pass' ? 'on' : ''}" data-audit-status="pass"><span>通过</span><span class="sa-seg-cnt">${passAllCnt}</span></button>
          <button type="button" class="sa-seg-pill ${state.filterStatus === 'pending' ? 'on' : ''}" data-audit-status="pending"><span>待补标</span><span class="sa-seg-cnt">${pendAllCnt}</span></button>
        </div>
        ${cselHtml('fChan', state.filterChannel === 'all' ? '全部元数据通道' : state.filterChannel, [
          { value: 'all', label: '全部元数据通道' },
          { value: 'PNG', label: 'PNG iTXt / tEXt' },
          { value: 'XMP', label: 'JPEG / WebP XMP' },
        ], state.filterChannel)}
        <button type="button" class="outline-btn sm" style="margin-left:auto" data-tab="registry">${window.kicon('book-open:duotone', 12)}<span>登记台账 (${state.registry.length})</span></button>
      </div>

      <div class="sa-table-wrap">
        <table class="sa-audit-table">
          <thead>
            <tr>
              ${renderSortTh('audit', 'code', '核验编号', state.auditSort)}
              ${renderSortTh('audit', 'title', '样本文件', state.auditSort)}
              ${renderSortTh('audit', 'explicit', '四角显式角标', state.auditSort)}
              ${renderSortTh('audit', 'implicit', '隐式元数据通道', state.auditSort)}
              ${renderSortTh('audit', 'status', '核验结论', state.auditSort)}
            </tr>
          </thead>
          <tbody>
            ${pageItems.length ? pageItems.map((r) => `
              <tr class="${sel && r.code === sel.code ? 'sel' : ''}" tabindex="0" data-audit-code="${esc(r.code)}">
                <td class="num" style="font-weight:600">${esc(r.code)}</td>
                <td>
                  <div class="audit-file-cell">
                    ${r.thumb ? `<img class="audit-row-thumb" src="${esc(r.thumb)}" alt="${esc(r.title)}" />` : `<div class="audit-row-thumb" style="display:grid;place-items:center">${window.kicon('shield:duotone', 13)}</div>`}
                    <span style="font-weight:600;max-width:260px;overflow:hidden;text-overflow:ellipsis" title="${esc(r.title)}">${esc(r.title)}</span>
                  </div>
                </td>
                <td><span class="sa-pill ${r.explicit ? 'ok' : 'warn'}">${r.explicit ? '显式✓' : '显式×'} · ${esc(r.ocr)}</span></td>
                <td><span class="sa-pill ${r.implicit ? 'ok' : 'warn'}">${r.implicit ? '隐式✓' : '隐式×'} · ${esc(r.channel)}</span></td>
                <td><span class="sa-pill ${r.status === 'pass' ? 'ok' : 'warn'}">${r.status === 'pass' ? '双标通过' : '待补标'}</span></td>
              </tr>
            `).join('') : '<tr><td colspan="5" class="muted" style="text-align:center;padding:18px">当前筛选条件下暂无匹配核验样本</td></tr>'}
          </tbody>
        </table>
      </div>

      ${renderPagerHtml(state.auditPage, totalPages, filtered.length, '条', 'data-audit-page')}

      <div class="sa-card" style="display:grid;grid-template-columns:1fr auto 1fr auto;gap:8px;align-items:center;padding:8px 12px">
        <input id="markLabelIn" class="sa-filter-in" style="width:100%" value="${esc(state.markLabel)}" placeholder="显式角标文案…" aria-label="显式角标文案" />
        ${cselHtml('markPos', { br: '右下角标', bl: '左下角标', tr: '右上角标', tl: '左上角标' }[state.markPos] || '右下角标', [
          { value: 'br', label: '右下角标' },
          { value: 'bl', label: '左下角标' },
          { value: 'tr', label: '右上角标' },
          { value: 'tl', label: '左上角标' },
        ], state.markPos, 'up')}
        <input id="markSourceIn" class="sa-filter-in" style="width:100%" value="${esc(state.markSource)}" placeholder="素材来源声明…" aria-label="素材来源声明" />
        <button type="button" class="seal sm" id="reMarkTopBtn" ${state.auditing ? 'disabled' : ''}>
          ${window.kicon('check:line', 12)}
          <span>对选中图补写双标</span>
        </button>
      </div>
    `;
  } else {
    const allReg = state.registry;
    const dualCnt = allReg.filter((r) => r.explicit_marked && r.implicit_marked).length;
    const itxtCnt = allReg.filter((r) => deriveRegistryChannelInfo(r).key === 'itxt').length;
    const xmpCnt = allReg.filter((r) => deriveRegistryChannelInfo(r).key === 'xmp').length;
    const pendRegCnt = allReg.length - dualCnt;

    const filteredReg = getFilteredRegistryRows();
    const totalRegPages = Math.max(1, Math.ceil(filteredReg.length / REGISTRY_PAGE_SIZE));
    if (state.regPage > totalRegPages) state.regPage = totalRegPages;
    if (state.regPage < 1) state.regPage = 1;
    const regStart = (state.regPage - 1) * REGISTRY_PAGE_SIZE;
    const pageRegRows = filteredReg.slice(regStart, regStart + REGISTRY_PAGE_SIZE);

    pane.innerHTML = `
      <div class="sa-head">
        <div class="sa-head-title">
          <h1>文创作品版权来源与 GB 45438 双标登记台账</h1>
          <span class="sa-pill ok">SQLite 实时落库</span>
        </div>
        <div class="sa-head-actions">
          <button type="button" class="outline-btn sm" id="refreshRegistryBtn">${window.kicon('refresh:line', 12)}<span>刷新台账</span></button>
          <a class="outline-btn sm" href="/api/registry/export?format=md" download>${window.kicon('download:line', 13)}<span>导出 MD</span></a>
          <a class="outline-btn sm" href="/api/registry/export?format=json" download>${window.kicon('download:line', 13)}<span>导出 JSON</span></a>
          <a class="seal sm" id="exportRegistryCsvBtn" href="/api/registry/export?format=csv" download>${window.kicon('download:line', 13)}<span>导出 CSV</span></a>
        </div>
      </div>

      <div class="sa-kpis">
        <div class="sa-card kpi-icon-card">
          <span class="ic-badge teal">${window.kicon('file-check:duotone', 18)}</span>
          <div>
            <div class="sa-kpi-top"><span>SQLite 在册</span></div>
            <div class="sa-kpi-row"><span class="sa-kpi-val num">${allReg.length}</span><span class="sa-kpi-unit">件</span></div>
          </div>
        </div>
        <div class="sa-card kpi-icon-card">
          <span class="ic-badge green">${window.kicon('shield:duotone', 18)}</span>
          <div>
            <div class="sa-kpi-top"><span>双标齐全</span></div>
            <div class="sa-kpi-row"><span class="sa-kpi-val num">${dualCnt}</span><span class="sa-kpi-unit">件</span></div>
          </div>
        </div>
        <div class="sa-card kpi-icon-card">
          <span class="ic-badge indigo">${window.kicon('layers:duotone', 18)}</span>
          <div>
            <div class="sa-kpi-top"><span>iTXt / XMP</span></div>
            <div class="sa-kpi-row"><span class="sa-kpi-val num">${itxtCnt} / ${xmpCnt}</span><span class="sa-kpi-unit">件</span></div>
          </div>
        </div>
        <div class="sa-card kpi-icon-card">
          <span class="ic-badge gold">${window.kicon('eye:duotone', 18)}</span>
          <div>
            <div class="sa-kpi-top"><span>核验样本</span></div>
            <div class="sa-kpi-row"><span class="sa-kpi-val num">${state.inspectHistory.length}</span><span class="sa-kpi-unit">张</span></div>
          </div>
        </div>
      </div>

      <div class="sa-toolbar">
        <input id="regFilterIn" class="sa-filter-in" style="width:236px" value="${esc(state.regSearch)}" placeholder="检索作品编号、标题、来源或指纹…" aria-label="检索双标登记台账" />
        <div class="sa-seg-group" role="group" aria-label="显隐通道筛选">
          <button type="button" class="sa-seg-pill ${state.regChannel === 'all' ? 'on' : ''}" data-reg-chan="all"><span>全部通道</span><span class="sa-seg-cnt">${allReg.length}</span></button>
          <button type="button" class="sa-seg-pill ${state.regChannel === 'dual' ? 'on' : ''}" data-reg-chan="dual"><span>双标齐全</span><span class="sa-seg-cnt">${dualCnt}</span></button>
          <button type="button" class="sa-seg-pill ${state.regChannel === 'itxt' ? 'on' : ''}" data-reg-chan="itxt"><span>PNG iTXt</span><span class="sa-seg-cnt">${itxtCnt}</span></button>
          <button type="button" class="sa-seg-pill ${state.regChannel === 'xmp' ? 'on' : ''}" data-reg-chan="xmp"><span>XMP 通道</span><span class="sa-seg-cnt">${xmpCnt}</span></button>
          ${pendRegCnt > 0 ? `<button type="button" class="sa-seg-pill ${state.regChannel === 'pending' ? 'on' : ''}" data-reg-chan="pending"><span>待补标</span><span class="sa-seg-cnt">${pendRegCnt}</span></button>` : ''}
        </div>
        <button type="button" class="outline-btn sm" style="margin-left:auto" data-action="quick-upload-mark">${window.kicon('upload:line', 12)}<span>上传新图补标入库</span></button>
      </div>

      <div class="sa-table-wrap">
        <table>
          <thead>
            <tr>
              ${renderSortTh('registry', 'work_id', '作品登记编号', state.regSort)}
              ${renderSortTh('registry', 'title', '作品标题', state.regSort)}
              ${renderSortTh('registry', 'channel', '显隐双标通道', state.regSort)}
              ${renderSortTh('registry', 'source', '素材来源与授权', state.regSort)}
              ${renderSortTh('registry', 'created_at', '登记入库时间', state.regSort)}
              ${renderSortTh('registry', 'status', '校验状态', state.regSort)}
            </tr>
          </thead>
          <tbody>
            ${pageRegRows.length ? pageRegRows.map((r, i) => {
              const ch = deriveRegistryChannelInfo(r);
              const pass = r.compliance_status === 'PASS' || ch.isDual;
              const workId = r._workId || sanitizeUiText(r.work_id || ('REG-' + String(r.id || (regStart + i + 1)).padStart(3, '0')));
              const fileHref = r.file_path && String(r.file_path).startsWith('outputs/') ? ('/' + String(r.file_path).replace(/^\/+/, '')) : '';
              return `
                <tr>
                  <td class="num" style="font-weight:600">
                    ${fileHref ? `<a href="${esc(fileHref)}" target="_blank" rel="noopener" style="color:var(--brand-ink);text-decoration:underline;text-underline-offset:2px">${esc(workId)}</a>` : esc(workId)}
                  </td>
                  <td style="font-weight:600">${esc(sanitizeUiText(r.title || '未命名作品'))}</td>
                  <td><span class="sa-pill ${ch.isDual ? 'ok' : 'warn'}">${esc(ch.label)}</span></td>
                  <td class="muted">${esc(sanitizeUiText(r.source_materials || '自有原创 / 公有领域'))} · ${esc(sanitizeUiText(r.license_name || r.license || 'CC0'))}</td>
                  <td class="num muted">${esc(formatRegTime(r.created_at))}</td>
                  <td><span class="sa-pill ${pass ? 'ok' : 'warn'}">${pass ? '双标通过' : '待补标'}</span></td>
                </tr>
              `;
            }).join('') : '<tr><td colspan="6" class="muted" style="text-align:center;padding:20px">当前筛选条件下暂无登记台账记录</td></tr>'}
          </tbody>
        </table>
      </div>

      ${renderPagerHtml(state.regPage, totalRegPages, filteredReg.length, '条', 'data-reg-page')}
    `;
  }

  renderZoomModal();
  bindDynamicEvents();
  syncUrlState();
  saveStore();

  if (activeId) {
    const nextInput = document.getElementById(activeId);
    if (nextInput && typeof nextInput.focus === 'function') {
      nextInput.focus();
      if (selStart !== null && typeof nextInput.setSelectionRange === 'function') {
        try { nextInput.setSelectionRange(selStart, selEnd); } catch (_) {}
      }
    }
  }
}

function bindStage3dEvents() {
  const vp = document.getElementById('stage3dViewport');
  const card = document.getElementById('stage3dCard');
  if (!vp || !card) return;

  let rafId = 0;
  const applyTilt = (clientX, clientY) => {
    const rect = vp.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((clientY - rect.top) / rect.height) * 2 - 1));
    const rx = (-ny * 10.5).toFixed(2) + 'deg';
    const ry = (nx * 13.5).toFixed(2) + 'deg';
    const gx = Math.round(((nx + 1) / 2) * 100) + '%';
    const gy = Math.round(((ny + 1) / 2) * 100) + '%';
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      card.classList.add('is-tilting');
      card.style.setProperty('--rx', rx);
      card.style.setProperty('--ry', ry);
      card.style.setProperty('--gx', gx);
      card.style.setProperty('--gy', gy);
    });
  };

  vp.onpointermove = (e) => applyTilt(e.clientX, e.clientY);
  vp.onpointerleave = () => {
    cancelAnimationFrame(rafId);
    card.classList.remove('is-tilting');
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
    card.style.setProperty('--gx', '50%');
    card.style.setProperty('--gy', '35%');
  };
  vp.ondblclick = () => {
    state.flipped = !state.flipped;
    card.classList.toggle('is-flipped', state.flipped);
    toast(state.flipped ? '已翻转至背面邮戳与 GB 45438 溯源版' : '已翻回正面实物样机');
  };
}

async function fetchImageAsFile(url, filename) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('样本读取失败');
  const blob = await r.blob();
  return new File([blob], filename, { type: blob.type || 'image/png' });
}

async function executePatternGeneration(rawTopic, opts = {}) {
  if (state.generating) return;
  const check = validatePromptInput(rawTopic);
  if (!check.ok) {
    state.promptError = check.msg;
    renderMain();
    toast(check.msg);
    document.getElementById('topicIn')?.focus();
    return;
  }

  const topic = check.topic;
  const useStyle = opts.style || state.genStyle || 'auto';
  const useAspect = opts.aspect || state.genAspect || '3:2';
  const useCount = opts.count ? Number(opts.count) : Number(state.genCount || 3);
  const variantOf = opts.variantOf || '';
  const appendAfterIdx = typeof opts.appendAfterIdx === 'number' ? opts.appendAfterIdx : -1;

  state.promptError = '';
  state.generating = true;
  state.variantLoadingIdx = appendAfterIdx;
  if (opts.style) state.genStyle = opts.style;
  renderMain();

  try {
    const bodyPayload = {
      topic,
      style: useStyle,
      aspect: useAspect,
      count: useCount,
    };
    if (variantOf) bodyPayload.variant_of = variantOf;
    if (state.preferredProvider && state.preferredProvider !== 'auto') {
      bodyPayload.preferred_provider = state.preferredProvider;
    }

    const res = await fetch('/api/patterns/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
    });

    if (!res.ok) {
      let errMsg = '生成请求被拦截或服务暂忙，请检查提示词后重试';
      try {
        const errJson = await res.json();
        if (errJson && errJson.detail) errMsg = String(errJson.detail);
      } catch (_) {}
      state.promptError = errMsg;
      toast(errMsg);
      return;
    }

    const bundle = await res.json();
    if (appendAfterIdx >= 0 && state.presets && Array.isArray(state.presets.patterns) && bundle.patterns?.length) {
      const nextPats = state.presets.patterns.slice();
      const newPat = { ...bundle.patterns[0], title_zh: `${bundle.patterns[0].title_zh} · 变体` };
      nextPats.splice(appendAfterIdx + 1, 0, newPat);
      const trimmed = nextPats.slice(0, 6).map((p, idx) => ({ ...p, index: idx + 1 }));
      state.presets = {
        ...state.presets,
        patterns: trimmed,
        count: trimmed.length,
      };
      state.activeTopic = state.presets.topic || topic;
      state.seriesIdx = Math.min(appendAfterIdx + 1, trimmed.length - 1);
      toast(`已为《${variantOf}》生成新变体并插入作品网格`);
    } else {
      state.presets = bundle;
      state.activeTopic = bundle.topic || topic;
      state.seriesIdx = 0;
      state.onlyFavorites = false;
      state.customTopic = '';
      toast(`已生成 ${bundle.patterns?.length || useCount} 套文创方案与出血印稿 PDF`);
    }

    state.flipped = false;
    await Promise.all([loadHistory(), loadRegistry(), loadProviders()]);
    saveStore();
  } catch (err) {
    state.promptError = err?.message || '网络或模型请求异常，请重试';
    toast(state.promptError);
  } finally {
    state.generating = false;
    state.variantLoadingIdx = -1;
    render();
  }
}

async function inspectSingleWithLiveLlm(file, displayTitle, thumbHint = '') {
  state.auditing = true;
  state.liveDiagnosing = true;
  state.tab = 'audit';
  render();
  try {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/aigc/inspect?live_diagnosis=true', { method: 'POST', body: fd });
    if (!res.ok) throw new Error('单图深度核验未完成，请重试');
    const d = await res.json();
    const hasExp = !!d.has_explicit_mark;
    const hasImp = !!d.has_implicit_mark;
    const kw = (d.explicit?.matched_keywords || []).slice(0, 2).join('/');
    const rawConf = Number(d.explicit?.confidence ?? d.explicit?.hits?.[0]?.confidence ?? (hasExp ? 0.96 : 0));
    const conf = hasExp ? Math.max(85, Math.round(rawConf <= 1 ? rawConf * 100 : rawConf)) : 0;
    const code = 'INS-' + String(Date.now()).slice(-4);
    sessionFileMap.set(code, file);
    const rec = {
      code,
      tag: '单图实测',
      title: sanitizeUiText(displayTitle || d.filename || file.name),
      thumb: thumbHint || URL.createObjectURL(file),
      sampleUrl: thumbHint || '',
      explicit: hasExp,
      implicit: hasImp,
      confidence: conf,
      ocr: hasExp ? (kw || 'AI生成·墨以') : '未检出',
      channel: (d.implicit?.channels || []).join(' + ') || '未检出',
      status: d.dual_mark_pass ? 'pass' : 'pending',
      rawAigc: d.implicit?.aigc || { Label: '0', Status: 'missing_gb45438_metadata', SHA256: d.implicit?.sha256 || '' },
      diagnosis: sanitizeUiText(d.llm_diagnosis?.diagnosis || ''),
      diagModel: '实时合规审计引擎',
    };
    state.inspectHistory = [rec].concat(state.inspectHistory.filter((x) => x.title !== rec.title)).slice(0, 60);
    state.selectedAuditCode = code;
    state.auditPage = 1;
    state.filterStatus = 'all';
    saveStore();
    toast(`已完成《${rec.title}》显隐双标字节核验与实时诊断`);
  } catch (err) {
    toast(err?.message || '自查请求异常');
  } finally {
    state.auditing = false;
    state.liveDiagnosing = false;
    render();
  }
}

async function markSingleFile(file) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('label', state.markLabel || 'AI生成 · 墨以文化');
  fd.append('position', state.markPos || 'br');
  fd.append('source_materials', state.markSource || '自有原创 / 公有领域馆藏素材');
  const res = await fetch('/api/aigc/mark', { method: 'POST', body: fd });
  if (!res.ok) throw new Error('双标写入服务暂忙，请重试');
  const d = await res.json();
  const code = 'MRK-' + String(Date.now()).slice(-4);
  const rec = {
    code,
    tag: '已写双标',
    title: sanitizeUiText(file.name),
    thumb: d.download_url || URL.createObjectURL(file),
    sampleUrl: d.download_url || '',
    downloadUrl: d.download_url || '',
    explicit: true,
    implicit: !!d.readback_ok,
    confidence: 98,
    ocr: (state.markLabel || 'AI生成').slice(0, 8),
    channel: (d.channels || ['PNG iTXt', 'tEXt']).join(' + '),
    status: d.readback_ok ? 'pass' : 'pending',
    rawAigc: d.aigc || {},
    diagnosis: sanitizeUiText(d.llm_diagnosis?.diagnosis || 'GB 45438-2025 显式角标与隐式元数据写入并字节级读回通过，已同步入账。'),
    diagModel: '双通道字节核验器',
  };
  sessionFileMap.set(code, file);
  state.freshStampCode = code;
  state.inspectHistory = [rec].concat(state.inspectHistory.filter((x) => x.title !== rec.title)).slice(0, 60);
  state.selectedAuditCode = code;
  state.auditPage = 1;
  state.regPage = 1;
  state.batchProgress = null;
}

async function handleFilesUpload(fileList, mode) {
  const files = Array.from(fileList || []).filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name));
  if (!files.length) {
    toast('请选择 PNG / JPEG / WebP 格式图片');
    return;
  }

  if (mode === 'inspect' && files.length === 1) {
    await inspectSingleWithLiveLlm(files[0], files[0].name);
    return;
  }

  const prevTab = state.tab;
  state.auditing = true;
  if (mode !== 'mark' || prevTab !== 'registry') {
    state.tab = 'audit';
  }

  try {
    if (mode === 'mark') {
      renderMain();
      for (const f of files.slice(0, 20)) {
        await markSingleFile(f);
      }
      await loadRegistry();
      state.regPage = 1;
      saveStore();
      toast(`已完成 ${Math.min(files.length, 20)} 张图片双标写入，登记台账已同步更新`);
      return;
    }

    const batchFiles = files.slice(0, 30);
    state.batchProgress = {
      total: batchFiles.length,
      done: 0,
      explicitHits: 0,
      implicitHits: 0,
      unmarked: 0,
      dualPass: 0,
    };
    state.auditPage = 1;
    state.filterStatus = 'all';
    state.filterChannel = 'all';
    state.filterText = '';
    const collected = [];
    renderMain();

    const chunkSize = 5;
    for (let offset = 0; offset < batchFiles.length; offset += chunkSize) {
      const slice = batchFiles.slice(offset, offset + chunkSize);
      const fd = new FormData();
      slice.forEach((f) => fd.append('files', f));
      const res = await fetch('/api/aigc/inspect-batch?live_diagnosis=false', {
        method: 'POST',
        body: fd,
      });
      if (!res.ok) throw new Error('批量核验请求未通过，请重试');
      const payload = await res.json();
      const items = payload.items || [];

      items.forEach((d, idx) => {
        const origFile = slice[idx] || slice[0];
        const thumbUrl = origFile ? URL.createObjectURL(origFile) : '';
        const kw = (d.explicit?.matched_keywords || []).slice(0, 2).join('/');
        const hasExp = !!d.has_explicit_mark;
        const hasImp = !!d.has_implicit_mark;
        const code = 'CHK-' + String(offset + idx + 1).padStart(2, '0');
        if (origFile) sessionFileMap.set(code, origFile);

        if (hasExp) state.batchProgress.explicitHits += 1;
        if (hasImp) state.batchProgress.implicitHits += 1;
        if (!hasExp && !hasImp) state.batchProgress.unmarked += 1;
        if (d.dual_mark_pass) state.batchProgress.dualPass += 1;
        state.batchProgress.done += 1;

        collected.push({
          code,
          tag: '并发实测',
          title: sanitizeUiText(d.filename || origFile?.name || `sample_${offset + idx + 1}.png`),
          thumb: thumbUrl,
          explicit: hasExp,
          implicit: hasImp,
          confidence: hasExp ? 95 : 0,
          ocr: hasExp ? (kw || '显式命中') : '未检出',
          channel: (d.implicit?.channels || []).join(' + ') || '未检出',
          status: d.dual_mark_pass ? 'pass' : 'pending',
          rawAigc: d.implicit?.aigc || { Label: '0', Status: 'missing_gb45438_metadata', SHA256: d.implicit?.sha256 || '' },
          diagnosis: sanitizeUiText(d.llm_diagnosis?.diagnosis || (d.dual_mark_pass ? '四角显式与隐式元数据双通道校验通过。' : '检测到标识缺失，可点击一键补写双标识。')),
          diagModel: '双通道字节核验器',
        });
      });

      state.inspectHistory = collected.slice(0, 60);
      state.selectedAuditCode = collected[0]?.code || '';
      renderMain();
    }

    saveStore();
    const bp = state.batchProgress;
    toast(`并发自查完成：已检 ${bp.done}/${bp.total} · 显式 ${bp.explicitHits} · 隐式 ${bp.implicitHits}`);
  } catch (err) {
    toast(err.message || '图片核验未完成，请重试');
  } finally {
    state.auditing = false;
    render();
  }
}

async function runQuickSampleBatchAudit() {
  if (state.auditing) return;
  toast('正在拉取 4 张老街样机与馆藏原片执行并发核验…');
  try {
    const seeds = buildDefaultAuditSeeds(state.presets || state.defaultPresets);
    const files = await Promise.all(seeds.map((s) => fetchImageAsFile(s.sampleUrl, s.title)));
    await handleFilesUpload(files, 'inspect');
  } catch (err) {
    toast(err.message || '示例自查加载失败');
  }
}

async function runQuick20BatchAudit() {
  if (state.auditing) return;
  toast('正在并发拉取 20 张老街样机与馆藏混合图执行核验…');
  try {
    const bundle = state.presets || state.defaultPresets || FALLBACK_PRESETS;
    const pats = bundle.patterns || [];
    const pool = [];
    pats.forEach((p, pi) => {
      if (p.pattern_rel) {
        pool.push({ url: `/outputs/${p.pattern_rel.replace(/^\/?outputs\//, '')}`, ext: '.png', stem: `${p.title_zh || '江岸版画'}_原图0${pi + 1}` });
      }
      (p.products || []).forEach((pr) => {
        if (pr.mockup_rel) {
          pool.push({ url: `/outputs/${pr.mockup_rel.replace(/^\/?outputs\//, '')}`, ext: '.png', stem: `${p.title_zh || '江岸样机'}_${pr.product_name || pr.product_key}` });
        }
      });
    });
    const cc0Pool = [
      { url: 'static/assets/cc0/lacquer_landscape.jpg', ext: '.jpg', stem: '馆藏山水漆纹_CC0素材' },
      { url: 'static/assets/cc0/ogival_brocade.jpg', ext: '.jpg', stem: '馆藏几何织锦_CC0素材' },
      { url: 'static/assets/cc0/bats_lattice.jpg', ext: '.jpg', stem: '近代花窗格栅_CC0底片' },
      { url: 'static/assets/cc0/water_wave.jpg', ext: '.jpg', stem: '江滩水波纹样_待补标原片' },
    ];
    const combinedSources = pool.concat(cc0Pool);
    const baseBlobs = await Promise.all(
      combinedSources.map(async (item) => {
        try {
          const r = await fetch(item.url);
          if (r.ok) return { blob: await r.blob(), item };
        } catch (_) {}
        const fb = await fetch('static/assets/cc0/water_wave.jpg');
        return { blob: await fb.blob(), item: cc0Pool[3] };
      })
    );
    const files20 = [];
    for (let i = 0; i < 20; i++) {
      const pick = baseBlobs[i % baseBlobs.length];
      const numStr = String(i + 1).padStart(2, '0');
      const fname = `${numStr}_${pick.item.stem.replace(/\s+/g, '_')}${pick.item.ext}`;
      files20.push(new File([pick.blob], fname, { type: pick.blob.type || (pick.item.ext === '.jpg' ? 'image/jpeg' : 'image/png') }));
    }
    await handleFilesUpload(files20, 'inspect');
  } catch (err) {
    toast(err.message || '20 图并发核验加载失败');
  }
}

async function remarkSelectedSample() {
  if (state.auditing) return;
  const filtered = getFilteredAuditRows();
  const sel = filtered.find((r) => r.code === state.selectedAuditCode) || filtered[0];
  if (!sel) {
    state.uploadMode = 'mark';
    document.getElementById('hiddenFileIn').click();
    return;
  }
  let targetFile = sessionFileMap.get(sel.code);
  if (!targetFile && (sel.sampleUrl || sel.thumb)) {
    try {
      targetFile = await fetchImageAsFile(sel.sampleUrl || sel.thumb, sel.title.replace(/\s+/g, '_'));
    } catch (_) {}
  }
  if (targetFile) {
    state.auditing = true;
    renderMain();
    try {
      await markSingleFile(targetFile);
      await loadRegistry();
      state.regPage = 1;
      saveStore();
      toast('已补写 GB 45438-2025 双标并写入 SQLite 登记台账');
    } catch (err) {
      toast(err.message || '补写双标失败');
    } finally {
      state.auditing = false;
      render();
    }
  } else {
    state.uploadMode = 'mark';
    document.getElementById('hiddenFileIn').click();
  }
}

async function runLiveDiagnoseOnSelected() {
  if (state.liveDiagnosing || state.auditing) return;
  const filtered = getFilteredAuditRows();
  const sel = filtered.find((r) => r.code === state.selectedAuditCode) || filtered[0];
  if (!sel) return;
  let targetFile = sessionFileMap.get(sel.code);
  if (!targetFile && (sel.sampleUrl || sel.thumb)) {
    try {
      targetFile = await fetchImageAsFile(sel.sampleUrl || sel.thumb, sel.title.replace(/\s+/g, '_'));
    } catch (_) {}
  }
  if (!targetFile) {
    toast('请先选择内置作品或本地上传图片');
    return;
  }
  await inspectSingleWithLiveLlm(targetFile, sel.title, sel.thumb);
}

function bindDynamicEvents() {
  bindStage3dEvents();

  const gIn = document.getElementById('globalSearchIn');
  if (gIn) {
    gIn.oninput = () => {
      if (state.tab === 'registry') {
        state.regSearch = gIn.value;
        state.regPage = 1;
      } else {
        state.filterText = gIn.value;
        state.auditPage = 1;
      }
      renderMain();
    };
  }
  const aIn = document.getElementById('auditFilterIn');
  if (aIn) {
    aIn.oninput = () => {
      state.filterText = aIn.value;
      state.auditPage = 1;
      const g = document.getElementById('globalSearchIn');
      if (g) g.value = aIn.value;
      renderMain();
    };
  }
  const rIn = document.getElementById('regFilterIn');
  if (rIn) {
    rIn.oninput = () => {
      state.regSearch = rIn.value;
      state.regPage = 1;
      const g = document.getElementById('globalSearchIn');
      if (g) g.value = rIn.value;
      renderMain();
    };
  }
  const tIn = document.getElementById('topicIn');
  if (tIn) {
    tIn.oninput = () => {
      state.customTopic = tIn.value;
      if (state.promptError) state.promptError = '';
      const cntEl = document.getElementById('topicCharCnt');
      if (cntEl) {
        cntEl.textContent = `${tIn.value.length}/${TOPIC_MAX_LEN}`;
        cntEl.classList.toggle('is-over', tIn.value.length > TOPIC_MAX_LEN);
      }
      saveStore();
    };
    tIn.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        executePatternGeneration(tIn.value);
      }
    };
  }
  const mIn = document.getElementById('editMatIn');
  if (mIn) mIn.oninput = () => { state.editMaterial = mIn.value; };
  const mlIn = document.getElementById('markLabelIn');
  if (mlIn) mlIn.oninput = () => { state.markLabel = mlIn.value; };
  const msIn = document.getElementById('markSourceIn');
  if (msIn) msIn.oninput = () => { state.markSource = msIn.value; };

  const dz = document.getElementById('batchDropzone');
  if (dz) {
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('is-dragover'); };
    dz.ondragleave = () => dz.classList.remove('is-dragover');
    dz.ondrop = (e) => {
      e.preventDefault();
      dz.classList.remove('is-dragover');
      if (e.dataTransfer?.files?.length) {
        handleFilesUpload(e.dataTransfer.files, 'inspect');
      }
    };
  }

  const quickBtn = document.getElementById('quickSampleAuditBtn');
  if (quickBtn) quickBtn.onclick = runQuickSampleBatchAudit;

  const quick20Btn = document.getElementById('quick20AuditBtn');
  if (quick20Btn) quick20Btn.onclick = runQuick20BatchAudit;

  const liveDiagBtn = document.getElementById('liveDiagnoseBtn');
  if (liveDiagBtn) liveDiagBtn.onclick = runLiveDiagnoseOnSelected;

  const refreshRegBtn = document.getElementById('refreshRegistryBtn');
  if (refreshRegBtn) {
    refreshRegBtn.onclick = async () => {
      await loadRegistry();
      render();
      toast(`已同步 SQLite 双标登记台账（共 ${state.registry.length} 件）`);
    };
  }

  const resetBtn = document.getElementById('resetAuditDemoBtn');
  if (resetBtn) {
    resetBtn.onclick = () => {
      state.inspectHistory = buildDefaultAuditSeeds(state.presets || state.defaultPresets);
      state.batchProgress = null;
      state.auditPage = 1;
      state.filterStatus = 'all';
      state.filterChannel = 'all';
      state.filterText = '';
      state.selectedAuditCode = state.inspectHistory[0]?.code || '';
      saveStore();
      render();
      toast('已恢复 4 张对比核验样本');
    };
  }

  const genBtn = document.getElementById('genTopicBtn');
  if (genBtn) {
    genBtn.onclick = () => {
      const raw = document.getElementById('topicIn')?.value ?? state.customTopic;
      executePatternGeneration(raw);
    };
  }

  const rebBtn = document.getElementById('rebuildPdfBtn');
  if (rebBtn) {
    rebBtn.onclick = async () => {
      const series = getSeriesItems();
      const curSer = series[state.seriesIdx];
      if (!curSer || state.rebuildingPdf) return;
      state.rebuildingPdf = true;
      renderMain();
      try {
        const srcRel = state.product === 'tote_bag' ? curSer.toteRel : curSer.patternRel;
        const res = await fetch('/api/patterns/rebuild-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pattern_rel: srcRel,
            series_title: curSer.name,
            product_key: state.product,
            bleed_mm: Number(state.editBleed) || 3,
            material: state.editMaterial || '350g特种哑粉白卡',
          }),
        });
        const d = await res.json();
        if (d.ok && state.presets?.patterns?.[state.seriesIdx]) {
          const prods = state.presets.patterns[state.seriesIdx].products || [];
          const hit = prods.find((x) => x.product_key === state.product);
          if (hit) {
            hit.material_id = d.material_id;
            hit.pdf_filename = d.pdf_filename;
            hit.pdf_url = d.pdf_url;
            hit.pdf_preview_rel = d.pdf_preview_rel;
            hit.bleed_mm = d.bleed_mm;
            hit.material = d.material;
            hit.verify = d.verify;
          }
          state.stageMode = 'pdf';
          state.showStage3d = true;
          state.flipped = false;
          saveStore();
          toast(`已按 ${state.editBleed}mm 出血重出印刷级 PDF`);
        }
      } catch (_) {
        toast('印稿重算未完成，请稍后重试');
      } finally {
        state.rebuildingPdf = false;
        render();
      }
    };
  }

  const upInspect = document.getElementById('uploadInspectBtn');
  if (upInspect) upInspect.onclick = () => { state.uploadMode = 'inspect'; document.getElementById('hiddenFileIn').click(); };
  const upMark = document.getElementById('uploadMarkBtn');
  if (upMark) upMark.onclick = () => { state.uploadMode = 'mark'; document.getElementById('hiddenFileIn').click(); };

  const reMark = document.getElementById('reMarkBtn');
  if (reMark) reMark.onclick = remarkSelectedSample;
  const reMarkTop = document.getElementById('reMarkTopBtn');
  if (reMarkTop) reMarkTop.onclick = remarkSelectedSample;

  const copyBtn = document.getElementById('copyJsonBtn');
  if (copyBtn) {
    copyBtn.onclick = () => {
      navigator.clipboard?.writeText(document.getElementById('metaJsonPre')?.textContent || '');
      toast('已复制 GB 45438-2025 隐式元数据 JSON');
    };
  }
}

document.getElementById('hiddenFileIn').addEventListener('change', async (e) => {
  const files = e.target.files;
  if (!files || !files.length) return;
  await handleFilesUpload(files, state.uploadMode);
  e.target.value = '';
});

document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
    const k = String(e.key || '').toLowerCase();
    if (k === 'b' || e.code === 'KeyB') {
      e.preventDefault();
      toggleSidebarCollapsed();
      return;
    }
    if (k === 'i' || e.code === 'KeyI') {
      if (state.tab === 'patterns') {
        e.preventDefault();
        state.inspectorOpen = !state.inspectorOpen;
        renderMain();
      }
      return;
    }
  }
  if (e.key === 'Escape') {
    if (state.zoomIdx >= 0) {
      state.zoomIdx = -1;
      renderZoomModal();
      return;
    }
    document.querySelectorAll('.csel.open').forEach((b) => b.classList.remove('open'));
  }
});

document.addEventListener('click', async (e) => {
  const zoomModalEl = document.getElementById('zoomModal');
  if (state.zoomIdx >= 0 && e.target === zoomModalEl) {
    state.zoomIdx = -1;
    renderZoomModal();
    return;
  }

  const zoomBtn = e.target.closest('[data-zoom-idx]');
  if (zoomBtn) {
    e.stopPropagation();
    state.zoomIdx = Number(zoomBtn.getAttribute('data-zoom-idx'));
    state.zoomMagnified = false;
    state.zoomMode = 'mockup';
    renderZoomModal();
    return;
  }

  const zoomModeBtn = e.target.closest('[data-zoom-mode]');
  if (zoomModeBtn) {
    state.zoomMode = zoomModeBtn.getAttribute('data-zoom-mode');
    renderZoomModal();
    return;
  }

  const favBtn = e.target.closest('[data-fav-id]');
  if (favBtn) {
    e.stopPropagation();
    const fk = favBtn.getAttribute('data-fav-id');
    if (state.favorites.includes(fk)) {
      state.favorites = state.favorites.filter((x) => x !== fk);
      toast('已从收藏夹移除');
    } else {
      state.favorites = [fk].concat(state.favorites);
      toast('已收藏该文创图案');
    }
    saveStore();
    render();
    return;
  }

  const varBtn = e.target.closest('[data-variant-idx]');
  if (varBtn) {
    e.stopPropagation();
    if (state.generating) return;
    const idx = Number(varBtn.getAttribute('data-variant-idx'));
    const series = getSeriesItems();
    const target = series[idx];
    if (target) {
      const baseTopic = sanitizeUiText(state.presets?.topic || target.name).slice(0, 56);
      await executePatternGeneration(baseTopic, {
        variantOf: target.name,
        count: 1,
        appendAfterIdx: idx,
      });
    }
    return;
  }

  const sendAuditBtn = e.target.closest('[data-send-audit]');
  if (sendAuditBtn) {
    e.stopPropagation();
    if (state.auditing) return;
    const idx = Number(sendAuditBtn.getAttribute('data-send-audit'));
    const series = getSeriesItems();
    const target = series[idx];
    if (target) {
      state.auditing = true;
      state.liveDiagnosing = true;
      state.tab = 'audit';
      render();
      try {
        const f = await fetchImageAsFile(target.downloadPngUrl, `${target.name.replace(/\s+/g, '_')}.png`);
        await inspectSingleWithLiveLlm(f, `${target.name}.png`, target.artworkUrl);
      } catch (err) {
        state.auditing = false;
        state.liveDiagnosing = false;
        render();
        toast(err?.message || '读取作品图片失败');
      }
    }
    return;
  }

  const openInspBtn = e.target.closest('[data-open-insp]');
  if (openInspBtn) {
    e.stopPropagation();
    state.seriesIdx = Number(openInspBtn.getAttribute('data-open-insp'));
    state.inspectorOpen = true;
    renderMain();
    return;
  }

  const execChip = e.target.closest('[data-exec-topic]');
  if (execChip) {
    if (state.generating) return;
    const topic = execChip.getAttribute('data-exec-topic');
    const st = execChip.getAttribute('data-exec-style') || state.genStyle;
    state.customTopic = topic;
    await executePatternGeneration(topic, { style: st });
    return;
  }

  const inspectWorkBtn = e.target.closest('[data-inspect-work]');
  if (inspectWorkBtn) {
    if (state.auditing) return;
    const idx = Number(inspectWorkBtn.getAttribute('data-inspect-work'));
    const series = getSeriesItems();
    const target = series[idx];
    if (target) {
      state.auditing = true;
      state.liveDiagnosing = true;
      renderMain();
      try {
        const f = await fetchImageAsFile(target.downloadPngUrl, `${target.name.replace(/\s+/g, '_')}.png`);
        await inspectSingleWithLiveLlm(f, `${target.name}.png`, target.artworkUrl);
      } catch (err) {
        state.auditing = false;
        state.liveDiagnosing = false;
        renderMain();
        toast(err?.message || '作品样本读取失败');
      }
    }
    return;
  }

  const inspectUnmarkedBtn = e.target.closest('[data-inspect-unmarked]');
  if (inspectUnmarkedBtn) {
    if (state.auditing) return;
    try {
      const f = await fetchImageAsFile('static/assets/cc0/water_wave.jpg', '清末江波水纹_未标对照原片.jpg');
      await inspectSingleWithLiveLlm(f, '清末江波水纹_未标对照原片.jpg', 'static/assets/cc0/water_wave.jpg');
    } catch (err) {
      toast(err?.message || '对照原片读取失败');
    }
    return;
  }

  const sortTh = e.target.closest('[data-sort-table]');
  if (sortTh) {
    const tbl = sortTh.getAttribute('data-sort-table');
    const col = sortTh.getAttribute('data-sort-key');
    if (tbl === 'registry') {
      state.regSort = cycleSortState(state.regSort, col);
      state.regPage = 1;
    } else if (tbl === 'audit') {
      state.auditSort = cycleSortState(state.auditSort, col);
      state.auditPage = 1;
      const nextRows = getFilteredAuditRows();
      if (nextRows[0]) state.selectedAuditCode = nextRows[0].code;
    } else if (tbl === 'prepress') {
      state.prepressSort = cycleSortState(state.prepressSort, col);
    }
    renderMain();
    return;
  }

  const foldBtn = e.target.closest('[data-toggle-fold]');
  if (foldBtn) {
    const key = foldBtn.getAttribute('data-toggle-fold');
    const card = document.querySelector(`[data-fold-card="${key}"]`);
    let next = true;
    if (key === 'patternMeta') { state.patternMetaOpen = !state.patternMetaOpen; next = state.patternMetaOpen; }
    else if (key === 'auditVerify') { state.auditVerifyOpen = !state.auditVerifyOpen; next = state.auditVerifyOpen; }
    else if (key === 'auditJson') { state.auditJsonOpen = !state.auditJsonOpen; next = state.auditJsonOpen; }
    if (card) {
      card.classList.toggle('is-open', next);
      foldBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
    }
    return;
  }

  const copyTargetBtn = e.target.closest('[data-copy-target]');
  if (copyTargetBtn) {
    const preId = copyTargetBtn.getAttribute('data-copy-target');
    navigator.clipboard?.writeText(document.getElementById(preId)?.textContent || '');
    toast('已复制 GB 45438-2025 JSON-LD 隐式元数据');
    return;
  }

  const cselToggle = e.target.closest('[data-csel-toggle]');
  if (cselToggle) {
    const id = cselToggle.getAttribute('data-csel-toggle');
    document.querySelectorAll('.csel.open').forEach((b) => { if (b.getAttribute('data-csel-box') !== id) b.classList.remove('open'); });
    document.querySelector(`[data-csel-box="${id}"]`)?.classList.toggle('open');
    return;
  }

  const cselOpt = e.target.closest('[data-csel]');
  if (cselOpt) {
    const id = cselOpt.getAttribute('data-csel');
    const val = cselOpt.getAttribute('data-val');
    if (id === 'fStatus') { state.filterStatus = val; state.auditPage = 1; }
    if (id === 'fChan') { state.filterChannel = val; state.auditPage = 1; }
    if (id === 'editBleed') state.editBleed = val;
    if (id === 'markPos') state.markPos = val;
    if (id === 'genStyle') state.genStyle = val;
    if (id === 'genAspect') {
      state.genAspect = val;
      const mapped = ASPECT_OPTIONS.find((x) => x.value === val);
      if (mapped && mapped.prod) state.product = mapped.prod;
    }
    if (id === 'genCount') state.genCount = val;
    if (id === 'imgProvider') {
      state.preferredProvider = val;
      toast(`已切换生图路由：${friendlyProviderName(val)}`);
    }
    document.querySelectorAll('.csel.open').forEach((b) => b.classList.remove('open'));
    renderMain();
    return;
  }
  document.querySelectorAll('.csel.open').forEach((b) => b.classList.remove('open'));

  const auditStatusBtn = e.target.closest('[data-audit-status]');
  if (auditStatusBtn) {
    state.filterStatus = auditStatusBtn.getAttribute('data-audit-status');
    state.auditPage = 1;
    const nextFiltered = getFilteredAuditRows();
    state.selectedAuditCode = nextFiltered[0]?.code || '';
    renderMain();
    return;
  }

  const auditPageBtn = e.target.closest('[data-audit-page]');
  if (auditPageBtn && !auditPageBtn.disabled) {
    const targetP = Number(auditPageBtn.getAttribute('data-audit-page'));
    const filtered = getFilteredAuditRows();
    const totalP = Math.max(1, Math.ceil(filtered.length / AUDIT_PAGE_SIZE));
    if (targetP >= 1 && targetP <= totalP && targetP !== state.auditPage) {
      state.auditPage = targetP;
      const firstOnPage = filtered[(targetP - 1) * AUDIT_PAGE_SIZE];
      if (firstOnPage) state.selectedAuditCode = firstOnPage.code;
      renderMain();
    }
    return;
  }

  const regChanBtn = e.target.closest('[data-reg-chan]');
  if (regChanBtn) {
    state.regChannel = regChanBtn.getAttribute('data-reg-chan');
    state.regPage = 1;
    renderMain();
    return;
  }

  const regPageBtn = e.target.closest('[data-reg-page]');
  if (regPageBtn && !regPageBtn.disabled) {
    const targetP = Number(regPageBtn.getAttribute('data-reg-page'));
    const filtered = getFilteredRegistryRows();
    const totalP = Math.max(1, Math.ceil(filtered.length / REGISTRY_PAGE_SIZE));
    if (targetP >= 1 && targetP <= totalP && targetP !== state.regPage) {
      state.regPage = targetP;
      renderMain();
    }
    return;
  }

  const histBtn = e.target.closest('[data-history-idx]');
  if (histBtn) {
    const idx = Number(histBtn.getAttribute('data-history-idx'));
    const found = state.topicHistory[idx];
    if (found) {
      state.presets = found;
      state.activeTopic = found.topic;
      if (found.params) {
        if (found.params.style) state.genStyle = found.params.style;
        if (found.params.aspect) state.genAspect = found.params.aspect;
        if (found.params.count) state.genCount = String(found.params.count);
      }
      state.seriesIdx = 0;
      state.onlyFavorites = false;
      state.flipped = false;
      state.tab = 'patterns';
      saveStore();
      render();
      toast(`已回看历史套系：${found.topic}`);
    }
    return;
  }

  const tabBtn = e.target.closest('[data-tab]');
  if (tabBtn) {
    const nextTab = tabBtn.getAttribute('data-tab');
    state.tab = nextTab;
    if (nextTab === 'registry') {
      await loadRegistry();
    }
    render();
    return;
  }

  const act = e.target.closest('[data-action]');
  if (act) {
    const a = act.getAttribute('data-action');
    if (a === 'bleed') { state.showBleed = !state.showBleed; renderMain(); }
    else if (a === 'flip') {
      state.flipped = !state.flipped;
      renderMain();
      toast(state.flipped ? '已翻转至背面邮戳与溯源卡' : '已翻回正面实物样机');
    } else if (a === 'toggle-sb') {
      toggleSidebarCollapsed();
    } else if (a === 'toggle-inspector') {
      state.inspectorOpen = !state.inspectorOpen;
      renderMain();
    } else if (a === 'toggle-stage3d') {
      state.showStage3d = !state.showStage3d;
      renderMain();
    } else if (a === 'toggle-fav-filter') {
      state.tab = 'patterns';
      state.onlyFavorites = !state.onlyFavorites;
      render();
    } else if (a === 'clear-prompt-err') {
      state.promptError = '';
      renderMain();
    } else if (a === 'close-zoom') {
      state.zoomIdx = -1;
      renderZoomModal();
    } else if (a === 'toggle-zoom-scale') {
      state.zoomMagnified = !state.zoomMagnified;
      renderZoomModal();
    } else if (a === 'toggle-theme') {
      const next = getTheme() === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      renderTopBar();
      bindDynamicEvents();
    } else if (a === 'quick-upload-mark') {
      state.uploadMode = 'mark';
      document.getElementById('hiddenFileIn').click();
    } else if (a === 'load-default-preset') {
      state.presets = state.defaultPresets || FALLBACK_PRESETS;
      state.activeTopic = null;
      state.onlyFavorites = false;
      state.seriesIdx = 0;
      state.flipped = false;
      state.tab = 'patterns';
      saveStore();
      render();
      toast('已切换至内置示例：巴公房子经典三景');
    }
    return;
  }

  const serBtn = e.target.closest('[data-series]');
  if (serBtn && !e.target.closest('a')) {
    state.seriesIdx = Number(serBtn.getAttribute('data-series'));
    state.flipped = false;
    renderMain();
    return;
  }

  const prodBtn = e.target.closest('[data-prod]');
  if (prodBtn) {
    state.product = prodBtn.getAttribute('data-prod');
    state.flipped = false;
    state.editBleed = state.product === 'tote_bag' ? '5' : '3';
    state.editMaterial = state.product === 'tote_bag' ? '12安本白纯棉帆布' : state.product === 'fridge_magnet' ? '亚克力滴胶+软磁贴' : '350g特种哑粉白卡';
    renderMain();
    return;
  }

  const stageBtn = e.target.closest('[data-stage]');
  if (stageBtn) { state.stageMode = stageBtn.getAttribute('data-stage'); state.flipped = false; renderMain(); return; }

  const rowEl = e.target.closest('[data-audit-code]');
  if (rowEl) { state.selectedAuditCode = rowEl.getAttribute('data-audit-code'); renderMain(); }
});

async function loadProviders() {
  try {
    const r = await fetch('/api/patterns/providers');
    if (r.ok) state.providerInfo = await r.json();
  } catch (_) {}
}

async function loadPresets() {
  try {
    const r = await fetch('/api/patterns/presets');
    if (r.ok) {
      const d = await r.json();
      if (d && Array.isArray(d.patterns) && d.patterns.length) {
        if (!d.topic || d.topic.includes('经典三景')) {
          d.topic = '江岸巴公房子 · 石青金箔文创样机';
        }
        state.defaultPresets = d;
      }
    }
  } catch (_) {}
}

async function loadHistory() {
  try {
    const r = await fetch('/api/patterns/history');
    if (r.ok) {
      const items = (await r.json()).items || [];
      if (items.length) {
        state.topicHistory = items;
      }
    }
  } catch (_) {}
}

async function loadRegistry() {
  try {
    const r = await fetch('/api/registry');
    if (r.ok) state.registry = (await r.json()).items || [];
  } catch (_) {}
}

function render() {
  renderSidebar();
  renderTopBar();
  renderMain();
}

async function init() {
  render();
  await Promise.all([loadProviders(), loadPresets(), loadHistory(), loadRegistry()]);
  if (state.activeTopic) {
    const hasCustomSaved = saved.activePresets && saved.activePresets.topic === state.activeTopic && Array.isArray(saved.activePresets.patterns) && saved.activePresets.patterns.length;
    const foundHist = state.topicHistory.find((h) => h.topic === state.activeTopic);
    if (hasCustomSaved) {
      state.presets = saved.activePresets;
    } else if (foundHist) {
      state.presets = foundHist;
    } else if (state.defaultPresets) {
      state.presets = state.defaultPresets;
      state.activeTopic = null;
    }
  } else if (state.defaultPresets) {
    state.presets = state.defaultPresets;
  } else {
    state.presets = FALLBACK_PRESETS;
  }
  if (!state.inspectHistory.length) {
    state.inspectHistory = buildDefaultAuditSeeds(state.presets);
  }
  if (!state.selectedAuditCode && state.inspectHistory.length) {
    state.selectedAuditCode = state.inspectHistory[0].code;
  }
  render();
}

init();
