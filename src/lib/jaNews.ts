/**
 * Forex Factory / Investing 英語タイトル → 日本語表示用。
 * 実装の本体は scripts/jaNews.mjs と同じ内容（Node 取得スクリプトと共有）。
 */

const EXACT: Record<string, string> = {
  // US
  'Non-Farm Employment Change': '非農業部門雇用者数',
  'Nonfarm Payrolls': '非農業部門雇用者数',
  NFP: '非農業部門雇用者数',
  'Unemployment Rate': '失業率',
  'Unemployment Claims': '新規失業保険申請件数',
  'Average Hourly Earnings m/m': '平均時給 前月比',
  'Average Hourly Earnings y/y': '平均時給 前年比',
  'ADP Non-Farm Employment Change': 'ADP雇用統計',
  'ADP Employment Change': 'ADP雇用統計',
  'ADP Weekly Employment Change': 'ADP週次雇用変化',
  'JOLTS Job Openings': 'JOLTS求人件数',
  'CPI m/m': '消費者物価指数(CPI) 前月比',
  'CPI y/y': '消費者物価指数(CPI) 前年比',
  'Core CPI m/m': 'コアCPI 前月比',
  'Core CPI y/y': 'コアCPI 前年比',
  'Core CPI Flash Estimate y/y': 'コアCPI速報 前年比',
  'CPI Flash Estimate y/y': 'CPI速報 前年比',
  'Core CPI Flash Estimate m/m': 'コアCPI速報 前月比',
  'CPI Flash Estimate m/m': 'CPI速報 前月比',
  'Core PCE Price Index m/m': 'コアPCE物価指数 前月比',
  'Core PCE Price Index y/y': 'コアPCE物価指数 前年比',
  'PPI m/m': '生産者物価指数(PPI) 前月比',
  'PPI y/y': '生産者物価指数(PPI) 前年比',
  'Core PPI m/m': 'コアPPI 前月比',
  'GDP m/m': 'GDP 前月比',
  'GDP q/q': 'GDP 前期比',
  'Prelim GDP q/q': 'GDP速報 前期比',
  'Final GDP q/q': 'GDP確報 前期比',
  'Prelim GDP Price Index q/q': 'GDP物価指数速報 前期比',
  'Flash GDP q/q': 'GDPフラッシュ 前期比',
  'Interest Rate Decision': '政策金利決定',
  'Federal Funds Rate': 'FF金利',
  'FOMC Statement': 'FOMC声明',
  'FOMC Meeting Minutes': 'FOMC議事要旨',
  'FOMC Press Conference': 'FOMC記者会見',
  'Fed Chair Powell Speaks': 'パウエルFRB議長 発言',
  'Fed Chair Powell Testifies': 'パウエルFRB議長 議会証言',
  'Beige Book': 'ベージュブック',
  'Retail Sales m/m': '小売売上高 前月比',
  'Core Retail Sales m/m': 'コア小売売上高 前月比',
  'Durable Goods Orders m/m': '耐久財受注 前月比',
  'Core Durable Goods Orders m/m': 'コア耐久財受注 前月比',
  'Industrial Production m/m': '鉱工業生産 前月比',
  'Prelim Industrial Production m/m': '鉱工業生産速報 前月比',
  'Capacity Utilization': '設備稼働率',
  'Capacity Utilization Rate': '設備稼働率',
  'Average Earnings Index 3m/y': '平均賃金指数 3カ月前年比',
  'Average Earnings Index 3m/3m': '平均賃金指数 3カ月比',
  'Claimant Count Change': '失業保険申請件数変化',
  'HMRC Payrolls Change': 'HMRC給与雇用者数変化',
  'ZEW Economic Sentiment': 'ZEW景況感指数',
  'German ZEW Economic Sentiment': 'ドイツZEW景況感指数',
  'German ZEW Current Conditions': 'ドイツZEW現状指数',
  'Tankan Manufacturing Index': '日銀短観・製造業',
  'Tankan Non-Manufacturing Index': '日銀短観・非製造業',
  'TIC Long-Term Purchases': '対米長期証券投資',
  'Core Machinery Orders m/m': '機械受注核心 前月比',
  'Tertiary Industry Activity m/m': '第3次産業活動指数 前月比',
  'CB Leading Index m/m': '景気先行指数 前月比',
  'PPI Input m/m': 'PPI投入価格 前月比',
  'PPI Output m/m': 'PPI産出価格 前月比',
  'Rightmove HPI m/m': 'Rightmove住宅価格指数 前月比',
  'Consumer Confidence': '消費者信頼感指数',
  'CB Consumer Confidence': 'カンファレンスボード消費者信頼感',
  'ISM Manufacturing PMI': 'ISM製造業PMI',
  'ISM Services PMI': 'ISM非製造業PMI',
  'ISM Manufacturing Prices': 'ISM製造業価格指数',
  'Flash Manufacturing PMI': '製造業PMI速報',
  'Flash Services PMI': 'サービス業PMI速報',
  'Final Manufacturing PMI': '製造業PMI確報',
  'Final Services PMI': 'サービス業PMI確報',
  'Construction PMI': '建設業PMI',
  'Building Permits': '住宅着工許可件数',
  'Housing Starts': '住宅着工件数',
  'Housing Starts y/y': '住宅着工件数 前年比',
  'Housing Starts m/m': '住宅着工件数 前月比',
  'New Home Sales': '新築住宅販売件数',
  'Existing Home Sales': '中古住宅販売件数',
  'Pending Home Sales m/m': '住宅仮契約 前月比',
  'HPI m/m': '住宅価格指数 前月比',
  'Nationwide HPI m/m': 'ネイションワイド住宅価格指数 前月比',
  'Nationwide HPI y/y': 'ネイションワイド住宅価格指数 前年比',
  'S&P/CS Composite-20 HPI y/y': 'S&P/CS住宅価格指数 前年比',
  'Trade Balance': '貿易収支',
  'Goods Trade Balance': '財貿易収支',
  'Crude Oil Inventories': '原油在庫',
  'Natural Gas Storage': '天然ガス在庫',
  'API Weekly Statistical Bulletin': 'API週次統計',
  'Personal Income m/m': '個人所得 前月比',
  'Personal Spending m/m': '個人消費支出 前月比',
  'Prelim Wholesale Inventories m/m': '卸売在庫速報 前月比',
  'Richmond Manufacturing Index': 'リッチモンド連銀製造業指数',
  'Empire State Manufacturing Index': 'ニューヨーク連銀製造業指数',
  'Philly Fed Manufacturing Index': 'フィラデルフィア連銀製造業指数',
  'Michigan Consumer Sentiment': 'ミシガン大消費者信頼感',
  'Prelim UoM Consumer Sentiment': 'ミシガン大消費者信頼感速報',
  'Final UoM Consumer Sentiment': 'ミシガン大消費者信頼感確報',
  'Prelim UoM Inflation Expectations': 'ミシガン大インフレ期待速報',
  'Final UoM Inflation Expectations': 'ミシガン大インフレ期待確報',
  'Chicago PMI': 'シカゴPMI',
  'Construction Spending m/m': '建設支出 前月比',
  'Factory Orders m/m': '工場受注 前月比',
  'Challenger Job Cuts y/y': 'チャレンジャー人員削減 前年比',
  'RCM/TIPP Economic Optimism': 'RCM/TIPP経済楽観指数',
  'Omdia Total Vehicle Sales': 'Omdia自動車販売台数',
  '10-y Bond Auction': '10年債入札',
  '30-y Bond Auction': '30年債入札',
  '2-y Bond Auction': '2年債入札',
  '5-y Bond Auction': '5年債入札',
  '7-y Bond Auction': '7年債入札',
  'Consumer Credit m/m': '消費者信用残高 前月比',
  'Consumer Credit': '消費者信用残高',
  'NFIB Small Business Index': 'NFIB中小企業景況指数',
  'FOMC Economic Projections': 'FOMC経済見通し',
  'Revised Nonfarm Productivity q/q': '非農業部門生産性 改定 前期比',
  'Nonfarm Productivity q/q': '非農業部門生産性 前期比',
  'Revised Unit Labor Costs q/q': '単位労働コスト 改定 前期比',
  'Unit Labor Costs q/q': '単位労働コスト 前期比',
  'Final Wholesale Inventories m/m': '卸売在庫確報 前月比',
  'Wholesale Inventories m/m': '卸売在庫 前月比',
  'Federal Budget Balance': '連邦財政収支',
  'Revised GDP q/q': 'GDP改定 前期比',
  'Final Employment Change q/q': '雇用者数変化確報 前期比',
  'Employment Change q/q': '雇用者数変化 前期比',
  'Employment Change': '雇用者数変化',
  'Sentix Investor Confidence': 'センティックス投資家信頼感',
  'Leading Indicators': '景気先行指数',
  'Current Account': '経常収支',
  'Economy Watchers Sentiment': '景気ウォッチャー調査',
  'BSI Manufacturing Index': 'BSI製造業景況指数',
  'RICS House Price Balance': 'RICS住宅価格DI',
  'Eurogroup Meetings': 'ユーログループ会合',
  'ECOFIN Meetings': 'ECOFIN理事会',
  'Index of Services 3m/3m': 'サービス業指数 3カ月比',
  'Construction Output m/m': '建設業生産 前月比',
  'Manufacturing Production m/m': '製造業生産 前月比',
  'Consumer Inflation Expectations': '消費者インフレ期待',
  'Italian Quarterly Unemployment Rate': 'イタリア四半期失業率',
  'BRC Retail Sales Monitor y/y': 'BRC小売売上高モニター 前年比',
  'Lloyds HPI m/m': 'ロイズ住宅価格指数 前月比',
  'Average Cash Earnings y/y': '現金給与総額 前年比',
  'Household Spending y/y': '家計調査・消費支出 前年比',
  'Final GDP Price Index y/y': 'GDP物価指数確報 前年比',
  'GDP Price Index y/y': 'GDP物価指数 前年比',
  'Bank Lending y/y': '銀行貸出 前年比',
  'M2 Money Stock y/y': 'マネーストックM2 前年比',
  'Prelim Machine Tool Orders y/y': '工作機械受注速報 前年比',
  'Machine Tool Orders y/y': '工作機械受注 前年比',
  'German Factory Orders m/m': 'ドイツ工場受注 前月比',
  'NAHB Housing Market Index': 'NAHB住宅市場指数',
  'EU Economic Summit': 'EU経済サミット',
  'Monetary Policy Summary': '金融政策要約',
  'BOE Inflation Letter': '英中銀インフレ書簡',
  'CBI Industrial Order Expectations': 'CBI製造業受注見通し',

  // Japan
  'BOJ Policy Rate': '日銀政策金利',
  'BOJ Interest Rate Decision': '日銀政策金利決定',
  'Monetary Policy Statement': '金融政策声明',
  'BOJ Press Conference': '日銀総裁記者会見',
  'BOJ Outlook Report': '日銀展望レポート',
  'BOJ Core CPI y/y': '日銀コアCPI 前年比',
  'Tokyo Core CPI y/y': '東京都区部コアCPI 前年比',
  'National Core CPI y/y': '全国コアCPI 前年比',
  'Tankan Large Manufacturers Index': '日銀短観・大企業製造業',
  'Tankan Large Non-Manufacturers Index': '日銀短観・大企業非製造業',
  'Monetary Base y/y': 'マネタリーベース 前年比',
  'Capital Spending q/y': '設備投資 前年同期比',
  'Capital Spending y/y': '設備投資 前年比',

  // Eurozone / UK / DE / FR / etc.
  'ECB Interest Rate Decision': 'ECB政策金利決定',
  'Main Refinancing Rate': 'ECB主要リファイナンス金利',
  'ECB Press Conference': 'ECB記者会見',
  'ECB Monetary Policy Meeting Accounts': 'ECB金融政策議事要旨',
  'Monetary Policy Rate': '政策金利',
  'Bank Rate': '英政策金利',
  'MPC Official Bank Rate Votes': 'MPC政策金利投票',
  'MPC Meeting Minutes': 'MPC議事要旨',
  'Monetary Policy Report Hearings': '金融政策報告ヒアリング',
  'BOE Financial Stability Report': '英中銀金融安定報告',
  'FPC Meeting Minutes': 'FPC議事要旨',
  'FPC Statement': 'FPC声明',
  'M3 Money Supply y/y': 'マネーサプライM3 前年比',
  'M4 Money Supply m/m': 'マネーサプライM4 前月比',
  'M4 Money Supply y/y': 'マネーサプライM4 前年比',
  'Private Loans y/y': '民間貸出 前年比',
  'SPPI y/y': 'サービス生産者物価 前年比',
  'Mortgage Approvals': '住宅ローン承認件数',
  'Net Lending to Individuals m/m': '個人向け純貸出 前月比',
  'BRC Shop Price Index y/y': 'BRC店舗価格指数 前年比',
  'German Final GDP q/q': 'ドイツGDP確報 前期比',
  'German Flash Manufacturing PMI': 'ドイツ製造業PMI速報',
  'German Flash Services PMI': 'ドイツサービス業PMI速報',
  'German GfK Consumer Climate': 'ドイツGfK消費者信頼感',
  'German Unemployment Change': 'ドイツ失業者数変化',
  'German ifo Business Climate': 'ドイツifo企業景況感',
  'German Import Prices m/m': 'ドイツ輸入物価 前月比',
  'German 10-y Bond Auction': 'ドイツ10年債入札',
  'German Buba President Nagel Speaks': 'ナーゲル独連銀総裁 発言',
  'French Flash Manufacturing PMI': 'フランス製造業PMI速報',
  'French Flash Services PMI': 'フランスサービス業PMI速報',
  'French Prelim CPI m/m': 'フランスCPI速報 前月比',
  'French Prelim GDP q/q': 'フランスGDP速報 前期比',
  'French Consumer Spending m/m': 'フランス消費支出 前月比',
  'French Final Private Payrolls q/q': 'フランス民間雇用確報 前期比',
  'French Gov Budget Balance': 'フランス政府予算収支',
  'French Industrial Production m/m': 'フランス鉱工業生産 前月比',
  'French 10-y Bond Auction': 'フランス10年債入札',
  'Spanish Flash CPI y/y': 'スペインCPI速報 前年比',
  'Spanish Parliamentary Election': 'スペイン議会選挙',
  'Spanish Unemployment Change': 'スペイン失業者数変化',
  'Italian 10-y Bond Auction': 'イタリア10年債入札',
  'Italian Monthly Unemployment Rate': 'イタリア月次失業率',
  'Italian Prelim CPI m/m': 'イタリアCPI速報 前月比',
  'Belgian NBB Business Climate': 'ベルギーNBB企業景況感',
  'CBI Realized Sales': '英CBI実現売上',
  'Euro Summit': 'ユーロ圏サミット',
  'Parliamentary Election': '議会選挙',
  'Gov Budget Balance': '政府予算収支',
  'Import Prices m/m': '輸入物価 前月比',
  'Import Prices y/y': '輸入物価 前年比',
}

