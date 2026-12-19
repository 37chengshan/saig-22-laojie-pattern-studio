/* 墨以文创 · 江岸老街图案创作台与 AI 内容标识自查 */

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
  auto: '智能选择（预置高清优先）',
  gflow: '云端出图',
  image_api_base: '云端出图',
  custom_img_endpoint: '自定义出图',
  cc0_archival: '预置高清素材',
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
    reason: '请尊重 AI 生成内容标识规定，不要去除或篡改标识',
  },
  {
    words: ['迪士尼', '米老鼠', '玲娜贝儿', '皮卡丘', '任天堂', '漫威', '奥特曼', '哆啦a梦', 'hellokitty'],
    reason: '请使用原创或已授权素材，围绕江岸历史建筑与公有领域元素创作',
  },
  {
    words: ['人脸识别', '查身份证', '色情', '赌博', '暴力', '炸毁', '恶搞低俗', '<script', 'javascript:'],
    reason: '内容不符合要求，请规范描述老街文创设计主题',
  },
];

function validatePromptInput(raw) {
  const topic = String(raw || '').trim();
  if (!topic) {
    return { ok: false, msg: '请写下想画的内容或修改要求' };
  }
  if (topic.length > TOPIC_MAX_LEN) {
    return { ok: false, msg: `提示词超长（当前 ${topic.length} 字，上限 ${TOPIC_MAX_LEN} 字），请精简核心意象后再生成` };
  }
  const low = topic.toLowerCase();
  for (const rule of PROHIBITED_CLIENT_RULES) {
    for (const w of rule.words) {
      if (low.includes(w)) {
        return { ok: false, msg: `内容不符合要求：${rule.reason}` };
      }
    }
  }
  return { ok: true, topic };
}

function sanitizeUiText(raw) {
  if (raw == null) return '';
  let s = String(raw);
  s = s.replace(/\/Users\/[^\s"'<>]+/g, '安全归档库');
  s = s.replace(/IMAGE_API_BASE\s*\([^)]*\)/gi, '云端出图');
  s = s.replace(/gflow\s*\([^)]*\)/gi, '云端出图');
  s = s.replace(/CUSTOM_IMG_ENDPOINT\s*\([^)]*\)/gi, '自定义出图');
  s = s.replace(/SAIG-AIGC-Pipeline|SAIG-AIGC-Tool/gi, '墨以标识写入器');
  s = s.replace(/，{2,}/g, '，');
  s = s.replace(/#\d{2}\b/g, '');
  return s.trim();
}

function friendlyProviderName(idOrLabel) {
  const k = String(idOrLabel || '').trim();
  if (PROVIDER_FRIENDLY_MAP[k]) return PROVIDER_FRIENDLY_MAP[k];
  if (/cc0|离线|版画/i.test(k)) return '预置高清素材';
  if (/gflow|imagen/i.test(k)) return '云端出图';
  if (/image_api|gemini/i.test(k)) return '云端出图';
  if (/custom/i.test(k)) return '自定义出图';
  return sanitizeUiText(k) || '预置高清素材';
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
        { product_key: 'postcard', product_name: '明信片', material_id: 'WC01-PC', bleed_mm: 3, material: '350g特种哑粉白卡', mockup_rel: 'mockups/WC01-PC_postcard_mockup.png', pdf_preview_rel: 'pdf_previews/WC01-PC_preview.png', verify: {} },
        { product_key: 'tote_bag', product_name: '帆布袋', material_id: 'WC01-TB', bleed_mm: 5, material: '12安本白纯棉帆布', mockup_rel: 'mockups/WC01-TB_tote_bag_mockup.png', pdf_preview_rel: 'pdf_previews/WC01-TB_preview.png', verify: {} },
        { product_key: 'fridge_magnet', product_name: '冰箱贴', material_id: 'WC01-FM', bleed_mm: 3, material: '亚克力滴胶+软磁贴', mockup_rel: 'mockups/WC01-FM_fridge_magnet_mockup.png', pdf_preview_rel: 'pdf_previews/WC01-FM_preview.png', verify: {} },
      ],
    },
    {
      index: 2,
      id: 'lihuangpi_museum',
      title_zh: '黎黄陂路 · 街头博物馆窗影',
      subtitle_en: 'LIHUANGPI ROAD · STREET MUSEUM',
      style_tag: '石青丝网印',
      heritage_note: '考据黎黄陂路沿线近代砖木拱窗与法桐街巷尺度',
      source_materials: '公有领域馆藏纹样 + 原创矢量套色（AI 标识登记）',
      license_name: 'CC0 / 自有原创',
      pattern_rel: 'patterns/P02_lihuangpi_museum.png',
      fallback_img: 'static/assets/cc0/ogival_brocade.jpg',
      registry_work_id: 'WC-P02-LIHUANGPI',
      products: [
        { product_key: 'postcard', product_name: '明信片', material_id: 'WC02-PC', bleed_mm: 3, material: '350g特种哑粉白卡', mockup_rel: 'mockups/WC02-PC_postcard_mockup.png', pdf_preview_rel: 'pdf_previews/WC02-PC_preview.png', verify: {} },
        { product_key: 'tote_bag', product_name: '帆布袋', material_id: 'WC02-TB', bleed_mm: 5, material: '12安本白纯棉帆布', mockup_rel: 'mockups/WC02-TB_tote_bag_mockup.png', pdf_preview_rel: 'pdf_previews/WC02-TB_preview.png', verify: {} },
        { product_key: 'fridge_magnet', product_name: '冰箱贴', material_id: 'WC02-FM', bleed_mm: 3, material: '亚克力滴胶+软磁贴', mockup_rel: 'mockups/WC02-FM_fridge_magnet_mockup.png', pdf_preview_rel: 'pdf_previews/WC02-FM_preview.png', verify: {} },
      ],
    },
    {
      index: 3,
      id: 'pinghe_1905',
      title_zh: '平和打包厂 · 1905 工业茶韵',
      subtitle_en: 'PINGHE PACKING PLANT · 1905',
      style_tag: '朱砂金箔印',
      heritage_note: '保留1905年汉口早期钢混工业桁架与红砖立面机理',
      source_materials: '公有领域历史档案 + 原创版画设色（AI 标识登记）',
      license_name: 'CC0 / 自有原创',
      pattern_rel: 'patterns/P03_pinghe_1905.png',
      fallback_img: 'static/assets/cc0/bats_lattice.jpg',
      registry_work_id: 'WC-P03-PINGHE',
      products: [
        { product_key: 'postcard', product_name: '明信片', material_id: 'WC03-PC', bleed_mm: 3, material: '350g特种哑粉白卡', mockup_rel: 'mockups/WC03-PC_postcard_mockup.png', pdf_preview_rel: 'pdf_previews/WC03-PC_preview.png', verify: {} },
        { product_key: 'tote_bag', product_name: '帆布袋', material_id: 'WC03-TB', bleed_mm: 5, material: '12安本白纯棉帆布', mockup_rel: 'mockups/WC03-TB_tote_bag_mockup.png', pdf_preview_rel: 'pdf_previews/WC03-TB_preview.png', verify: {} },
        { product_key: 'fridge_magnet', product_name: '冰箱贴', material_id: 'WC03-FM', bleed_mm: 3, material: '亚克力滴胶+软磁贴', mockup_rel: 'mockups/WC03-FM_fridge_magnet_mockup.png', pdf_preview_rel: 'pdf_previews/WC03-FM_preview.png', verify: {} },
      ],
    },
  ],
};

