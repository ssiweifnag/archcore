// Content building blocks for the planning assistant (智能策劃).

export const PROGRAMS = {
  school: {
    zh: "校園建築", en: "Campus / school building", terms: ["小學校", "班級單元", "共享學習空間"], termsEn: ["primary school", "class cluster", "shared learning space"],
    words: ["小學", "學校", "校園", "中學", "幼兒園", "教學樓", "school", "campus", "primary"],
    funcs: [
      { zh: "普通教室與班級組團", en: "Classrooms & class clusters", ratio: "45%" },
      { zh: "專用教室（音樂、美術、科學、資訊）", en: "Specialist rooms (music, art, science, IT)", ratio: "20%" },
      { zh: "圖書資訊中心與多功能廳", en: "Library & multi-purpose hall", ratio: "15%" },
      { zh: "風雨操場與戶外運動場", en: "Covered sports area & playfields", ratio: "12%" },
      { zh: "行政辦公、教師與後勤", en: "Administration, staff & services", ratio: "8%" }
    ],
    pointsZh: [
      "以班級組團為基本單元，將普通教室與共享學習空間成組配置，縮短課間移動距離並促進跨班交流。",
      "將圖書、藝術與體育等公共功能集中布置於學生人流交匯處，形成可向社區開放的共享核心。",
      "建築尺度宜低層、分散、貼近地面，以庭院、連廊與半戶外空間串聯各班團，回應兒童的尺度感與安全感。"
    ],
    pointsEn: [
      "Organise ordinary classrooms and shared learning areas into class clusters to shorten movement and encourage cross-class exchange.",
      "Group library, arts and sports functions where student flows meet, forming a shared core that can open to the community.",
      "Keep buildings low, dispersed and close to the ground, linking clusters with courtyards, corridors and sheltered outdoor rooms."
    ],
    risksZh: ["上下學接送車流與人行流線交織，需分流接送區與主要出入口。", "運動場地噪音與教室安靜需求需以距離、綠帶或標高差緩衝。", "需核查場地的日照、噪音、排水與地質等環境條件，並據以調整布局。"],
    risksEn: ["Drop-off traffic conflicts with pedestrian routes; separate the pick-up zone from main entrances.", "Buffer noisy sports areas from quiet classrooms with distance, planting or level changes.", "Verify sun, noise, drainage and ground conditions on the site and adjust the layout accordingly."],
    adviceZh: "校園設計的核心是「以學習行為組織空間」：把班級、共享空間與戶外場地視為連續的學習場景。",
    adviceEn: "The core of school design is organising space around learning behaviour: treat classrooms, shared areas and outdoor grounds as one continuous learning landscape."
  },
  library: {
    zh: "文化建築（圖書館）", en: "Library / cultural building", terms: ["圖書館", "閱覽空間", "公共文化建築"], termsEn: ["library", "reading room", "public cultural building"],
    words: ["圖書館", "書院", "閱覽", "library", "reading room"],
    funcs: [
      { zh: "開架閱覽與藏書區", en: "Open stacks & reading areas", ratio: "40%" },
      { zh: "借閱服務與檢索大廳", en: "Lending services & catalogue hall", ratio: "10%" },
      { zh: "報告廳、展覽與多功能空間", en: "Lecture hall, exhibition & multi-use rooms", ratio: "18%" },
      { zh: "兒童與青少年閱覽區", en: "Children's & young adult areas", ratio: "12%" },
      { zh: "辦公、研究與後勤", en: "Staff, research & support", ratio: "20%" }
    ],
    pointsZh: [
      "以閱覽空間的品質為核心，控制開架區進深並引入均勻穩定的自然光，避免直射眩光。",
      "將借閱、展覽、報告廳等公共功能沿首層與公共通道布置，使夜間與閉館時段仍可獨立開放。",
      "以「書庫—閱覽—共享」的梯度組織聲環境，安靜閱讀區遠離城市噪音並靠近室外庭院。"
    ],
    pointsEn: [
      "Treat reading quality as the core: control stack depths and bring in even, stable daylight without glare.",
      "Place lending, exhibition and lecture functions along the ground floor and public routes so they can open independently at night.",
      "Organise acoustics as a gradient from stacks to reading to shared areas, keeping quiet zones away from noise and next to courtyards."
    ],
    risksZh: ["藏書荷載較大，結構選型需預留樓面活荷載與書庫區加固方案。", "大空間報告廳的人流疏散與防火分區需儘早確定。", "節能目標下空調與通風系統需配合立面遮陽與熱回收設計。"],
    risksEn: ["Heavy book loads demand generous floor live loads and a strengthening strategy for stack zones.", "Evacuation and fire compartments for the lecture hall must be settled early.", "Energy targets require shading and heat recovery coordinated with ventilation design."],
    adviceZh: "圖書館設計應在「安靜的閱讀」與「開放的公共平台」之間取得平衡，讓建築成為城市的學習客廳。",
    adviceEn: "A library balances quiet reading with an open public platform, becoming the city's living room for learning."
  },
  culture: {
    zh: "公共中心", en: "Civic & cultural centre", terms: ["文化中心", "多功能廳", "市民共享空間"], termsEn: ["cultural centre", "multi-purpose hall", "civic space"],
    words: ["文化中心", "公共中心", "市民中心", "活動中心", "社區中心", "civic", "community center", "cultural center"],
    funcs: [
      { zh: "多功能劇院／報告廳", en: "Multi-purpose theatre / hall", ratio: "25%" },
      { zh: "展覽與文化展示空間", en: "Exhibition & cultural display", ratio: "20%" },
      { zh: "圖書閱覽與市民活動室", en: "Reading rooms & community activity rooms", ratio: "25%" },
      { zh: "共享大廳與公共服務", en: "Shared lobby & public services", ratio: "15%" },
      { zh: "辦公、商業配套與後勤", en: "Offices, supporting retail & services", ratio: "15%" }
    ],
    pointsZh: [
      "以市民共享大廳作為人流與功能的樞紐，串聯劇院、展覽與日常活動，形成全天候活力的公共客廳。",
      "將大型廳堂靠近地鐵或主要人流一側並獨立設定疏散口，避免與日常活動流線互相干擾。",
      "以彈性隔斷與可變舞台設計多功能廳，使同一空間能承載演出、講座與社區活動。"
    ],
    pointsEn: [
      "Use a civic shared hall as the hub linking theatre, exhibition and daily activities into an all-day public living room.",
      "Place the large hall near transit or main pedestrian flows with its own evacuation exits, separate from everyday circulation.",
      "Use movable partitions and a flexible stage so the hall can host performances, lectures and community events."
    ],
    risksZh: ["大型廳堂與日常開放區的開放時間不同，需分區門禁與能源管理。", "市中心場地施工期間的交通導改與噪音控制需提前協調。", "多功能空間的聲學與設備預留應在方案階段與營運方確認。"],
    risksEn: ["Large halls and daily public areas operate on different schedules; plan separate access control and energy zoning.", "Central-site construction needs traffic management and noise control agreed in advance.", "Acoustic and technical provisions for flexible spaces must be confirmed with operators at concept stage."],
    adviceZh: "公共中心應以「市民一天的使用」為線索，讓文化設施與日常公共生活共用同一個屋簷。",
    adviceEn: "A civic centre should follow a citizen's day, sheltering cultural facilities and everyday public life under one roof."
  },
  housing: {
    zh: "住宅社區", en: "Residential community", terms: ["住宅社區", "戶型設計", "社區配套"], termsEn: ["housing community", "dwelling layout", "community facilities"],
    words: ["住宅", "社區", "公寓", "居住", "高層住宅", "housing", "residential", "apartment", "community"],
    funcs: [
      { zh: "住宅單元（多樣戶型）", en: "Dwelling units (mixed layouts)", ratio: "70%" },
      { zh: "首層商業與社區配套", en: "Ground-floor retail & community facilities", ratio: "10%" },
      { zh: "入戶大堂、公共與物業用房", en: "Lobbies, shared & management rooms", ratio: "8%" },
      { zh: "架空層、屋頂花園與公共平台", en: "Pilotis, roof gardens & shared terraces", ratio: "7%" },
      { zh: "設備機房與地下車庫", en: "Plant rooms & underground parking", ratio: "5%" }
    ],
    pointsZh: [
      "以「底層架空、垂直分層」的策略將地面還給行人與綠地，公共活動布置於架空層、空中平台與屋頂。",
      "戶型設計兼顧不同家庭結構，控制公攤面積並組織良好的採光通風與收納系統。",
      "濱水地帶宜以開放界面與視廊回應水岸，避免連續高牆阻斷城市與水岸的聯繫。"
    ],
    pointsEn: [
      "Use pilotis and layered public realms to return the ground to pedestrians and planting, placing shared activities in open ground floors, sky terraces and roofs.",
      "Offer varied dwelling layouts for different household types with efficient common areas, daylight, ventilation and storage.",
      "Along the waterfront, open edges and view corridors should frame the water rather than wall the city off."
    ],
    risksZh: ["日照與間距需符合地方住宅設計規範，避免遮擋周邊既有住宅。", "高層消防疏散與避難層設置需在方案初期核定。", "地面車行與人行系統須分離，保障兒童與長者安全。"],
    risksEn: ["Sunlight and spacing must satisfy local residential codes and avoid overshadowing neighbours.", "High-rise evacuation and refuge floors must be checked early.", "Separate vehicle and pedestrian systems to protect children and older residents."],
    adviceZh: "住宅社區的成敗在於公共空間的層次：從私密住宅、半私密樓層平台到開放水岸，形成連續的歸屬感。",
    adviceEn: "Residential quality lies in the hierarchy of shared space, from private dwelling to semi-private terraces to the open waterfront."
  },
  renewal: {
    zh: "城市更新", en: "Urban regeneration", terms: ["舊廠房改造", "混合功能", "空間再利用"], termsEn: ["factory reuse", "mixed use", "adaptive reuse"],
    words: ["舊城", "老廠房", "廠房", "改造", "更新", "再利用", "工業遺產", "renovation", "reuse", "factory", "regeneration"],
    funcs: [
      { zh: "保留工業遺產本體與活化空間", en: "Retained industrial heritage & reused halls", ratio: "45%" },
      { zh: "創意辦公與聯合辦公", en: "Creative & co-working offices", ratio: "20%" },
      { zh: "商業、餐飲與市集", en: "Retail, food & market", ratio: "18%" },
      { zh: "展覽、劇場與文化活動", en: "Exhibition, theatre & cultural events", ratio: "12%" },
      { zh: "公共服務與後勤", en: "Public services & support", ratio: "5%" }
    ],
    pointsZh: [
      "以「留、改、拆」的判別原則評估既有建築：保留有價值的大跨廠房與標誌性構築物，僅拆除安全隱患部分。",
      "在大跨工業空間中植入小型新體量（盒子），形成「大空間包容小功能」的混合使用模式。",
      "保留廠區原有的路網與樹木記憶，將舊有運輸通道改造為步行街與公共廣場。"
    ],
    pointsEn: [
      "Assess existing buildings with a retain–adapt–remove logic: keep valuable long-span sheds and landmarks, demolish only unsafe parts.",
      "Insert small new volumes inside large industrial halls, letting big space contain small functions in a mixed-use pattern.",
      "Keep the historic road grid and mature trees, converting former service routes into pedestrian streets and public squares."
    ],
    risksZh: ["既有結構的檢測與抗震加固成本需及早評估，避免後期變更。", "工業用地轉性、消防與規劃許可流程較長，需預留時間。", "夜間活力不足可能帶來治安問題，需混合功能與活動策劃。"],
    risksEn: ["Structural surveys and seismic strengthening costs must be assessed early to avoid late changes.", "Land-use change, fire and planning approvals take time; build them into the schedule.", "Weak night-time activity can raise safety concerns; mix uses and programme events."],
    adviceZh: "城市更新不是抹去過去，而是讓舊空間承載新生活：保留結構與記憶，替換功能與介面。",
    adviceEn: "Regeneration does not erase the past; it lets old space carry new life by keeping structure and memory while renewing programme and interface."
  },
  exhibition: {
    zh: "展覽空間", en: "Exhibition space", terms: ["展覽空間", "美術館", "展陳流線"], termsEn: ["exhibition space", "art museum", "display circulation"],
    words: ["展覽", "展陳", "美術館", "畫廊", "博物館", "exhibition", "gallery", "museum"],
    funcs: [
      { zh: "常設展廳與當代藝術展廳", en: "Permanent & contemporary galleries", ratio: "40%" },
      { zh: "公共大廳、教育與導覽空間", en: "Public lobby, education & guided tour areas", ratio: "18%" },
      { zh: "藏品庫房、修復與研究", en: "Storage, conservation & research", ratio: "17%" },
      { zh: "藝術商店、餐飲與休憩", en: "Shop, café & rest areas", ratio: "12%" },
      { zh: "辦公、卸貨與後勤", en: "Offices, loading & services", ratio: "13%" }
    ],
    pointsZh: [
      "以「白色立方體」與「可變展廳」並置，既滿足繪畫雕塑的恆定展陳，也容納大型裝置與新媒體作品。",
      "參觀流線宜清晰而有彈性：以公共大廳為起點形成環狀或梳狀流線，並設置可中途離場的捷徑。",
      "藏品庫房與卸貨區獨立成區並靠近貨運通道，與觀眾流線完全分離。"
    ],
    pointsEn: [
      "Pair white-cube galleries with flexible halls to host both painting and sculpture and large installations or media art.",
      "Make visitor circulation clear yet flexible: loops or comb layouts from the lobby, with short-cut exits.",
      "Keep storage and loading in a separate zone close to service access, fully apart from visitor routes."
    ],
    risksZh: ["展廳人工照明與天窗自然光需精確控制照度與紫外線，避免損害藏品。", "恆溫恆濕設備與藏品庫房荷載需在方案階段預留。", "大型展品運輸路線（門洞、電梯尺寸）需提前確定。"],
    risksEn: ["Control illuminance and UV from artificial light and skylights to protect artworks.", "Allow for climate-control plant and storage floor loads at concept stage.", "Confirm transport routes for large works, including door and lift sizes."],
    adviceZh: "展覽空間的本質是「光與牆的設計」：讓展廳成為藝術品安靜的背景，讓公共大廳成為城市的舞台。",
    adviceEn: "Exhibition design is the design of light and wall: galleries recede behind the art while the lobby becomes a stage for the city."
  }
};