const NAME_JA: Record<string, string> = {
  Powell: 'パウエル',
  Ueda: '植田',
  Bailey: 'ベイリー',
  Lagarde: 'ラガルド',
  Nagel: 'ナーゲル',
  Bowman: 'ボウマン',
  Williams: 'ウィリアムズ',
  Greene: 'グリーン',
  Pill: 'ピル',
  Waller: 'ウォラー',
  Barr: 'バー',
  Cook: 'クック',
  Jefferson: 'ジェファーソン',
  Kashkari: 'カシュカリ',
  Harker: 'ハーカー',
  Bostic: 'ボスティック',
  Daly: 'デイリー',
  Goolsbee: 'グールズビー',
  Mester: 'メスター',
  Schnabel: 'シュナーベル',
  Lane: 'レーン',
  Villeroy: 'ヴィルロワ',
  Panetta: 'パネッタ',
  deGuindos: 'デギンドス',
  Kuroda: '黒田',
  Himino: '日野',
  Uchida: '内田',
  Breeden: 'ブリーデン',
  Mann: 'マン',
  Guindos: 'デギンドス',
  Ramsden: 'ラムズデン',
  Barkin: 'バーキン',
  Hernandez: 'エルナンデス',
  Cos: 'コス',
}

const PREFIX_JA: [RegExp, string][] = [
  [/^German\s+/i, 'ドイツ'],
  [/^French\s+/i, 'フランス'],
  [/^Spanish\s+/i, 'スペイン'],
  [/^Italian\s+/i, 'イタリア'],
  [/^British\s+/i, '英国'],
  [/^UK\s+/i, '英国'],
  [/^Japanese\s+/i, '日本'],
  [/^Eurozone\s+/i, 'ユーロ圏'],
  [/^EZ\s+/i, 'ユーロ圏'],
]