function buildDefaultAuditSeeds(presets){
  const list=(presets?.patterns||[]).slice(0,3).filter(p=>p.pattern_rel).map(p=>({sampleUrl:'/outputs/'+p.pattern_rel,title:p.title_zh+'.png'}));
  list.push({sampleUrl:'static/assets/cc0/water_wave.jpg',title:'水波纹.jpg'});return list;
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
  inspectHistory: Array.isArray(saved.inspectHistory) ? saved.inspectHistory.filter(r=>r.sampleUrl?.startsWith('/outputs/') || r.downloadUrl?.startsWith('/outputs/')) : [],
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
  markSource: '',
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
        thumb: r.thumb && r.thumb.startsWith('blob:') ? (r.sampleUrl || '') : r.thumb,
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
    if(currentArt && state.activeTopic) u.searchParams.set('work','current'); else u.searchParams.delete('work');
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
  const impName = '文件内嵌信息';
  if (exp && imp) return { key: isXmp ? 'xmp' : 'itxt', isDual: true, label: `画面角标 + ${impName}` };
  if (exp) return { key: 'pending', isDual: false, label: '仅画面角标（待补内嵌信息）' };
  if (imp) return { key: isXmp ? 'xmp' : 'itxt', isDual: false, label: `仅 ${impName}（待补画面角标）` };
  return { key: 'pending', isDual: false, label: '待补充 AI 标识' };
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

function getSeriesItems() {
  const bundle = state.presets || state.defaultPresets || FALLBACK_PRESETS;
  const pats = bundle.patterns || [];
  const bundleAspect = bundle.params?.aspect || state.genAspect || '3:2';
  return pats.map((p, i) => {
    const byKey = {};
    (p.products || []).forEach((pr) => { byKey[pr.product_key] = pr; });
    const rawId = String(p.registry_work_id || p.id || `WC0${i + 1}`);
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
      heritageNote: sanitizeUiText(p.heritage_note || '请对照建筑原貌核实'),
      sourceMaterials: sanitizeUiText(p.source_materials || ''),
      licenseName: sanitizeUiText(p.license_name || ''),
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

const productTypes=[['postcard','明信片','148 × 100'],['tote_bag','帆布袋','240 × 280'],['fridge_magnet','冰箱贴','70 × 50']];
const pageNames={patterns:'图案创作',audit:'标识自查',prepress:'印刷文件',registry:'素材来源'};
const proofUrl=(spec)=>spec?.pdf_filename?'/outputs/print_pdfs/'+encodeURIComponent(spec.pdf_filename):'';
const proofKey=(spec)=>spec?.pdf_filename || '';
const fileChecks=new Map();
function checkFile(path){
  if(!fileChecks.has(path))fileChecks.set(path,fetch(path,{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()}).catch(()=>({error:'暂时无法检测'})));
  return fileChecks.get(path);
}
function checkPdf(spec){
  if(!proofKey(spec))return Promise.resolve({error:'缺少印稿'});
  const q=new URLSearchParams({name:spec.pdf_filename,product:spec.product_key});
  if(spec.bleed_mm)q.set('bleed',spec.bleed_mm);
  return checkFile('/api/proof/pdf?'+q);
}
function signal(ok,label){return '<span class="result-flag '+(ok===true?'good':ok===false?'bad':'')+'">'+(ok===true?'✓ ':ok===false?'! ':'')+esc(label)+'</span>'}
function measureLine(m){
  if(m.error)return signal(null,m.error);
  const equal=m.sides.every(x=>x===m.sides[0]);
  return signal(m.trim_ok,m.trim.join('×')+' mm')+signal(m.bleed_ok,(equal?'出血 '+m.sides[0]:'四边 '+m.sides.join('/'))+' mm')+signal(m.dpi_ok,m.dpi+' DPI');
}
function sourceInfo(item){
  const entry=state.registry.find(x=>x.work_id===item.id);
  return {source:item.sourceMaterials||entry?.source_materials||'',license:item.licenseName||entry?.license||'',id:item.id,hash:item.sha256||entry?.sha256||''};
}
function sourceExport(items){
  const rows=[['作品','登记编号','素材来源','授权','原图','印刷产品','净尺寸 mm','四边出血 mm','有效 DPI','印刷文件','画面角标','内嵌标识','原图 SHA256','建筑原貌对照']];
  const word=v=>v==null?'待核验':v?'检出':'未检出';
  return Promise.all(items.map(async it=>{
    const info=sourceInfo(it), a=await checkArt(it);
    for(const [key,name] of productTypes){const s=it.products[key];const p=await checkPdf(s);
      rows.push([it.name,info.id,info.source||'待补充',info.license||'待核实',it.patternRel,name,p.trim?.join('×')||'未核验',p.sides?.join('/')||'未核验',p.dpi??'未核验',s?.pdf_filename||'缺文件',word(a.explicit),word(a.implicit),a.sha256||info.hash,it.heritageNote]);}
  })).then(()=>{
    const csv=rows.map(row=>row.map(v=>'"'+String(v??'').replace(/^[=+@-]/,m=>"'"+m).replaceAll('"','""')+'"').join(',')).join('\r\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));a.download='文创素材来源表.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  });
}
function checkArt(it){return it?.patternRel?checkFile('/api/proof/art?name='+encodeURIComponent(it.patternRel.split('/').pop())):Promise.resolve({error:'缺少原图'})}
function proofCards(series){
 return '<section class="proof-list"><header><strong>'+esc(state.activeTopic||'老街三景')+'</strong><span id="proofSummary" role="status">正在读稿…</span><button data-recheck>重新检测</button></header>'+productTypes.map(([key,name,mm])=>'<div class="size-heading"><strong>'+name+'</strong><span>'+mm+' mm</span></div><div class="proof-grid">'+series.map(it=>{
  const s=it.products[key];if(!s)return '<div>'+signal(null,'缺少印稿')+'</div>';
  return '<article><button class="proof-image" data-print-product="'+key+'" data-idx="'+it.idx+'" aria-label="预览'+esc(it.name+name)+'"><img alt="'+esc(name)+'" src="/api/thumb?p='+encodeURIComponent(s.pdf_preview_rel||s.mockup_rel)+'&w=600"><span class="paper-badge" data-pdf-badge>检测中</span></button><div class="proof-line"><b>'+esc(it.name)+'</b>'+(proofUrl(s)?'<a href="'+esc(proofUrl(s))+'" download title="下载印稿 PDF">'+window.kicon('download:line',15)+' PDF</a>':'')+'</div><div class="proof-metrics" data-proof="'+it.idx+'" data-product="'+key+'"></div></article>';
 }).join('')+'</div>').join('')+printOptions(series,productTypes)+'</section>';
}
function materialCards(series){return '<div class="material-grid">'+series.map(it=>{
  const info=sourceInfo(it);
  return '<article><button class="art-photo" data-zoom-idx="'+it.idx+'"><img alt="'+esc(it.name)+'" src="'+esc(it.artworkUrl)+'"></button><div class="proof-line"><b>'+esc(it.name)+'</b><a href="'+esc(it.downloadPngUrl)+'" download aria-label="下载原图">'+window.kicon('download:line',16)+'</a></div><div data-art="'+it.idx+'" class="proof-metrics">正在核验原图…</div><p>'+esc(info.source||'未登记来源')+'</p><small>'+esc(info.license||'授权待核实')+'</small><details><summary>建筑原貌对照</summary><p>'+esc(it.heritageNote)+'</p></details></article>';
 }).join('')+'</div>'}
function bindProofs(){
 const series=getSeriesItems();let passed=0,done=0;
 const cards=[...document.querySelectorAll('[data-proof]')],summary=document.getElementById('proofSummary');
 cards.forEach(async el=>{
   const s=series[Number(el.dataset.proof)]?.products[el.dataset.product],m=await checkPdf(s);if(!el.isConnected)return;
   const badge=el.closest('article,figure')?.querySelector('[data-pdf-badge]');if(badge){badge.textContent=m.error?'待核验':m.passed?'规格通过':'待调整';badge.dataset.good=String(!!m.passed)}
   if(el.closest('.sketch-results')&&m.passed){
     el.innerHTML='<span class="proof-dot" aria-hidden="true"></span><span>出血 '+m.bleed+' mm</span><meter min="0" max="600" low="300" high="300" optimum="600" value="'+Math.min(600,m.dpi)+'" aria-label="分辨率"></meter><span>'+Math.floor(m.dpi)+' DPI</span>';
     el.title='尺寸 '+m.trim.join('×')+' mm · 四边出血 '+m.sides.join('/')+' mm';
   }else el.innerHTML=measureLine(m);done++;if(m.passed)passed++;
   if(summary)summary.textContent=done<cards.length?'已检 '+done+'/'+cards.length:passed+' / '+(series.length*3)+' 份规格通过';
 });
 document.querySelectorAll('[data-art]').forEach(async el=>{const it=series[Number(el.dataset.art)],m=await checkArt(it);if(!el.isConnected)return;
  const info=sourceInfo(it);el.innerHTML=m.error?signal(null,m.error):signal(m.explicit,m.explicit?'画面角标':'缺角标')+signal(m.implicit,m.implicit?'文件标识':'缺内嵌标识')+(info.hash&&m.sha256&&m.sha256!==info.hash?signal(false,'原图已变化'):'');
 });
 const exportBtn=document.querySelector('[data-sources]');if(exportBtn)exportBtn.onclick=async()=>{const next=startTask('核对原图','导出来源表');exportBtn.disabled=true;try{await Promise.all(series.map(checkArt));next();await sourceExport(series);next();toast('已导出当前作品的素材来源表')}catch{next(true)}finally{exportBtn.disabled=false}};
 const recheck=document.querySelector('[data-recheck]');if(recheck)recheck.onclick=()=>{fileChecks.clear();renderMain()};
}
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
    { id: 'gflow', configured: false, key_placeholder: '暂未开通' },
    { id: 'image_api_base', configured: false, key_placeholder: '暂未开通' },
    { id: 'custom_img_endpoint', configured: false, key_placeholder: '暂未开通' },
    { id: 'cc0_archival', configured: true, key_placeholder: '' },
  ];
  const opts = [{ value: 'auto', label: '智能选择（预置高清优先）' }];
  chain.forEach((p) => {
    opts.push({
      value: p.id,
      label: `${friendlyProviderName(p.id)} · ${p.configured ? '已就绪' : '暂未开通（自动切换）'}`,
    });
  });
  const curLbl = state.preferredProvider === 'auto'
    ? '智能选择（预置高清优先）'
    : friendlyProviderName(state.preferredProvider);
  return cselHtml('imgProvider', curLbl, opts, state.preferredProvider, 'up right', 'sparkles:duotone');
}

function renderBackFaceHtml(curSer, prodKey, prodSpec) {
  const shaShort = curSer.sha256 ? curSer.sha256.slice(0, 16) + '…' : 'MOYI-1910-2026';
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
            <span class="sa-pill ok">AI 内容标识</span>
            <span class="sa-pill gold">${esc(curSer.styleTag)}</span>
          </div>
        </div>
        <div class="postcard-divider"></div>
        <div class="postcard-lines">
          <div class="postcard-line">TO · 收件人：________________</div>
          <div class="postcard-line">武汉市江岸区黎黄陂路街头博物馆</div>
          <div class="postcard-line">纸张：${esc(prodSpec.material)}</div>
          <div class="postcard-line num" style="font-size:11px">校验码: ${esc(shaShort)}</div>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--muted)">
        <span>江岸区墨以文化 · 原创设计印制</span>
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
      <div class="postmark-ring"><span>印前质检</span><span>≥300 DPI</span><span>合格</span></div>
    </div>
    <div style="display:grid;gap:5px;font-size:11.5px;color:var(--text);background:var(--card);border:1px solid var(--border);border-radius:8px;padding:9px">
      <div><strong>作品登记号：</strong><span class="num">${esc(curSer.id)}</span>（${esc(curSer.licenseName)}）</div>
      <div><strong>建筑考据：</strong>${esc(curSer.heritageNote)}</div>
      <div><strong>版权溯源：</strong>${esc(curSer.sourceMaterials)}</div>
      <div><strong>校验码摘要：</strong><span class="num">${esc(shaShort)}</span></div>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--muted)">
      <span>江岸区墨以文化 · 原创设计印制</span>
      <span class="sa-pill ok">画面角标 + 文件内嵌信息</span>
    </div>
  `;
}

function toggleSidebarCollapsed() {
  state.sbCollapsed = !state.sbCollapsed;
  try { localStorage.setItem(SB_KEY, state.sbCollapsed ? '1' : '0'); } catch (_) {}
  renderSidebar();
}

function renderSidebar(){
  const sb=document.getElementById('sidebar');sb.dataset.collapsed=String(state.sbCollapsed);sketchSidebar(sb);
}
function renderTopBar(){
  document.body.classList.add('paper-mode');document.body.dataset.view=state.tab;
  renderSketchBar(document.getElementById('topBar'));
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
          <span class="sa-pill ok">AI 内容标识</span>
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

state.inspectorOpen=false;
let printSelection = -1;
function printOptions(items, types){
  return '<dialog id="printOptions" aria-labelledby="printName"><header><strong id="printName">印刷预览</strong><button id="printClose" aria-label="关闭预览">'+window.kicon('x:line',18)+'</button></header><div class="print-layout"><div class="print-preview"><img id="printImage" alt="印刷效果预览"></div><div class="print-fields"><b id="printArtwork"></b><label>产品尺寸<select id="printType">'+types.map(([key,title,mm])=>'<option value="'+key+'">'+title+' · '+mm+' mm</option>').join('')+'</select></label><label>出血<select id="printBleed">'+[3,4,5].map(mm=>'<option value="'+mm+'">'+mm+' mm</option>').join('')+'</select></label><label>材质<input id="printMaterial" maxlength="48" /></label><div class="proof-metrics" id="pressMetrics"></div><button id="printMake">'+window.kicon('printer:duotone',16)+' 制作印稿</button></div></div><footer><progress id="printProgress" max="1" value="0" aria-label="印稿制作进度"></progress><div><span id="printStatus" role="status">预览</span><a id="printGet" download hidden>下载 PDF ↓</a></div></footer></dialog>';
}
function bindPrint(){
  const dialog=document.getElementById('printOptions');if(!dialog)return;
  const byId=id=>document.getElementById(id);
  const open=byId('printToggle'),kind=byId('printType'),bleed=byId('printBleed'),mat=byId('printMaterial');
  const image=byId('printImage'),status=byId('printStatus'),make=byId('printMake'),get=byId('printGet'),meter=byId('printProgress');
  const options=[...document.querySelectorAll('[data-print-select]')];
  const select=idx=>{
    printSelection=idx;
    options.forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.printSelect)===idx)));
    if(!open)return;
    open.disabled=idx<0||state.generating||state.rebuildingPdf;
    open.title=idx<0?'先选择一套设计':'印刷设置';
  };
  select(printSelection);
  options.forEach(button=>button.onclick=()=>select(Number(button.dataset.printSelect)));
  let item;
  const reset=()=>{
    get.hidden=true;get.removeAttribute('href');meter.value=0;status.textContent='实物预览';
    const spec=item.products[kind.value];
    const metrics =byId('pressMetrics');
    metrics.innerHTML='';
    if(spec?.pdf_filename && Number(bleed.value)===Number(spec.bleed_mm??(kind.value==='tote_bag'?5:3))){
      const product=kind.value,target=item,chosenBleed=bleed.value;
      checkPdf(spec).then(m=>{if(item===target&&kind.value===product&&bleed.value===chosenBleed)metrics.innerHTML=measureLine(m)});
    }
    image.src=spec?.mockup_rel?'/api/thumb?p='+encodeURIComponent(spec.mockup_rel)+'&w=960':item.artworkUrl;
    if(spec?.ok && spec.pdf_url && spec.pdf_preview_rel){
      const target=item,key=kind.value;
      checkPdf(spec).then(m=>{
        if(!m.passed||item!==target||key!==kind.value||spec.material!==mat.value.trim()||Number(spec.bleed_mm)!==Number(bleed.value))return;
        meter.value=1;status.textContent='印稿已完成';get.href=spec.pdf_url;get.download=spec.pdf_filename;get.hidden=false;
        image.src='/api/thumb?p='+encodeURIComponent(spec.pdf_preview_rel)+'&w=960';
      });
    }
    make.disabled=false;
  };
  kind.onchange=()=>{
    const spec=item.products[kind.value];
    bleed.value=String(spec?.bleed_mm||(kind.value==='tote_bag'?5:3));
    mat.value=spec?.material||({postcard:'350g 白卡纸',tote_bag:'12 安本白帆布',fridge_magnet:'亚克力软磁贴'})[kind.value];reset();
  };
  mat.oninput=bleed.onchange=reset;
  const preview=key=>{
    if(state.rebuildingPdf)return;
    item=getSeriesItems()[printSelection];if(!item || state.generating)return;
    byId('printArtwork').textContent=item.name;
    kind.value=key||state.product||'postcard';kind.onchange();dialog.showModal();
  };
  if(open)open.onclick=()=>preview();
  document.querySelectorAll('[data-print-product]').forEach(b=>b.onclick=()=>{select(Number(b.dataset.idx));preview(b.dataset.printProduct)});
  byId('printClose').onclick=()=>dialog.close();
  dialog.onclick=e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close()}};
  make.onclick=async()=>{
    if(state.rebuildingPdf)return;
    if(!mat.value.trim()){status.textContent='请填写材质';mat.focus();return;}
    const product=kind.value, target=item, spec=target.products[product];
    const progress=window.startTask('制作印稿','载入预览','核验出血');state.rebuildingPdf=true;if(open)open.disabled=true;
    for(const el of [make,kind,bleed,mat])el.disabled=true;
    get.hidden=true;meter.removeAttribute('value');status.textContent='正在制作印稿…';
    try{
      const res=await fetch('/api/patterns/rebuild-pdf',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pattern_rel:product==='tote_bag'?target.toteRel:target.patternRel,series_title:target.name,product_key:product,bleed_mm:Number(bleed.value),material:mat.value.trim()})});
      const d=await res.json();if(!res.ok||!d.ok||!d.pdf_url)throw Error();
      progress();Object.assign(spec,d);state.product=product;
      const card=document.querySelector('.proof-image[data-idx="'+target.idx+'"][data-print-product="'+product+'"]');
      if(card){card.querySelector('img').src='/api/thumb?p='+encodeURIComponent(spec.pdf_preview_rel)+'&w=600';card.closest('article').querySelector('a').href=proofUrl(spec);}
      saveStore();
      status.textContent='正在加载印刷预览…';image.src='/api/thumb?p='+encodeURIComponent(d.pdf_preview_rel)+'&w=960';
      const rendered=await image.decode().then(()=>true,()=>false);
      progress();const measured=await checkPdf(spec);progress(!measured.passed);byId('pressMetrics').innerHTML=measureLine(measured);bindProofs();
      if(!measured.passed) {meter.value=1;status.textContent='印稿待核验，请检查尺寸或出血';return;}
      meter.value=1;status.textContent=rendered?'印稿已完成':'印稿已完成，预览暂不可用';get.href=d.pdf_url;get.download=d.pdf_filename;get.hidden=false;
      if(!dialog.open)toast('印稿已完成，可在印刷文件中查看');
    }catch{progress(true);meter.value=0;status.textContent='制作失败，请重试';}
    finally{state.rebuildingPdf=false;if(open)open.disabled=false;for(const el of [make,kind,bleed,mat])el.disabled=false;}
  };
}
let showArchive = false;
let currentArt = qs.get('work') === 'current';
let reference = -1;
let recentTurns=[];
function simpleStudio(pane, series) {
  const busy = state.generating;
  const started = currentArt || busy;
  const refTiles = series.slice(0,3).map((it,i)=>'<button type="button" data-reference="'+i+'" aria-pressed="'+(i===reference)+'" aria-label="参考'+esc(it.name)+'"><img src="'+esc(it.artworkUrl)+'" alt="'+esc(it.name)+'"></button>').join('');
  const entry = '<div class="paper-prompt"><textarea id="topicIn" rows="2" maxlength="80" '+(busy?'disabled':'')+' aria-label="'+(currentArt?'修改作品':'创作描述')+'" placeholder="'+(currentArt?'想怎么改？':'想画什么？试试秋日的黎黄陂路')+'">'+esc(state.customTopic)+'</textarea><button id="genTopicBtn" '+(busy?'disabled':'')+' aria-label="'+(currentArt?'修改作品':'生成作品')+'"><svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V4m-7 7 7-7 7 7"/></svg></button></div>'+(state.promptError?'<div role="alert" class="paper-error">'+esc(state.promptError)+'</div>':'');
  if(!started){
    pane.innerHTML='<section class="paper-studio"><div class="paper-body"><div class="paper-refs">'+refTiles+'</div>'+entry+'</div></section>';return;
  }
  const choices = currentArt ? series.slice(0,3) : [];
  const types=[['postcard','明信片','148 × 100'],['tote_bag','帆布袋','240 × 280'],['fridge_magnet','冰箱贴','70 × 50']];
  const originals = choices.map(it=>'<figure><button class="original-image" data-print-select="'+it.idx+'"><img src="'+esc(it.artworkUrl)+'" alt="'+esc(it.name)+'"></button><figcaption><b>'+esc(it.name.split('·').at(-1))+'</b><a title="下载原图" aria-label="下载原图" download href="'+esc(it.downloadPngUrl)+'">'+window.kicon('download:line',16)+'</a></figcaption></figure>').join('');
  const outputs=types.map(([key,title,mm])=>'<div class="size-heading"><strong>'+title+'</strong><span>'+mm+' mm</span></div><div class="series-grid">'+choices.map(it=>{
    const spec=it.products[key];if(!spec?.mockup_rel)return '<span>暂无样机</span>';
    return '<figure><button class="mock-image" data-print-product="'+key+'" data-idx="'+it.idx+'" title="预览'+title+'"><img alt="'+esc(it.name+title)+'" src="/api/thumb?p='+encodeURIComponent(spec.mockup_rel)+'&w=480"></button><div class="proof-metrics" data-proof="'+it.idx+'" data-product="'+key+'"></div></figure>';
  }).join('')+'</div>').join('');
  const turns=recentTurns.length?recentTurns:(state.activeTopic?[state.activeTopic]:[]);
  const log=turns.map((t,i)=>'<p class="paper-mine">'+esc(t)+'</p><div class="paper-note">'+window.kicon('layers:duotone',16)+(i===turns.length-1?'已完成 '+choices.length+' 套设计':'已保存上一版')+'</div>').join('');
  pane.innerHTML='<section class="sketch-dialog"><div class="sketch-log">'+log+(busy?'<p class="paper-mine">'+esc(state.customTopic)+'</p><div role="status" class="paper-running"><i></i>正在制作三套图案和印稿</div>':'')+'</div>'+entry+'</section><section class="sketch-results" aria-busy="'+busy+'">'+(choices.length?'<header><strong>设计方案</strong><button id="printToggle" aria-haspopup="dialog" aria-controls="printOptions" title="先选择一套设计">'+window.kicon('sliders:line',15)+' 印刷设置</button></header>'+printOptions(choices,types)+'<div class="series-grid originals">'+originals+'</div>'+outputs:'<div class="sketch-loading"><progress></progress></div>')+'</section>';
  const logBox=pane.querySelector('.sketch-log');logBox.scrollTop=logBox.scrollHeight;
}
function renderSketchBar(bar) {
  const list=state.topicHistory.slice(0,12);
  bar.innerHTML='<button data-sketch="drawer" aria-label="切换导航">'+window.kicon('panel-left:line',18)+'</button><strong>'+(state.tab==='patterns'?(currentArt?'我的作品 · 本地打样':'图案创作 · 本地示例'):pageNames[state.tab])+'</strong><div class="paper-links">'+
    (state.tab==='registry'||state.tab==='prepress'||(currentArt&&state.tab==='patterns')?'<button data-sources>来源表 ↓</button>':'')+
    '<button data-sketch="history" aria-expanded="'+showArchive+'">历史</button><button data-action="toggle-theme" title="切换主题" aria-label="切换主题">'+window.kicon(getTheme()==='dark'?'sun:line':'moon:line',16)+'</button></div>'+
    (showArchive?'<div class="paper-history">'+(list.length?list.map((it,i)=>'<button data-history-idx="'+i+'">'+(it.patterns?.[0]?.pattern_rel?'<img alt="" src="/api/thumb?p='+encodeURIComponent(it.patterns[0].pattern_rel)+'&w=160">':'')+'<span>'+esc(it.topic)+'</span></button>').join(''):'暂无作品')+'</div>':'');
}
function sketchSidebar(sb) {
  const nav = (title,icon,attrs,active=false)=>'<button type="button" class="sa-nav '+(active?'on':'')+'" title="'+title+'" aria-label="'+title+'" '+attrs+'><span class="sb-ic">'+window.kicon(icon,17)+'</span><span class="sa-nav-lbl">'+title+'</span></button>';
  sb.innerHTML='<div class="sa-sb-head"><div class="sa-brand"><span class="sb-ic">'+window.kicon('landmark:duotone',18)+'</span><strong class="sa-brand-txt">墨以文创</strong></div></div>'+
    nav('新建作品','plus:line','data-sketch="new"')+nav('图案创作','grid:duotone','data-tab="patterns"',state.tab==='patterns')+nav('标识自查','shield:duotone','data-tab="audit"',state.tab==='audit')+nav('印刷文件','printer:duotone','data-tab="prepress"',state.tab==='prepress')+nav('素材来源','book-open:duotone','data-tab="registry"',state.tab==='registry')+
    '<div class="sa-grp">最近作品</div>'+state.topicHistory.slice(0,8).map((it,i)=>'<button class="sa-nav paper-recent" data-history-idx="'+i+'" title="'+esc(it.topic)+'"><span class="sb-ic">'+(it.patterns?.[0]?.pattern_rel?'<img alt="" src="/api/thumb?p='+encodeURIComponent(it.patterns[0].pattern_rel)+'&w=160">':window.kicon('history:duotone',16))+'</span><span class="sa-nav-lbl">'+esc(it.topic)+'</span></button>').join('')+
    '<div class="sa-sb-bottom">'+nav(state.sbCollapsed?'展开侧栏':'收起侧栏','panel-left:line','data-action="toggle-sb"')+'</div>';
}
function sketchAction(action) {
  if(state.rebuildingPdf)return;
  if(action==='drawer'){document.body.classList.toggle('sketch-drawer');return;}

  if(state.generating) return;
  if(action==='history'){showArchive=!showArchive;renderTopBar();return;}
  showArchive=false;

  if(action==='new') {
    state.tab='patterns';printSelection=-1;recentTurns=[];currentArt=false;reference=-1;state.activeTopic=null;state.seriesIdx=0;
    state.presets=state.defaultPresets||FALLBACK_PRESETS; state.promptError='';state.customTopic='';state.genStyle='auto';
  }
  state.inspectorOpen=false;state.onlyFavorites=false;
  render();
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


  pane.classList.toggle('is-flow-mode', state.tab === 'patterns');

  if (state.tab === 'patterns') {
    simpleStudio(pane,series,curSer);
  } else if (state.tab === 'prepress') {
    pane.innerHTML=proofCards(series);
  } else if (state.tab === 'audit') {
    const allRows = state.inspectHistory;
    const passAllCnt = allRows.filter((x) => x.status === 'pass').length;
    const pendAllCnt = allRows.length - passAllCnt;
    const passPct = allRows.length ? Math.round((passAllCnt / allRows.length) * 100) : 0;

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

    const locked=state.auditing?'disabled':'';
    const act=(id,icon,label)=>'<button id="'+id+'" '+locked+'>'+window.kicon(icon,15)+label+'</button>';
    const flags=r=>signal(r.explicit,r.explicit?'有角标':'未见角标')+signal(r.implicit,r.implicit?'有内嵌':'未见内嵌');
    pane.innerHTML='<section class="checks"><header class="proof-line"><strong>当前素材</strong><div>'+act('quickSampleAuditBtn','layers:line','查 4 张')+act('quick20AuditBtn','grid:duotone','查 20 张')+act('uploadInspectBtn','upload:line','上传检查')+'</div></header>'+
      '<div class="material-grid" id="batchDropzone">'+series.map(it=>'<article><button class="art-photo" data-inspect-work="'+it.idx+'" '+locked+'><img alt="'+esc(it.name)+'" src="'+esc(it.artworkUrl)+'"></button><div class="proof-line"><b>'+esc(it.name)+'</b><button data-inspect-work="'+it.idx+'" '+locked+'>详查 ↗</button></div><div class="proof-metrics" data-art="'+it.idx+'">正在核验原图…</div></article>').join('')+'</div>'+
      '<div class="audit-line"><input id="auditFilterIn" type="search" placeholder="搜索图片" aria-label="搜索图片" value="'+esc(state.filterText)+'">'+[['all','全部',allRows.length],['pass','标识齐全',passAllCnt],['pending','待核对',pendAllCnt]].map(([key,label,n])=>'<button data-audit-status="'+key+'" aria-pressed="'+(state.filterStatus===key)+'">'+label+' '+n+'</button>').join('')+'<span role="status">'+(bp?'已检查 '+doneCnt+'/'+totalCnt:state.auditing?'检查中…':'')+'</span></div>'+
      (bp?'<progress class="batch-meter" max="'+totalCnt+'" value="'+doneCnt+'"></progress>':'')+
      '<div class="audit-body"><div><div class="audit-gallery">'+pageItems.map(r=>'<button data-audit-code="'+esc(r.code)+'" aria-pressed="'+(sel===r)+'">'+(r.thumb?'<img src="'+esc(r.thumb)+'" alt="">':'<span>请重新上传原图</span>')+'<b title="'+esc(r.title)+'">'+esc(r.title)+'</b><span class="proof-metrics">'+flags(r)+'</span></button>').join('')+'</div>'+(pageItems.length?renderPagerHtml(state.auditPage,totalPages,filtered.length,'张','data-audit-page'):'<p class="muted">'+(allRows.length?'没有匹配的图片':'点击上方作品，或拖入图片检查')+'</p>')+'</div>'+
      '<aside class="mark-tools">'+(sel?'<b>'+esc(sel.title)+'</b><div class="proof-metrics">'+flags(sel)+'</div><p>'+esc(sel.diagnosis)+'</p><details><summary>文件标识</summary><pre id="metaJsonPre">'+esc(JSON.stringify(sel.rawAigc,null,2))+'</pre>'+act('copyJsonBtn','copy:line','复制')+'</details>'+act('liveDiagnoseBtn','refresh:line','复查当前图片')+''+(sel.downloadUrl?'<a download href="'+esc(sel.downloadUrl)+'">下载已标识图片 ↓</a>':''):'')+
      '<input id="markSourceIn" placeholder="填写素材出处" aria-label="素材出处" value="'+esc(state.markSource)+'"><input id="markLabelIn" aria-label="角标文字" value="'+esc(state.markLabel)+'"><select id="markCorner" aria-label="角标位置">'+['br','bl','tr','tl'].map((k,i)=>'<option value="'+k+'" '+(state.markPos===k?'selected':'')+'>'+['右下角','左下角','右上角','左上角'][i]+'</option>').join('')+'</select><div>'+(sel?act('reMarkBtn','shield:line','补充标识'):'')+act('uploadMarkBtn','upload:line','上传写标')+'</div></aside></div></section>';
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
    const pageRegRows=filteredReg.slice(regStart,regStart+REGISTRY_PAGE_SIZE);
    pane.innerHTML = `
      ${materialCards(series)}
      <div class="proof-line"><strong>全部登记 · ${allReg.length}</strong><div><button id="refreshRegistryBtn">刷新</button><a href="/api/registry/export?format=md" download>MD ↓</a>　<a href="/api/registry/export?format=json" download>JSON ↓</a>　<a id="exportRegistryCsvBtn" href="/api/registry/export?format=csv" download>全部 CSV ↓</a></div></div>
      <div class="sa-toolbar">
        <input id="regFilterIn" class="sa-filter-in" style="width:236px" value="${esc(state.regSearch)}" placeholder="检索作品编号、标题、来源或校验码…" aria-label="检索 AI 标识登记表" />
        <div class="sa-seg-group" role="group" aria-label="标识类型筛选">
          <button type="button" class="sa-seg-pill ${state.regChannel === 'all' ? 'on' : ''}" data-reg-chan="all"><span>全部通道</span><span class="sa-seg-cnt">${allReg.length}</span></button>
          <button type="button" class="sa-seg-pill ${state.regChannel === 'dual' ? 'on' : ''}" data-reg-chan="dual"><span>标识齐全</span><span class="sa-seg-cnt">${dualCnt}</span></button>
          <button type="button" class="sa-seg-pill ${state.regChannel === 'itxt' ? 'on' : ''}" data-reg-chan="itxt"><span>PNG 内嵌信息</span><span class="sa-seg-cnt">${itxtCnt}</span></button>
          <button type="button" class="sa-seg-pill ${state.regChannel === 'xmp' ? 'on' : ''}" data-reg-chan="xmp"><span>JPEG / WebP 内嵌</span><span class="sa-seg-cnt">${xmpCnt}</span></button>
          ${pendRegCnt > 0 ? `<button type="button" class="sa-seg-pill ${state.regChannel === 'pending' ? 'on' : ''}" data-reg-chan="pending"><span>待补充标识</span><span class="sa-seg-cnt">${pendRegCnt}</span></button>` : ''}
        </div>
        <button type="button" class="outline-btn sm" style="margin-left:auto" data-action="quick-upload-mark">${window.kicon('upload:line', 12)}<span>上传新图补充标识</span></button>
      </div>

      <div class="sa-table-wrap">
        <table>
          <thead>
            <tr>
              ${renderSortTh('registry', 'work_id', '作品登记编号', state.regSort)}
              ${renderSortTh('registry', 'title', '作品标题', state.regSort)}
              ${renderSortTh('registry', 'channel', 'AI 标识类型', state.regSort)}
              ${renderSortTh('registry', 'source', '素材来源与授权', state.regSort)}
              ${renderSortTh('registry', 'created_at', '登记入库时间', state.regSort)}
              ${renderSortTh('registry', 'status', '校验状态', state.regSort)}
            </tr>
          </thead>
          <tbody>
            ${pageRegRows.length ? pageRegRows.map((r, i) => {
              const ch = deriveRegistryChannelInfo(r);
              const pass = ch.isDual && !!r.source_materials && !!(r.license||r.license_name);
              const workId = r._workId || sanitizeUiText(r.work_id || ('REG-' + String(r.id || (regStart + i + 1)).padStart(3, '0')));
              const fileHref = r.file_path && String(r.file_path).startsWith('outputs/') ? ('/' + String(r.file_path).replace(/^\/+/, '')) : '';
              return `
                <tr>
                  <td class="num" style="font-weight:600">
                    ${fileHref ? `<a href="${esc(fileHref)}" target="_blank" rel="noopener" style="color:var(--brand-ink);text-decoration:underline;text-underline-offset:2px">${esc(workId)}</a>` : esc(workId)}
                  </td>
                  <td style="font-weight:600">${esc(sanitizeUiText(r.title || '未命名作品'))}</td>
                  <td><span class="sa-pill ${ch.isDual ? 'ok' : 'warn'}">${esc(ch.label)}</span></td>
                  <td class="muted">${esc(sanitizeUiText(r.source_materials || '待补充来源'))} · ${esc(sanitizeUiText(r.license_name || r.license || '待核实'))}</td>
                  <td class="num muted">${esc(formatRegTime(r.created_at))}</td>
                  <td><span class="sa-pill ${pass ? 'ok' : 'warn'}">${pass ? 'AI 标识已合规' : '待补充标识'}</span></td>
                </tr>
              `;
            }).join('') : '<tr><td colspan="6" class="muted" style="text-align:center;padding:20px">当前筛选条件下暂无登记记录</td></tr>'}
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
    toast(state.flipped ? '已翻转至背面邮戳与标识溯源版' : '已翻回正面实物样机');
  };
}