export const SITES = {
  slope: { zh: "山麓坡地", en: "hillside / foot of a mountain", kwZh: "山地", kwEn: "hillside", words: ["山腳", "山下", "山地", "山谷", "山坡", "hill", "mountain", "slope"],
    adviceZh: "場地位於山麓坡地：宜順應等高線採用跌落式布局，減少土方開挖；主要入口可設於較低標高，以多標高平臺串聯各功能；保留原有山徑、樹木與地表排水路徑，並核查邊坡穩定與防洪標高。",
    adviceEn: "The site lies at the foot of a mountain: step the massing along contours to minimise cut-and-fill, place the main entrance at the lower level and link functions with terraces, preserve existing paths, trees and drainage lines, and verify slope stability and flood levels." },
  water: { zh: "濱水地段", en: "waterfront", kwZh: "濱水", kwEn: "waterfront", words: ["濱水", "海邊", "河畔", "湖", "江", "水岸", "waterfront", "river", "lake", "harbour"],
    adviceZh: "場地臨水：宜以開放的公共界面與視廊回應水岸，建築退讓形成濱水步道與親水平臺；底層宜通透並設置可防洪的構造高程，選材考慮耐潮與耐久。",
    adviceEn: "The site faces water: open public edges and view corridors to the shore, set the building back to form a waterfront promenade and water terraces, keep the ground floor transparent, raise finished floor levels above flood risk and choose moisture-resistant materials." },
  urban: { zh: "城市中心區", en: "city centre", kwZh: "城市中心", kwEn: "city centre", words: ["市中心", "城市中心", "中心區", "downtown", "city center", "city centre", "town centre", "central"],
    adviceZh: "場地位於城市中心區：人流密集、地塊緊湊，宜以立體化的公共空間回應高密度，首層設置活躍的公共功能與全天候開放空間，並與周邊公共交通站點建立便捷步行聯繫。",
    adviceEn: "The site sits in the city centre with dense footfall and a tight plot: respond with three-dimensional public space, active ground-floor uses open all day, and convenient walking links to public transport." },
  oldtown: { zh: "舊城更新地段", en: "historic urban district", kwZh: "舊城", kwEn: "historic district", words: ["舊城", "老城", "老城區", "歷史街區", "old town", "historic district"],
    adviceZh: "場地位於舊城地段：宜尊重既有街巷肌理與尺度，採用小體量、院落式布局延續城市記憶；保留並活化有價值的既有建築與構築物，新建部分在材料與高度上與周邊協調。",
    adviceEn: "The site lies in a historic district: respect the existing lanes and grain with small-scale courtyard forms, retain and reactivate valuable existing structures, and harmonise the new work in height and material." },
  nature: { zh: "自然山林", en: "natural landscape", kwZh: "自然景觀", kwEn: "landscape", words: ["森林", "山林", "山谷", "田野", "郊野", "景區", "自然景觀", "自然環境", "公園", "濕地", "forest", "nature", "parkland", "country park", "national park", "nature reserve", "valley", "wetland"],
    adviceZh: "場地處於自然山林環境：宜控制建築體量與開發強度，抬高或架空底層以減少對地表的擾動，採用生態排水與鄉土植栽，並以步道系統代替車行道路。",
    adviceEn: "The site lies in a natural landscape: limit massing and development intensity, raise or piloti the ground floor to reduce disturbance, use ecological drainage and native planting, and replace roads with footpaths." },
  default: { zh: "一般城鄉地段", en: "general urban or rural site", kwZh: "", kwEn: "", words: [],
    adviceZh: "場地條件未明確：建議先行完成基地調查，包括紅線、退界、日照間距、交通出入口與市政管網條件，再據以確定布局。",
    adviceEn: "Site conditions are unspecified: start with a site survey covering boundaries, setbacks, sunlight spacing, access points and utilities before fixing the layout." }
};