/** Longer phrases first — shared by exact-substring pass and leftover cleanup. */
const PHRASE_JA: [RegExp, string][] = [
  [/\bFlash Estimate\b/gi, '速報'],
  [/\bCore CPI Flash Estimate\b/gi, 'コアCPI速報'],
  [/\bCPI Flash Estimate\b/gi, 'CPI速報'],
  [/\bPrelim UoM Inflation Expectations\b/gi, 'ミシガン大インフレ期待速報'],
  [/\bFinal UoM Inflation Expectations\b/gi, 'ミシガン大インフレ期待確報'],
  [/\bUoM Inflation Expectations\b/gi, 'ミシガン大インフレ期待'],
  [/\bConsumer Inflation Expectations\b/gi, '消費者インフレ期待'],
  [/\bInflation Expectations\b/gi, 'インフレ期待'],
  [/\bFlash Manufacturing PMI\b/gi, '製造業PMI速報'],
  [/\bFlash Services PMI\b/gi, 'サービス業PMI速報'],
  [/\bFinal Manufacturing PMI\b/gi, '製造業PMI確報'],
  [/\bFinal Services PMI\b/gi, 'サービス業PMI確報'],
  [/\bISM Manufacturing Prices\b/gi, 'ISM製造業価格指数'],
  [/\bISM Manufacturing PMI\b/gi, 'ISM製造業PMI'],
  [/\bISM Services PMI\b/gi, 'ISM非製造業PMI'],
  [/\bManufacturing Prices\b/gi, '製造業価格指数'],
  [/\bManufacturing Production\b/gi, '製造業生産'],
  [/\bConstruction Output\b/gi, '建設業生産'],
  [/\bConstruction PMI\b/gi, '建設業PMI'],
  [/\bConstruction Spending\b/gi, '建設支出'],
  [/\bFactory Orders\b/gi, '工場受注'],
  [/\bIndustrial Production\b/gi, '鉱工業生産'],
  [/\bImport Prices\b/gi, '輸入物価'],
  [/\bHousing Starts\b/gi, '住宅着工件数'],
  [/\bBuilding Permits\b/gi, '住宅着工許可件数'],
  [/\bMortgage Approvals\b/gi, '住宅ローン承認件数'],
  [/\bNet Lending to Individuals\b/gi, '個人向け純貸出'],
  [/\bParliamentary Election\b/gi, '議会選挙'],
  [/\bGov Budget Balance\b/gi, '政府予算収支'],
  [/\bFederal Budget Balance\b/gi, '連邦財政収支'],
  [/\bBudget Balance\b/gi, '予算収支'],
  [/\bCapital Spending\b/gi, '設備投資'],
  [/\bMoney Supply\b/gi, 'マネーサプライ'],
  [/\bMoney Stock\b/gi, 'マネーストック'],
  [/\bShop Price Index\b/gi, '店舗価格指数'],
  [/\bNationwide HPI\b/gi, 'ネイションワイド住宅価格指数'],
  [/\bEconomic Optimism\b/gi, '経済楽観指数'],
  [/\bTotal Vehicle Sales\b/gi, '自動車販売台数'],
  [/\bChallenger Job Cuts\b/gi, 'チャレンジャー人員削減'],
  [/\bChicago PMI\b/gi, 'シカゴPMI'],
  [/\bBond Auction\b/gi, '債入札'],
  [/\b10-y\b/gi, '10年'],
  [/\b30-y\b/gi, '30年'],
  [/\b2-y\b/gi, '2年'],
  [/\b5-y\b/gi, '5年'],
  [/\b7-y\b/gi, '7年'],
  [/\bManufacturing PMI\b/gi, '製造業PMI'],
  [/\bServices PMI\b/gi, 'サービス業PMI'],
  [/\bInterest Rate Decision\b/gi, '政策金利決定'],
  [/\bPress Conference\b/gi, '記者会見'],
  [/\bMeeting Minutes\b/gi, '議事要旨'],
  [/\bMonetary Policy Statement\b/gi, '金融政策声明'],
  [/\bConsumer Confidence\b/gi, '消費者信頼感'],
  [/\bConsumer Credit\b/gi, '消費者信用残高'],
  [/\bBusiness Climate\b/gi, '企業景況感'],
  [/\bUnemployment Change\b/gi, '失業者数変化'],
  [/\bUnemployment Rate\b/gi, '失業率'],
  [/\bEmployment Change\b/gi, '雇用者数変化'],
  [/\bNonfarm Productivity\b/gi, '非農業部門生産性'],
  [/\bUnit Labor Costs\b/gi, '単位労働コスト'],
  [/\bWholesale Inventories\b/gi, '卸売在庫'],
  [/\bAverage Cash Earnings\b/gi, '現金給与総額'],
  [/\bHousehold Spending\b/gi, '家計調査・消費支出'],
  [/\bGDP Price Index\b/gi, 'GDP物価指数'],
  [/\bBank Lending\b/gi, '銀行貸出'],
  [/\bMachine Tool Orders\b/gi, '工作機械受注'],
  [/\bLeading Indicators\b/gi, '景気先行指数'],
  [/\bCurrent Account\b/gi, '経常収支'],
  [/\bEconomy Watchers Sentiment\b/gi, '景気ウォッチャー調査'],
  [/\bSentix Investor Confidence\b/gi, 'センティックス投資家信頼感'],
  [/\bNFIB Small Business Index\b/gi, 'NFIB中小企業景況指数'],
  [/\bFOMC Economic Projections\b/gi, 'FOMC経済見通し'],
  [/\bBSI Manufacturing Index\b/gi, 'BSI製造業景況指数'],
  [/\bRICS House Price Balance\b/gi, 'RICS住宅価格DI'],
  [/\bIndex of Services\b/gi, 'サービス業指数'],
  [/\bRetail Sales Monitor\b/gi, '小売売上高モニター'],
  [/\bRetail Sales\b/gi, '小売売上高'],
  [/\bTrade Balance\b/gi, '貿易収支'],
  [/\bCore CPI\b/gi, 'コアCPI'],
  [/\bEurogroup Meetings\b/gi, 'ユーログループ会合'],
  [/\bECOFIN Meetings\b/gi, 'ECOFIN理事会'],
  [/\b3m\/3m\b/gi, '3カ月比'],
  [/\bQuarterly\b/gi, '四半期'],
  [/\bMonthly\b/gi, '月次'],
  [/\bEstimate\b/gi, ''],
  [/\bRevised\b/gi, '改定'],
  [/\bFederal\b/gi, '連邦'],
  [/\bMonitor\b/gi, 'モニター'],
  [/\bCPI\b/g, 'CPI'],
  [/\bGDP\b/g, 'GDP'],
  [/\bPrelim\b/gi, '速報'],
  [/\bFinal\b/gi, '確報'],
  [/\bFlash\b/gi, '速報'],
]