async function fetchImageAsFile(url, filename) {
  const r = await fetch(url,{cache:'no-store'});
  if (!r.ok) throw new Error('图片读取失败');
  const blob = await r.blob();
  return new File([blob], filename, { type: blob.type || 'image/png' });
}

async function executePatternGeneration(rawTopic, opts = {}) {
  if (state.generating || state.rebuildingPdf) return;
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
  const advance=window.startTask('本地排版','核对印稿','保存作品');
  state.generating = true;
  state.variantLoadingIdx = appendAfterIdx;
  if (opts.style) state.genStyle = opts.style;
  renderMain();

  try {
    const simple = state.tab==='patterns';
    const previous = simple && currentArt ? state.activeTopic : '';
    const refName='';
    const base = previous || refName || '';
    const cleanBase =  /石青|金箔|水彩|织锦|木刻/.test(topic) ? base.replace(/石青金箔|石青|金箔|水彩|织锦|木刻/g,'') : base;
    const request = cleanBase && topic.length<76 ? cleanBase.replace(/[，,、 ]+$/,'').slice(0,79-topic.length)+'，'+topic : topic;
    const bodyPayload = {
      topic: request,
      style: simple ? (/水彩/.test(topic)?'watercolor':/织锦/.test(topic)?'brocade':/石青|金箔/.test(topic)?'cyan_gold':/木刻/.test(topic)?'woodcut':'auto') : useStyle,
      aspect: simple ? '3:2' : useAspect,
      count: simple ? 3 : useCount,
    };
    if (variantOf || base) bodyPayload.variant_of = (variantOf || base).slice(0,80);
    if (simple) bodyPayload.preferred_provider = 'cc0_archival';
    else if (state.preferredProvider && state.preferredProvider !== 'auto') {
      bodyPayload.preferred_provider = state.preferredProvider;
    }

    const res = await fetch('/api/patterns/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
    });

    if (!res.ok) {
      let errMsg = '生成未完成，请检查描述后重试';
      try {
        const errJson = await res.json();
        if (errJson && errJson.detail) errMsg = String(errJson.detail);
      } catch (_) {}
      advance(true);state.promptError = errMsg;
      toast(errMsg);
      return;
    }

    const bundle = await res.json();advance();
    const files=(bundle.patterns||[]).flatMap(p=>p.products||[]);
    const checks=await Promise.all(files.map(checkPdf));
    if(checks.length!==bodyPayload.count*3||checks.some(v=>!v.passed))throw Error('印稿未通过检查，请打开印刷文件核对');
    advance();
    if (!bundle.patterns?.[0]?.pattern_rel) throw Error('暂时没有生成图片，请重试');
    if(simple){
      state.inspectorOpen=false;
      if(currentArt && !recentTurns.length && state.activeTopic) recentTurns.push(state.activeTopic);
      recentTurns=[...recentTurns,topic].slice(-8);
    }
    printSelection=-1;currentArt = true; reference = -1;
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
      if (!simple) toast(`已生成 ${bundle.patterns?.length || useCount} 套文创方案与出血印稿 PDF`);
    }

    state.flipped = false;
    await Promise.all([loadHistory(), loadRegistry(), loadProviders()]);
    saveStore();advance();
  } catch (err) {
    advance(true);state.promptError = err?.message || '网络或 AI 服务异常，请重试';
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
    if (!res.ok) throw new Error('图片检查未完成，请重试');
    const d = await res.json();
    const hasExp = !!d.has_explicit_mark;
    const hasImp = !!d.has_implicit_mark;
    const kw = (d.explicit?.matched_keywords || []).slice(0, 2).join('/');
    const rawConf = Number(d.explicit?.confidence ?? d.explicit?.hits?.[0]?.confidence ?? 0);
    const conf = Math.round(rawConf <= 1 ? rawConf * 100 : rawConf);
    const code = 'INS-' + String(Date.now()).slice(-4);
    sessionFileMap.set(code, file);
    const rec = {
      code,
      tag: '单图检查',
      title: sanitizeUiText(displayTitle || d.filename || file.name),
      thumb: thumbHint || URL.createObjectURL(file),
      sampleUrl: thumbHint.startsWith('/outputs/')?thumbHint:'',
      explicit: hasExp,
      implicit: hasImp,
      confidence: conf,
      ocr: hasExp ? (kw || 'AI生成·墨以') : '未检出',
      channel: (d.implicit?.channels || []).join(' + ') || '未检出',
      status: d.dual_mark_pass ? 'pass' : 'pending',
      rawAigc: d.implicit?.aigc || { Label: '0', Status: 'missing_gb45438_metadata', SHA256: d.implicit?.sha256 || '' },
      diagnosis: sanitizeUiText(d.llm_diagnosis?.diagnosis || ''),
      diagModel: 'AI 标识检查',
    };
    state.batchProgress=null;state.filterText='';
    state.inspectHistory = [rec].concat(state.inspectHistory.filter((x) => x.title !== rec.title)).slice(0, 60);
    state.selectedAuditCode = code;
    state.auditPage = 1;
    state.filterStatus = 'all';
    saveStore();
    toast(`已完成《${rec.title}》AI 标识检查`);
  } catch (err) {
    toast(err?.message || '自查请求异常');
  } finally {
    state.auditing = false;
    state.liveDiagnosing = false;
    render();
  }
}