// ── INT-07: interior vocabulary ────────────────────────────────────
// Interior briefs ("住宅室內", "店面", "辦公室內" …) resolve to the same keys
// as the 3D floor-plan engine (INTERIOR_TYPES), so the planning assistant,
// the figures and the room schedule all speak one vocabulary. `names` are
// explicit type phrases (strong signal); `rooms` are room-level words used
// only when no building programme matched.
export const INTERIOR_PROGRAMS = {
  "residential-unit": {
    zh: "住宅室內", en: "Residential interior",
    terms: ["住宅室內", "客廳", "臥室", "收納"], termsEn: ["residential interior", "living room", "bedroom", "storage"],
    names: ["住宅室內", "住宅單元", "公寓室內", "住宅空間"],
    rooms: ["客廳", "主臥", "主臥室", "次臥", "次臥室", "臥室", "餐廚", "廚房", "衛浴", "玄關", "陽台", "套房", "小宅", "樣品屋"],
    roomsEn: ["living room", "bedroom", "kitchen", "bathroom", "entry"],
    pointsZh: [
      "以「公共—私密」梯度組織空間：客廳與餐廚形成家庭共享核心，臥室與衛浴退入內側並以短走道串聯。",
      "優先讓客廳與主臥獲得主要採光面，將收納、衛浴與設備集中於較暗的內側帶，提高使用效率。",
      "以整合式收納與家具尺寸控制房間尺度，保持玄關—餐廚—客廳之間的視線與動線連續。"
    ],
    pointsEn: [
      "Organise a public-private gradient: living and dining form the shared core while bedrooms and bathrooms retreat inward along a short corridor.",
      "Give the living room and primary bedroom the main daylight faces; group storage, bathrooms and plant on the darker inner band.",
      "Control room sizes with integrated storage and furniture dimensions, keeping sightlines and movement continuous from entry to kitchen to living room."
    ],
    risksZh: ["既有結構牆、管道間與消防設備不可任意變動，需先取得竣工圖說並現場核對。", "濕區防水、排氣與給排水坡度需整體設計，避免後續敲改。", "面積較小時需控制走道比例，並預留家電、儲物與未來彈性。"],
    risksEn: ["Existing structural walls, shafts and fire equipment must not be altered without as-built drawings and a site check.", "Design waterproofing, exhaust and drainage falls for wet areas as a whole to avoid later demolition.", "In compact units control corridor ratios and reserve room for appliances, storage and future flexibility."],
    adviceZh: "住宅室內的關鍵是以有限面積支撐多樣生活：先確定固定設施（廚衛、管道），再以彈性家具與收納界定空間。",
    adviceEn: "Residential interior design supports varied life within a limited area: fix the services first, then define space with flexible furniture and storage."
  },
  "office-partition": {
    zh: "辦公隔間", en: "Office interior / partition",
    terms: ["辦公室內", "開放工作區", "會議室", "彈性隔間"], termsEn: ["office interior", "open workspace", "meeting room", "flexible partition"],
    names: ["辦公室內", "辦公隔間", "辦公室設計", "辦公室裝修"],
    rooms: ["開放工作區", "工作區", "會議室", "主管室", "洽談室", "茶水間", "接待區", "機房"],
    roomsEn: ["open-plan office", "workspace", "meeting room", "pantry"],
    pointsZh: [
      "以開放工作區為核心沿窗布置，會議室、主管室與洽談室沿內側以玻璃隔間維持採光穿透。",
      "將茶水、機房、儲藏與列印等支援機能集中於核心筒周邊，形成短捷的服務帶。",
      "保留可變隔間與家具系統的調整彈性，讓同一樓層能隨團隊規模重組。"
    ],
    pointsEn: [
      "Put the open work area along the windows; line meeting, executive and focus rooms inside behind glass partitions that keep daylight penetrating.",
      "Cluster pantry, server, storage and print functions around the core as a compact service band.",
      "Keep partitions and furniture systems reconfigurable so a floor can adapt as teams grow or shrink."
    ],
    risksZh: ["隔間隔音、空調分區與消防探測需與隔間布置同步設計。", "機房與儲藏的樓面荷載、散熱與檢修動線需預留。", "既有樓層的疏散寬度與消防分區若因隔間改變需依規檢討。"],
    risksEn: ["Acoustic separation, air-conditioning zoning and fire detection must be designed together with the partition layout.", "Reserve floor loads, cooling and maintenance access for server and storage rooms.", "Check escape widths and fire compartments against code when partitions change an existing floor."],
    adviceZh: "辦公室的效率來自「工作區—會議—支援」之間的短動線，以及可隨組織調整的可變界面。",
    adviceEn: "Office efficiency comes from short routes between work, meeting and support zones, and from reconfigurable interfaces that follow the organisation."
  },
  storefront: {
    zh: "店面", en: "Storefront / retail interior",
    terms: ["店面", "展示區", "櫥窗", "後場"], termsEn: ["storefront", "sales floor", "shop window", "stockroom"],
    names: ["店面", "店鋪", "商店", "商業室內", "零售店", "門市", "店裝", "騎樓店面", "百貨樓層店鋪"],
    rooms: ["展示區", "收銀區", "收銀", "後場", "倉儲", "櫥窗", "員工休息室"],
    roomsEn: ["sales floor", "checkout", "stockroom", "shop window"],
    pointsZh: [
      "以櫥窗與入口面向主要人流，展示區沿街展開，讓街道視線直接讀到商品與店內活動。",
      "收銀與動線節點置於可環視全場的位置，兼顧防盜與服務；顧客動線與補貨動線分離。",
      "後場倉儲與員工空間退入內側，與卸貨、垃圾與員工出入口銜接，避免穿越展示區。"
    ],
    pointsEn: [
      "Face windows and entrance to the main footfall, run the sales floor along the street and let passers-by read goods and activity inside.",
      "Place checkout and circulation nodes where the whole floor is visible, balancing security and service; separate customer and restocking routes.",
      "Tuck stockroom and staff spaces inside, linked to deliveries, waste and staff entrances, never crossing the sales floor."
    ],
    risksZh: ["招牌、照明、騎樓使用與廣告物需符合地方規定與商場規範。", "後場面積、卸貨時段與貨梯使用需與商場或街區協調。", "閉店後的防盜、照明與櫥窗安全需納入設計。"],
    risksEn: ["Signage, lighting, arcade use and advertising must meet local rules and mall regulations.", "Agree stockroom area, delivery windows and goods-lift use with the mall or street management.", "Design for after-hours security, lighting and window protection."],
    adviceZh: "店面的核心是把街道人流轉化為進店動線：界面要開放、動線要短、展示要可讀。",
    adviceEn: "A storefront converts street footfall into a route inside: open edges, short paths and legible display."
  }
};