function localizePersonName(name: string): string {
  const n = name.trim()
  if (/hernandez\s+de\s+cos/i.test(n)) return 'エルナンデス・デコス'
  const parts = n.split(/\s+/).filter((p) => !/^de$/i.test(p))
  return parts.map((p) => NAME_JA[p] ?? p).join(' ')
}

function applyUnits(s: string): string {
  return s
    .replace(/\bm\/m\b/gi, '前月比')
    .replace(/\by\/y\b/gi, '前年比')
    .replace(/\bq\/q\b/gi, '前期比')
    .replace(/\bq\/y\b/gi, '前年同期比')
}

function applyExactSubstrings(s: string): string {
  const keys = Object.keys(EXACT).sort((a, b) => b.length - a.length)
  let out = s
  for (const key of keys) {
    if (!key || !out.includes(key)) continue
    out = out.split(key).join(EXACT[key])
  }
  return out
}

/** Forex Factory 指標・発言タイトルを日本語へ。 */
export function translateEventTitle(title: string): string {
  const raw = title.trim()
  if (!raw) return raw
  // ラテン文字が残っていなければ完了（途中日本語化の再適用も可）
  if (!/[A-Za-z]/.test(raw)) return raw

  const exact = EXACT[raw]
  if (exact) return exact

  // "FOMC Member Bowman Speaks" / "MPC Member Pill Speaks"
  let m = raw.match(
    /^(FOMC|MPC|ECB|BOJ|BoJ|Fed)\s+Member\s+(.+?)\s+Speaks$/i,
  )
  if (m) {
    const body =
      m[1].toUpperCase() === 'BOJ' ? '日銀審議委員' : `${m[1].toUpperCase()}委員`
    return `${body} ${localizePersonName(m[2])} 発言`
  }

  m = raw.match(/^Fed Chair\s+(.+?)\s+(Speaks|Testifies)$/i)
  if (m) {
    const act = /testify/i.test(m[2]) ? '議会証言' : '発言'
    return `${localizePersonName(m[1])}FRB議長 ${act}`
  }

  m = raw.match(/^BOJ\s+(?:Governor|Gov\.?)\s+(.+?)\s+Speaks$/i)
  if (m) return `日銀総裁 ${localizePersonName(m[1])} 発言`

  m = raw.match(/^BOE\s+(?:Governor|Gov\.?)\s+(.+?)\s+Speaks$/i)
  if (m) return `英中銀総裁 ${localizePersonName(m[1])} 発言`

  m = raw.match(/^ECB\s+President-Designate\s+(.+?)\s+Speaks$/i)
  if (m) return `ECB次期総裁 ${localizePersonName(m[1])} 発言`

  m = raw.match(/^ECB President\s+(.+?)\s+Speaks$/i)
  if (m) return `ECB総裁 ${localizePersonName(m[1])} 発言`

  m = raw.match(/^ECB\s+President\s+Lagarde\s+Speaks$/i)
  if (m) return 'ECB総裁 ラガルド 発言'

  m = raw.match(/^(.+?)\s+President\s+(.+?)\s+Speaks$/i)
  if (m) return `${m[1]} ${localizePersonName(m[2])}総裁 発言`

  m = raw.match(/^(.+?)\s+Speaks$/i)
  if (m) return `${localizePersonName(m[1])} 発言`

  m = raw.match(/^(.+?)\s+Testifies$/i)
  if (m) return `${localizePersonName(m[1])} 議会証言`

  let out = raw
  for (const [re, ja] of PREFIX_JA) out = out.replace(re, ja)
  out = applyExactSubstrings(out)
  for (const [re, ja] of PHRASE_JA) out = out.replace(re, ja)
  out = applyUnits(out)

  for (const [en, ja] of Object.entries(NAME_JA)) {
    out = out.replace(new RegExp(`\\b${en}\\b`, 'g'), ja)
  }

  return out.replace(/\s{2,}/g, ' ').trim()
}