async function markSingleFile(file,previous=null) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('label', state.markLabel || 'AI生成 · 墨以文化');
  fd.append('position', state.markPos || 'br');
  if(!state.markSource.trim()) throw Error('请先填写素材出处');
  fd.append('source_materials', state.markSource.trim());
  fd.append('license_name','上传者声明，授权待核实');
  const res = await fetch('/api/aigc/mark', { method: 'POST', body: fd });
  if (!res.ok) throw new Error('标识保存暂忙，请重试');
  const d = await res.json();
  if(!d.download_url) throw Error('补标文件未生成');
  const markedFile=await fetchImageAsFile(d.download_url,file.name);
  const code = previous?.code || 'MRK-' + crypto.randomUUID().slice(0,10);
  const rec = {
    code,
    tag: '已写标识', verifiedHash:d.registry?.sha256||'',
    title: sanitizeUiText(file.name),
    thumb: d.download_url || URL.createObjectURL(file),
    sampleUrl: d.download_url || '',
    downloadUrl: d.download_url || '',
    explicit: !!d.explicit_readback?.has_explicit_mark,
    implicit: !!d.readback_ok,
    ocr: (state.markLabel || 'AI生成').slice(0, 8),
    channel: (d.channels || ['PNG 内嵌信息']).join(' + '),
    status: d.readback_ok && d.explicit_readback?.has_explicit_mark ? 'pass' : 'pending',
    rawAigc: d.aigc || {},
    diagnosis: sanitizeUiText(d.llm_diagnosis?.diagnosis || '画面角标与文件内嵌信息已写入并核对通过，已同步登记。'),
    diagModel: 'AI 标识检查',
  };
  sessionFileMap.set(code, markedFile);
  state.filterStatus='all';state.filterText='';state.filterChannel='all';state.auditSort={key:'',dir:'none'};
  state.freshStampCode = code;
  state.inspectHistory = [rec].concat(state.inspectHistory.filter((x) => x.code !== code)).slice(0, 60);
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
      toast(`已完成 ${Math.min(files.length, 20)} 张图片的 AI 标识写入，登记表已更新`);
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
      if (!res.ok) throw new Error('批量检查未完成，请重试');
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
          tag: '批量检查',
          title: sanitizeUiText(d.filename || origFile?.name || `sample_${offset + idx + 1}.png`),
          thumb: thumbUrl,
          explicit: hasExp,
          implicit: hasImp,

          ocr: hasExp ? (kw || '画面角标') : '未检出',
          channel: (d.implicit?.channels || []).join(' + ') || '未检出',
          status: d.dual_mark_pass ? 'pass' : 'pending',
          rawAigc: d.implicit?.aigc || { Label: '0', Status: 'missing_gb45438_metadata', SHA256: d.implicit?.sha256 || '' },
          diagnosis: sanitizeUiText(d.llm_diagnosis?.diagnosis || (d.dual_mark_pass ? '画面角标与文件内嵌信息均已检出。' : '检测到标识缺失，可点击一键补充标识。')),
          diagModel: 'AI 标识检查',
        });
      });

      state.inspectHistory = collected.slice(0, 60);
      state.selectedAuditCode = collected[0]?.code || '';
      renderMain();
    }

    saveStore();
    const bp = state.batchProgress;
    toast(`批量检查完成：已查 ${bp.done}/${bp.total} · 画面角标 ${bp.explicitHits} · 内嵌信息 ${bp.implicitHits}`);
  } catch (err) {
    toast(err.message || '图片检查未完成，请重试');
  } finally {
    state.auditing = false;
    render();
  }
}

