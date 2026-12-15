/**
 * X・通信社の英語見出しをデスク表示用の日本語にする。
 * 保存データは原文のまま。画面と読み上げだけここを通す。
 */

const ACCOUNT_JA: Record<string, string> = {
  FirstSquawk: 'ファーストスクワーク',
  DeItaone: 'デルタワン',
  LiveSquawk: 'ライブスクワーク',
  FJ: 'フィナンシャルジュース',
  financialjuice: 'フィナンシャルジュース',
  FXStreet: 'FXストリート',
  InvestingLive: 'インベスティングライブ',
  Timiraos: 'ティミラオス',
  KathyLien: 'キャシー・リーン',
  Chandler: 'チャンドラー',
  PipCzar: 'PipCzar',
  JamesChen: 'ジェームズ・チェン',
  FRB: 'FRB',
  ECB: 'ECB',
  日銀: '日銀',
  BOJ: '日銀',
  Reuters: 'ロイター',
  ReutersJapan: 'ロイター',
  Bloomberg: 'ブルームバーグ',
  BloombergJapan: 'ブルームバーグ',
  nikkei: '日経',
}

/** 画面に出すアカウント名。すでに日本語ならそのまま。 */
export function accountLabelJa(label: string): string {
  const bare = label.replace(/^転送\s*/, '').trim()
  return ACCOUNT_JA[bare] ?? bare
}

export function sourceLabelJa(source: string | undefined): string {
  if (!source) return 'ニュース'
  const x = source.match(/^X\s·\s(.+)$/)
  if (x) return `X · ${accountLabelJa(x[1])}`
  if (/^reuters$/i.test(source)) return 'ロイター'
  if (/investing/i.test(source)) return 'インベスティング'
  if (/forex\s*factory/i.test(source)) return 'FXファクトリー'
  if (/^(FJ|financialjuice)$/i.test(source)) return 'フィナンシャルジュース'
  if (/^forexlive$/i.test(source)) return 'フォレックスライブ'
  return accountLabelJa(source)
}

/** 長い定型から先に置換する。 */
const PHRASES: [RegExp, string][] = [
  [/tariffs?\s+start\s+friday/gi, '関税は金曜日から'],
  [/yields?\s+are\s+calm/gi, '金利は落ち着いている'],
  [/yields?\s+moved/gi, '金利が動いた'],
  [/treasury\s+yields?/gi, '米長期金利'],
  [/dollar\s+index/gi, 'ドル指数'],
  [/session\s+high/gi, 'セッション高値'],
  [/session\s+low/gi, 'セッション安値'],
  [/little\s+changed/gi, '小動き'],
  [/leaves?\s+rates?\s+unchanged/gi, '金利を据え置き'],
  [/interest\s+rate\s+decision/gi, '政策金利決定'],
  [/rate\s+hike/gi, '利上げ'],
  [/rate\s+cut/gi, '利下げ'],
  [/crude\s+oil\s+inventories/gi, '原油在庫'],
  [/oil\s+inventories\s+draw/gi, '原油在庫が減少'],
  [/oil\s+inventories\s+build/gi, '原油在庫が増加'],
  [/natural\s+gas\s+storage/gi, '天然ガス在庫'],
  [/initial\s+jobless\s+claims/gi, '新規失業保険申請件数'],
  [/continuing\s+claims/gi, '継続受給者数'],
  [/unemployment\s+claims/gi, '新規失業保険申請件数'],
  [/non-?farm\s+payrolls?/gi, '非農業部門雇用者数'],
  [/unemployment\s+rate/gi, '失業率'],
  [/average\s+hourly\s+earnings/gi, '平均時給'],
  [/retail\s+sales/gi, '小売売上高'],
  [/durable\s+goods(?:\s+orders)?/gi, '耐久財受注'],
  [/housing\s+starts/gi, '住宅着工'],
  [/building\s+permits/gi, '住宅着工許可'],
  [/consumer\s+price(?:\s+index)?/gi, '消費者物価指数'],
  [/producer\s+price(?:\s+index)?/gi, '生産者物価指数'],
  [/core\s+cpi/gi, 'コア消費者物価指数'],
  [/core\s+ppi/gi, 'コア生産者物価指数'],
  [/core\s+pce/gi, 'コアPCE'],
  [/ism\s+manufacturing(?:\s+pmi)?/gi, 'ISM製造業景気指数'],
  [/ism\s+services(?:\s+pmi)?/gi, 'ISM非製造業景気指数'],
  [/manufacturing\s+pmi/gi, '製造業景気指数'],
  [/services\s+pmi/gi, 'サービス業景気指数'],
  [/trade\s+balance/gi, '貿易収支'],
  [/industrial\s+production/gi, '鉱工業生産'],
  [/consumer\s+confidence/gi, '消費者信頼感'],
  [/fomc\s+minutes/gi, 'FOMC議事要旨'],
  [/press\s+conference/gi, '記者会見'],
  [/white\s+house/gi, 'ホワイトハウス'],
  [/treasury\s+secretary/gi, '財務長官'],
  [/federal\s+reserve/gi, '米連邦準備制度'],
  [/safe\s+haven/gi, '安全資産'],
  [/risk\s+off/gi, 'リスク回避'],
  [/risk\s+on/gi, 'リスク選好'],
]