/** ブラックアウトラベルなど短い英語タグ。 */
export function translateNewsLabel(label: string): string {
  const map: Record<string, string> = {
    NFP: '米雇用統計',
    'US CPI': '米CPI',
    FOMC: 'FOMC',
    BoJ: '日銀',
    BOJ: '日銀',
  }
  return map[label] ?? translateEventTitle(label)
}

/** Calendar id embeds the English FF title: `{epoch}-{CCY}-{English Title}`. */
export function englishTitleFromEventId(id: string): string | null {
  const m = id.match(/^\d+-[A-Z]{3}-(.+)$/)
  return m?.[1]?.trim() || null
}

/**
 * Desk display title for a calendar row.
 * Prefer translating the English source in `id` — CI snapshots often keep
 * half-translated titles that substring cleanup alone cannot fix cleanly.
 */
export function displayCalendarTitle(event: {
  id: string
  title: string
}): string {
  const fromId = englishTitleFromEventId(event.id)
  if (fromId && /[A-Za-z]/.test(fromId)) {
    return translateEventTitle(fromId)
  }
  return translateEventTitle(event.title)
}

/** USD/JPY/EUR/GBP → short Japanese desk labels. */
export function displayCalendarCountry(country: string): string {
  const c = country.trim().toUpperCase()
  if (c === 'USD' || c === 'US') return '米'
  if (c === 'JPY' || c === 'JP') return '日'
  if (c === 'EUR' || c === 'EU' || c === 'EZ') return '欧'
  if (c === 'GBP' || c === 'UK' || c === 'GB') return '英'
  if (c === 'AUD' || c === 'AU') return '豪'
  return country
}