async function runQuickSampleBatchAudit() {
  if (state.auditing) return;
  toast('正在读取示例图片…');
  try {
    const seeds = buildDefaultAuditSeeds(state.presets || state.defaultPresets);
    const files = await Promise.all(seeds.map((s) => fetchImageAsFile(s.sampleUrl, s.title)));
    await handleFilesUpload(files, 'inspect');
  } catch (err) {
    toast(err.message || '示例图片加载失败');
  }
}

async function runQuick20BatchAudit() {
  if (state.auditing) return;
  toast('正在读取 20 张示例图片进行批量检查…');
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
      { url: 'static/assets/cc0/water_wave.jpg', ext: '.jpg', stem: '江滩水波纹样_待补标识原片' },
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
    toast(err.message || '20 张图片加载失败');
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
  if (!targetFile && (sel.sampleUrl)) {
    try {
      targetFile = await fetchImageAsFile(sel.sampleUrl, sel.title.replace(/\s+/g, '_'));
    } catch (_) {}
  }
  if (targetFile) {
    state.auditing = true;
    renderMain();
    try {
      await markSingleFile(targetFile,sel);
      await loadRegistry();
      state.regPage = 1;
      saveStore();
      toast('已补充 AI 标识并保存到登记表');
    } catch (err) {
      toast(err.message || '补充标识失败');
    } finally {
      state.auditing = false;
      render();
    }
  } else {
    state.uploadMode = 'mark';
    document.getElementById('hiddenFileIn').click();
  }
}