const TOKENS: [RegExp, string][] = [
  [/\(\s*YoY\s*\)/gi, '前年比'],
  [/\(\s*MoM\s*\)/gi, '前月比'],
  [/\(\s*QoQ\s*\)/gi, '前期比'],
  [/\bYoY\b/g, '前年比'],
  [/\by\/y\b/gi, '前年比'],
  [/\bMoM\b/g, '前月比'],
  [/\bm\/m\b/gi, '前月比'],
  [/\bQoQ\b/g, '前期比'],
  [/\bq\/q\b/gi, '前期比'],
  [/\bACTUAL\b/gi, '結果'],
  [/\bEXPECTED\b/gi, '予想'],
  [/\bFORECAST\b/gi, '予想'],
  [/\bF'?CAST\b/gi, '予想'],
  [/\bPREVIOUS\b/gi, '前回'],
  [/\bPRIOR\b/gi, '前回'],
  [/\bVS\.?\b/gi, '対'],
  [/\bEST\.?\b/gi, '予想'],
  [/\bCPI\b/g, '消費者物価指数'],
  [/\bPPI\b/g, '生産者物価指数'],
  [/\bPCE\b/g, 'PCE物価指数'],
  [/\bNFP\b/g, '非農業部門雇用者数'],
  [/\bGDP\b/g, '国内総生産'],
  [/\bPMI\b/g, '景気指数'],
  [/\bISM\b/g, 'ISM'],
  [/\bFOMC\b/g, '連邦公開市場委員会'],
  [/\bECB\b/g, '欧州中央銀行'],
  [/\bBOJ\b/g, '日銀'],
  [/\bFRB\b/g, '米連邦準備制度'],
  [/\bFed\b/g, '米連邦準備制度'],
  [/\bUS\b/g, '米'],
  [/\bUSA\b/g, '米国'],
  [/\bUK\b/g, '英'],
  [/\bEU\b/g, '欧州'],
  [/\bEZ\b/g, 'ユーロ圏'],
  [/\bJP\b/g, '日本'],
  [/\bCN\b/g, '中国'],
  [/\bCHINA\b/g, '中国'],
  [/\bChina\b/g, '中国'],
  [/\bJAPAN\b/g, '日本'],
  [/\bJapan\b/g, '日本'],
  [/\bdollar\b/gi, 'ドル'],
  [/\byen\b/gi, '円'],
  [/\beuro\b/gi, 'ユーロ'],
  [/\bpound\b/gi, 'ポンド'],
  [/\bgold\b/gi, '金'],
  [/\boil\b/gi, '原油'],
  [/\bcrude\b/gi, '原油'],
  [/\binventor(?:y|ies)\b/gi, '在庫'],
  [/\bdraw\b/gi, '減少'],
  [/\bbuild\b/gi, '増加'],
  [/\byields?\b/gi, '金利'],
  [/\brates?\b/gi, '金利'],
  [/\bstocks?\b/gi, '株'],
  [/\bshares?\b/gi, '株'],
  [/\bbonds?\b/gi, '債券'],
  [/\binflation\b/gi, 'インフレ'],
  [/\brecession\b/gi, '景気後退'],
  [/\bgrowth\b/gi, '成長'],
  [/\bjobs?\b/gi, '雇用'],
  [/\bpayrolls?\b/gi, '雇用者数'],
  [/\bunemployment\b/gi, '失業'],
  [/\bclaims\b/gi, '申請件数'],
  [/\btariffs?\b/gi, '関税'],
  [/\btrade\b/gi, '貿易'],
  [/\bwar\b/gi, '戦争'],
  [/\bdeal\b/gi, '合意'],
  [/\btalks\b/gi, '協議'],
  [/\bmeeting\b/gi, '会合'],
  [/\bminutes\b/gi, '議事要旨'],
  [/\bstatement\b/gi, '声明'],
  [/\bspeech\b/gi, '発言'],
  [/\bspeaks\b/gi, '発言'],
  [/\bpresident\b/gi, '大統領'],
  [/\bsecretary\b/gi, '長官'],
  [/\bcongress\b/gi, '議会'],
  [/\bsenate\b/gi, '上院'],
  [/\belection\b/gi, '選挙'],
  [/\bbill\b/gi, '法案'],
  [/\btax\b/gi, '税'],
  [/\bdeficit\b/gi, '赤字'],
  [/\bsurplus\b/gi, '黒字'],
  [/\bdebt\b/gi, '債務'],
  [/\bsanctions?\b/gi, '制裁'],
  [/\bceasefire\b/gi, '停戦'],
  [/\bmarket\b/gi, '市場'],
  [/\bmarkets\b/gi, '市場'],
  [/\binvestors?\b/gi, '投資家'],
  [/\brally\b/gi, '上昇'],
  [/\bsell-?off\b/gi, '売り'],
  [/\bbuying\b/gi, '買い'],
  [/\bselling\b/gi, '売り'],
  [/\bhigh(?:er|s)?\b/gi, '高値'],
  [/\blow(?:er|s)?\b/gi, '安値'],
  [/\brises?|rose\b/gi, '上昇'],
  [/\bfalls?|fell\b/gi, '下落'],
  [/\bjumps?\b/gi, '急伸'],
  [/\bdrops?\b/gi, '急落'],
  [/\bsurges?\b/gi, '急騰'],
  [/\bslumps?\b/gi, '急落'],
  [/\bcuts?\b/gi, '引き下げ'],
  [/\bhikes?\b/gi, '引き上げ'],
  [/\bholds?\b/gi, '据え置き'],
  [/\bunchanged\b/gi, '変わらず'],
  [/\bbeats?\b/gi, '上振れ'],
  [/\bmiss(?:es)?\b/gi, '下振れ'],
  [/\babove\b/gi, 'を上回る'],
  [/\bbelow\b/gi, 'を下回る'],
  [/\bstrong(?:er)?\b/gi, '強い'],
  [/\bweak(?:er)?\b/gi, '弱い'],
  [/\bflat\b/gi, '横ばい'],
  [/\bmixed\b/gi, 'まちまち'],
  [/\brecord\b/gi, '最高'],
  [/\bsays\b/gi, 'と述べた'],
  [/\bsaid\b/gi, 'と述べた'],
  [/\bannounces?\b/gi, 'と発表'],
  [/\bannounced\b/gi, 'と発表'],
  [/\bwill\b/gi, 'する見込み'],
  [/\bafter\b/gi, 'の後'],
  [/\bbefore\b/gi, 'の前'],
  [/\bfrom\b/gi, 'から'],
  [/\bwith\b/gi, 'とともに'],
  [/\bfor\b/gi, '向け'],
  [/\band\b/gi, 'と'],
  [/\bthe\b/gi, ''],
  [/\ba\b/gi, ''],
  [/\ban\b/gi, ''],
  [/\bof\b/gi, 'の'],
  [/\bto\b/gi, 'へ'],
  [/\bin\b/gi, 'で'],
  [/\bon\b/gi, 'に'],
  [/\bat\b/gi, 'で'],
  [/\bby\b/gi, 'により'],
  [/\bis\b/gi, 'は'],
  [/\bare\b/gi, 'は'],
  [/\bwas\b/gi, 'だった'],
  [/\bwere\b/gi, 'だった'],
  [/\bit\b/gi, ''],
  [/\bits\b/gi, 'その'],
  [/\bthis\b/gi, 'これ'],
  [/\bthat\b/gi, 'それ'],
  [/\bnew\b/gi, '新たな'],
  [/\bfriday\b/gi, '金曜日'],
  [/\bmonday\b/gi, '月曜日'],
  [/\btuesday\b/gi, '火曜日'],
  [/\bwednesday\b/gi, '水曜日'],
  [/\bthursday\b/gi, '木曜日'],
  [/\bsaturday\b/gi, '土曜日'],
  [/\bsunday\b/gi, '日曜日'],
  [/\bmillion\b/gi, '百万'],
  [/\bbillion\b/gi, '十億'],
  [/\bthousand\b/gi, '千'],
]

/** 投稿末尾の t.co や記事URL。帯と見出しから除く。 */
export function stripNewsUrls(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b(?:t\.co|pic\.twitter\.com|(?:www\.)?(?:x|twitter)\.com)\/\S+/gi, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([、。])/g, '$1')
    .trim()
}

function gloss(body: string): string {
  let out = stripNewsUrls(body.normalize('NFKC').trim())
  if (!/[A-Za-z]/.test(out)) return out
  for (const [re, ja] of PHRASES) out = out.replace(re, ja)
  for (const [re, ja] of TOKENS) out = out.replace(re, ja)
  return out
    .replace(/\.(\s|$)/g, '。$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([、。])/g, '$1')
    .trim()
}

/** 見出し全文。先頭の「媒体 · 」も日本語ラベルにする。 */
export function translateHeadline(title: string): string {
  const trimmed = stripNewsUrls(title.trim())
  if (!trimmed) return trimmed
  const split = trimmed.match(/^(.+?)\s·\s([\s\S]+)$/)
  if (!split) return gloss(trimmed)
  const repost = /^転送\s/.test(split[2])
  const body = gloss(repost ? split[2].replace(/^転送\s/, '') : split[2])
  return `${accountLabelJa(split[1])} · ${repost ? '転送 ' : ''}${body}`
}