// Physical conditions behind each interior type (keys match INTERIOR_TYPES
// conditions in lib/floorplan.mjs). Used as the brief's "site" for interiors.
export const INTERIOR_CONDITIONS = {
  corner: { zh: "邊間（雙面採光）", en: "Corner unit (dual aspect)", kwZh: "邊間", kwEn: "corner", words: ["邊間", "角間", "雙面採光", "corner", "dual aspect"],
    adviceZh: "邊間具兩面採光：將客廳與主臥沿主要採光面布置，服務性空間退入內側，避免長走道浪費面積；開窗位置同時考慮家具與空調配置。",
    adviceEn: "A corner unit has two daylight faces: put the living room and primary bedroom on the main faces, retreat service spaces inward and avoid long corridors." },
  mid: { zh: "中間戶（單面採光）", en: "Mid unit (single aspect)", kwZh: "中間戶", kwEn: "mid unit", words: ["中間戶", "單面採光", "mid unit", "single aspect"],
    adviceZh: "單面採光須以進深控制與玻璃隔間把光引入內側：衛浴、儲藏與設備靠內，並以機械通風與除濕補足，避免深處出現無光房間。",
    adviceEn: "A single-aspect unit needs depth control and glass partitions to draw light inward; keep bathrooms, storage and plant inside and supplement with mechanical ventilation and dehumidification." },
  "full-floor": { zh: "整層辦公", en: "Full floor", kwZh: "整層", kwEn: "full floor", words: ["整層", "整層辦公", "full floor", "whole floor"],
    adviceZh: "整層辦公以核心筒與走廊組織動線：開放工作區靠窗，會議與主管室沿內側，防火分區與疏散依樓層條件檢討。",
    adviceEn: "A full-floor office organises circulation around the core: open work areas at the windows, meeting and executive rooms inside, with fire zoning and escape checked against the floor." },
  partial: { zh: "局部隔間", en: "Partial floor", kwZh: "局部隔間", kwEn: "partial floor", words: ["局部隔間", "部分樓層", "partial floor", "part floor"],
    adviceZh: "局部隔間是在既有樓層中劃出獨立單元：界面隔音、門禁與空調分區需與大樓協調，共享會議與茶水可沿用樓層設施。",
    adviceEn: "A partial-floor fit-out carves an independent unit out of an existing floor: coordinate acoustic separation, access control and air-conditioning zoning with the building." },
  arcade: { zh: "騎樓店面", en: "Arcade storefront", kwZh: "騎樓", kwEn: "arcade", words: ["騎樓", "arcade"],
    adviceZh: "騎樓店面以騎樓退讓形成半戶外緩衝：櫥窗與入口沿街展開，後場卸貨與員工動線由後巷或側門進出，避免與顧客交錯。",
    adviceEn: "An arcade storefront uses the covered walkway as a semi-outdoor buffer: windows and entrance open to the street while deliveries and staff use the rear or side access." },
  mall: { zh: "百貨樓層店鋪", en: "Mall inline shop", kwZh: "百貨", kwEn: "mall", words: ["百貨", "商場", "mall", "department store"],
    adviceZh: "百貨樓層店鋪的面寬與櫥窗面向商場動線：後場與卸貨依商場規範與時段，天花照明與消防設備與商場界面協調統一。",
    adviceEn: "A mall inline shop fronts the mall circulation: stockroom and deliveries follow mall rules and windows, while ceiling lighting and fire services coordinate with the mall interface." }
};