async function runLiveDiagnoseOnSelected(){
  if(state.auditing)return;
  const row=state.inspectHistory.find(x=>x.code===state.selectedAuditCode);
  if(!row)return;
  const verifyStage=window.startTask('读取文件','复查标识');state.auditing=true;renderMain();
  try{
    const file=row.downloadUrl?await fetchImageAsFile(row.downloadUrl,row.title):sessionFileMap.get(row.code)||(row.sampleUrl?await fetchImageAsFile(row.sampleUrl,row.title):null);
    if(!file)throw Error('请重新选择原图');
    verifyStage();const form=new FormData();form.append('file',file);
    const response=await fetch('/api/aigc/inspect?live_diagnosis=false',{method:'POST',body:form});
    if(!response.ok)throw Error('复查暂未完成');
    const d=await response.json();
    if(row.verifiedHash && d.implicit?.sha256!==row.verifiedHash)throw Error('文件与已登记版本不一致');
    row.explicit=!!d.has_explicit_mark;row.implicit=!!d.has_implicit_mark;
    row.status=row.explicit&&row.implicit?'pass':'pending';
    row.rawAigc=d.implicit?.aigc||{};row.channel=(d.implicit?.channels||[]).join(' + ')||'未检出';
    row.ocr=(d.explicit?.matched_keywords||[]).join('、')||'未检出';
    row.diagnosis=row.status==='pass'?'复查完成，画面角标和文件标识均已检出。':'复查完成，标识仍不完整。';
    sessionFileMap.set(row.code,file);saveStore();verifyStage();toast(row.diagnosis);
  }catch(err){verifyStage(true);toast(err.message||'复查失败，请重试')}finally{state.auditing=false;render()}
}

function bindDynamicEvents() {
  bindPrint();bindProofs();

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
      if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) {
        e.preventDefault();
        executePatternGeneration(tIn.value);
      }
    };
  }
  const mIn = document.getElementById('editMatIn');
  if (mIn) mIn.oninput = () => { state.editMaterial = mIn.value; };
  const corner=document.getElementById('markCorner');if(corner)corner.onchange=()=>{state.markPos=corner.value};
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
      toast(`已同步登记表（共 ${state.registry.length} 件）`);
    };
  }

  const genBtn = document.getElementById('genTopicBtn');
  if (genBtn) {
    genBtn.onclick = () => {
      const raw = document.getElementById('topicIn')?.value ?? state.customTopic;
      executePatternGeneration(raw);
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
      toast('已复制标识信息');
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
  if(document.getElementById('printOptions')?.open)return;
  if (e.key === 'Escape') {
    document.body.classList.remove('sketch-drawer');

    if(showArchive){showArchive=false;renderTopBar();return;}
    if (state.zoomIdx >= 0) {
      state.zoomIdx = -1;
      renderZoomModal();
      return;
    }
    document.querySelectorAll('.csel.open').forEach((b) => b.classList.remove('open'));
  }
});

document.addEventListener('click', async (e) => {
  if(!e.target.closest('[data-sketch="drawer"]'))document.body.classList.remove('sketch-drawer');
  if((state.generating||state.rebuildingPdf) && e.target.closest('[data-tab],[data-history-idx],[data-sketch=new],[data-zoom-idx]')) return;
  const pickRef=e.target.closest('[data-reference]');
  if(pickRef && !state.generating){
    const idx=Number(pickRef.dataset.reference); reference=reference===idx?-1:idx;
    const theme=getSeriesItems()[idx].name.split('·')[0].trim();
    if(reference===idx){state.customTopic=theme;await executePatternGeneration(theme);}
    return;
  }
  const control=e.target.closest('[data-sketch]');
  if(control){sketchAction(control.dataset.sketch);return;}
  if(showArchive && !e.target.closest('.paper-history')){showArchive=false;renderTopBar();}
  if(state.generating && e.target.closest('[data-history-idx]'))return;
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
    if(zoomBtn.dataset.kindPreview) state.product=zoomBtn.dataset.kindPreview;
    state.zoomMode = zoomBtn.dataset.kindPreview?'mockup':'artwork';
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
        toast(err?.message || '作品图片读取失败');
      }
    }
    return;
  }

  const inspectUnmarkedBtn = e.target.closest('[data-inspect-unmarked]');
  if (inspectUnmarkedBtn) {
    if (state.auditing) return;
    try {
      const f = await fetchImageAsFile('static/assets/cc0/water_wave.jpg', '清末江波水纹_未标注参考图.jpg');
      await inspectSingleWithLiveLlm(f, '清末江波水纹_未标注参考图.jpg', 'static/assets/cc0/water_wave.jpg');
    } catch (err) {
      toast(err?.message || '参考图片读取失败');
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
    toast('已复制标识信息');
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
      toast(`已切换生成方式：${friendlyProviderName(val)}`);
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
      printSelection=-1;recentTurns=[];currentArt=true;showArchive=false;reference=-1;state.promptError='';state.customTopic='';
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
    showArchive=false;state.tab = nextTab;
    state.inspectorOpen=false;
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
      state.tab='audit';render();document.getElementById('markSourceIn')?.focus();toast('先填写素材出处，再点上传写标');
    } else if (a === 'load-default-preset') {
      state.presets = state.defaultPresets || FALLBACK_PRESETS;
      state.activeTopic = null;
      state.onlyFavorites = false;
      state.seriesIdx = 0;
      state.flipped = false;
      state.tab = 'patterns';
      saveStore();
      render();
      toast('已切换至示例套系：巴公房子经典三景');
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
  if (!currentArt && state.tab!=='patterns') state.activeTopic=null;
  if (state.activeTopic && currentArt) {
    const hasCustomSaved = saved.activePresets && saved.activePresets.topic === state.activeTopic && Array.isArray(saved.activePresets.patterns) && saved.activePresets.patterns.length;
    const foundHist = state.topicHistory.find((h) => h.topic === state.activeTopic);
    if (foundHist) {
      state.presets = foundHist;
      if(hasCustomSaved) for(const pat of foundHist.patterns){
        const prior=saved.activePresets.patterns.find(it=>it.id===pat.id && it.sha256===pat.sha256);
        if(!prior)continue;
        for(const prod of pat.products){const edit=prior.products?.find(x=>x.product_key===prod.product_key&&x.ok&&x.pdf_filename?.startsWith('EDIT-'));if(edit)Object.assign(prod,edit)}
      }
    } else if(hasCustomSaved){state.presets=saved.activePresets;
    } else if (state.defaultPresets) {
      state.presets = state.defaultPresets;
      state.activeTopic = null;
    }
  } else if (state.defaultPresets) {
    state.presets = state.defaultPresets;
    state.activeTopic=null;
  } else {
    state.presets = FALLBACK_PRESETS;
  }
  if (!state.selectedAuditCode && state.inspectHistory.length) {
    state.selectedAuditCode = state.inspectHistory[0].code;
  }
  render();
}

init();