// Phrases that signal an interior brief ("室內設計 …"); when no programme
// matched at all they default to the residential unit.
export const INTERIOR_INTENT = ["室內設計", "室內裝修", "室內改造", "室裝", "interior design", "interior fit-out", "fit-out", "interior renovation"];

export const GOALS = {
  energy: { zh: "節能環保", en: "energy efficiency & environmental care", kwZh: "綠色 節能 永續", kwEn: "green sustainable energy", words: ["節能", "環保", "綠建築", "綠色建築", "永續", "低碳", "可持續", "energy", "green", "sustainab", "low-carbon", "eco", "passive"],
    adviceZh: "針對節能環保訴求：優先採用被動式策略（朝向、體形係數、外遮陽、自然通風與保溫隔熱），再以高效設備與能源管理系統輔助；可參考綠色建築評價指標，訂定量化目標（如節能率、可再生能源比例）。",
    adviceEn: "For energy and environmental performance: prioritise passive strategies (orientation, compactness, external shading, natural ventilation, insulation), then add efficient systems and energy management; set quantified targets such as energy-saving rate and renewable share." },
  daylight: { zh: "自然採光與通風", en: "daylight & natural ventilation", kwZh: "自然採光 通風", kwEn: "daylight ventilation", words: ["採光", "自然光", "通風", "日照", "daylight", "daylit", "ventilation"],
    adviceZh: "針對自然採光與通風訴求：以中庭、天窗、高側窗與導光構件將自然光引入進深較大的空間，並以豎向中庭或風塔組織穿堂風；同時設置遮陽與可調構件避免夏季過熱與眩光。",
    adviceEn: "For daylight and natural ventilation: bring light deep into the plan through courtyards, skylights, clerestories and light shelves, and use vertical atria or wind towers for cross-ventilation, with shading and adjustable devices against summer overheating and glare." },
  access: { zh: "無障礙與全齡友善", en: "accessibility for all ages", kwZh: "無障礙 通用設計", kwEn: "accessibility universal design", words: ["無障礙", "長者", "老人", "通用設計", "accessible", "accessibility", "elderly"],
    adviceZh: "針對無障礙與全齡友善訴求：設置連續無障礙通路、坡道與電梯，消除高差；衛浴與標識符合通用設計原則，並為兒童、長者與行動不便者提供清晰的空間指引與休憩節點。",
    adviceEn: "For accessibility: provide continuous step-free routes, ramps and lifts, apply universal-design principles to toilets and signage, and offer clear wayfinding and rest nodes for children, older people and those with reduced mobility." },
  heritage: { zh: "既有建築活化", en: "heritage activation", kwZh: "遺產 保存 再利用", kwEn: "heritage conservation reuse", words: ["保留", "保存", "活化", "遺產", "古蹟", "heritage", "conservation", "preserve"],
    adviceZh: "針對既有建築活化訴求：先完成價值評估與結構檢測，採取「最少干預、可識別、可逆」的干預原則；新舊之間以清晰的材料與構造界面區分，延續原有空間秩序並賦予當代功能。",
    adviceEn: "For heritage activation: begin with value assessment and structural survey, apply minimal, legible and reversible intervention, distinguish new from old through clear material and construction interfaces, and continue the original spatial order with contemporary uses." },
  safety: { zh: "結構安全與防災", en: "structural safety & resilience", kwZh: "防震 安全 防火", kwEn: "seismic safety fire", words: ["防震", "抗震", "防火", "消防", "安全", "seismic", "fire", "safety"],
    adviceZh: "針對結構安全與防災訴求：合理選擇結構體系並確保規則性與冗餘度；疏散樓梯與出口均勻布置，防火分區與避難空間在方案初期確定；重要設備與資料機房考慮備援與防水。",
    adviceEn: "For safety and resilience: choose a regular, redundant structural system, distribute stairs and exits evenly, settle fire compartments and refuges early, and provide backup and flood protection for critical plant and data rooms." },
  smart: { zh: "智慧運維", en: "smart operation", kwZh: "智慧 數字", kwEn: "smart digital", words: ["智慧", "智能", "數字", "BIM", "smart", "digital"],
    adviceZh: "針對智慧運維訴求：建立 BIM 模型與設備監測系統，預留感測器與管線介面；以數據驅動的能源管理與空間使用監測，支持後續彈性調整與維護。",
    adviceEn: "For smart operation: build a BIM model and equipment monitoring system, reserve sensor and conduit interfaces, and use data-driven energy and space-use monitoring to support future adaptation and maintenance." }
};
