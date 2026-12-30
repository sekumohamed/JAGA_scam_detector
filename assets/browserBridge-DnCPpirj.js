import{c as e,d as t,f as n,h as r,i,m as a,n as o,p as s,r as c,t as l,u}from"./secondOpinion-NABiUxup.js";var d=`jaga`;function f(e){return new Promise((t,n)=>{e.onsuccess=()=>t(e.result),e.onerror=()=>n(e.error)})}function p(){return new Promise((e,t)=>{let n=indexedDB.open(d,1);n.onupgradeneeded=()=>{let e=n.result;e.objectStoreNames.contains(`kv`)||e.createObjectStore(`kv`),e.objectStoreNames.contains(`netlog`)||e.createObjectStore(`netlog`,{keyPath:`id`,autoIncrement:!0})},n.onsuccess=()=>e(n.result),n.onerror=()=>t(n.error)})}async function m(e){let t=e.transaction(`kv`,`readonly`).objectStore(`kv`),[n,r]=await Promise.all([f(t.getAllKeys()),f(t.getAll())]);return new Map(n.map((e,t)=>[String(e),r[t]]))}function h(e,t){return f(e.transaction(`netlog`,`readwrite`).objectStore(`netlog`).add(t))}function g(e){return f(e.transaction(`netlog`,`readonly`).objectStore(`netlog`).getAll())}async function _(e){let t=e.transaction([`kv`,`netlog`],`readwrite`);t.objectStore(`kv`).clear(),t.objectStore(`netlog`).clear(),await new Promise((e,n)=>{t.oncomplete=()=>e(),t.onerror=()=>n(t.error)})}var v=`{
  "spec": "jaga-rules",
  "version": "0.4.0",
  "status": "PROTOTYPE. Lexicons written by the build assistant and NOT yet reviewed by fluent speakers (LNG-06). Treat every language as Experimental.",
  "notes": [
    "One spec, three runtimes: analysis/jaga (Python), android/.../analysis (Kotlin) and web/src/analysis (TypeScript) all read this file (REQ-ARC-01, ARC-06).",
    "Phrases are normalised with the same normaliser before matching. A phrase ending in * matches as a prefix (Tamil and Malay suffixes).",
    "Han and kana phrases match without word boundaries.",
    "Windows and offsets count Unicode code points in the masked text.",
    "signal_lexicons are reported as warning-sign words, [start, end, lexicon], for explanations and the drill coach. They never change the category.",
    "0.3.0 (TBD-24): digits split by spaces, dots or dashes are masked; links with a scheme are read before e-mail addresses, and a link with an @ before its host is flagged; bracketed tags typed by the sender get full-width brackets so they cannot pass for JAGA placeholders or labels.",
    "0.4.0 (29 Dec 2026): digits glued to letters (parcel numbers like X79852620MY) are no longer masked as codes; 10 new rules and more English and Malay phrases for credential requests, gift-card codes, threats with payment, emotional pleas, held parcels, upfront fees, money mules, investment pushes, prize details and fake tech support. Developed on rules/dev/rule_practice.jsonl only."
  ],
  "categories": ["INSUFFICIENT", "CAUTION", "ELEVATED", "HIGH", "CRITICAL"],
  "signal_lexicons": ["authority", "legal_threat", "account_threat", "urgency", "urgency_strong", "secrecy", "transfer_verb", "safe_account", "install_lure", "otp_word", "new_number", "money_need"],
  "lexicons": {
    "otp_word": [
      "otp", "tac", "one time password", "one-time password", "verification code", "security code", "otp code", "tac code",
      "kod pengesahan", "kod keselamatan", "kod tac", "kod otp", "nombor tac", "nombor otp",
      "验证码", "驗證碼", "动态码", "一次性密码",
      "ஒருமுறை கடவுச்சொல்*", "சரிபார்ப்பு குறியீடு*", "otp எண்*",
      "code we sent", "the code we sent", "code sent to your phone", "kod yang kami hantar", "kod yang dihantar"
    ],
    "share_verb": [
      "share", "send", "give", "forward", "tell", "provide", "reply with", "send back", "screenshot",
      "kongsi*", "hantar*", "beri", "berikan", "bagi", "beritahu", "bagitau", "bgtau", "kasi",
      "提供", "发送", "发给", "告诉", "转发", "分享", "给我",
      "பகிர*", "அனுப்ப*", "சொல்ல*", "கொடு*", "anuppu*", "sollu*", "kodu*",
      "read us", "read me", "read out", "bacakan"
    ],
    "negation": [
      "never", "do not", "don't", "dont", "not", "no one", "nobody",
      "jangan", "jgn", "usah", "tidak", "tak", "bukan", "tidak akan", "tak akan",
      "不要", "切勿", "请勿", "勿", "绝不", "不会", "从不",
      "ஒருபோதும்"
    ],
    "negation_post": [
      "வேண்டாம்", "கூடாது", "மாட்டோம்", "மாட்டார்*", "vendam", "koodathu"
    ],
    "urgency": [
      "urgent", "urgently", "immediately", "right now", "now", "within 24 hours", "within 24 hrs", "within 24h", "today", "asap",
      "last chance", "final notice", "final reminder", "expire", "expires", "expired", "expiring", "before midnight",
      "segera", "sekarang", "hari ini", "dalam masa 24 jam", "cepat", "secepat mungkin", "notis terakhir", "peringatan terakhir", "tamat tempoh",
      "立即", "马上", "立刻", "尽快", "紧急", "24小时内", "今天内", "最后通知",
      "உடனே", "உடனடியாக", "இன்றே", "அவசர*", "udane", "udanadiyaga", "avasaram"
    ],
    "urgency_strong": [
      "urgent", "urgently", "immediately", "asap", "last chance", "final notice", "final reminder", "within 24 hours", "within 24 hrs", "before midnight", "or else",
      "segera", "dengan segera", "secepat mungkin", "notis terakhir", "peringatan terakhir",
      "立即", "马上", "立刻", "尽快", "紧急", "最后通知",
      "உடனடியாக", "அவசர*", "udanadiyaga", "avasaram"
    ],
    "account_threat": [
      "suspended", "blocked", "frozen", "locked", "deactivated", "will be closed", "will be terminated", "terminated",
      "unusual activity", "suspicious activity", "unauthorised", "unauthorized", "restricted",
      "disekat", "dibekukan", "digantung", "ditutup", "akan ditutup", "aktiviti mencurigakan", "disekat sementara",
      "冻结", "封锁", "停用", "暂停", "异常", "被锁",
      "முடக்க*", "தடை*", "நிறுத்தப்*",
      "disconnected", "diputuskan"
    ],
    "authority": [
      "police", "polis", "pdrm", "court", "mahkamah", "magistrate", "majistret", "lhdn", "inland revenue", "hasil",
      "bank negara", "bnm", "customs", "kastam", "immigration", "imigresen", "mcmc", "sprm", "macc", "officer", "pegawai",
      "警察", "警方", "法院", "海关", "国家银行", "税务局", "反贪会", "移民局",
      "காவல்*", "போலீஸ்*", "நீதிமன்ற*", "kaaval",
      "inspector", "inspektor", "sergeant", "sarjan", "commercial crime", "jenayah komersial", "investigating officer", "pegawai penyiasat"
    ],
    "legal_threat": [
      "arrest", "arrested", "warrant", "summons", "money laundering", "jail", "prison", "lawsuit", "legal action", "blacklisted",
      "saman", "waran", "tangkap", "ditangkap", "pengubahan wang haram", "penjara", "tindakan undang-undang", "disenarai hitam",
      "逮捕", "通缉", "洗钱", "传票", "坐牢", "法律行动", "黑名单",
      "கைது*", "வாரண்ட்*", "பணமோசடி*", "சிறை*",
      "charged in court", "be prosecuted", "didakwa", "mule account", "akaun keldai", "drug case", "kes dadah", "illegal activity", "aktiviti haram", "case has been filed", "kes telah difailkan", "police will come", "polis akan datang", "investigated", "disiasat", "arrest warrant", "waran tangkap"
    ],
    "transfer_verb": [
      "transfer", "bank in", "bank-in", "pay", "payment", "deposit", "send money", "top up", "top-up", "duitnow",
      "pindahkan", "pindah", "masukkan wang", "masukkan duit", "bayar", "bayaran", "tambah nilai",
      "转账", "转帐", "汇款", "付款", "打款", "存入",
      "பணம் அனுப்ப*", "செலுத்த*", "panam anuppu*",
      "move your money", "move your savings", "pindahkan wang", "pindahkan simpanan"
    ],
    "safe_account": [
      "safe account", "secure account", "safety account", "holding account", "akaun selamat", "akaun yang selamat", "akaun keselamatan",
      "安全账户", "安全帐户", "安全帳戶",
      "பாதுகாப்பான கணக்கு*"
    ],
    "secrecy": [
      "keep this secret", "keep it secret", "keep this confidential", "secret", "confidential", "don't tell anyone", "do not tell anyone", "don't tell your", "do not tell your",
      "rahsia", "sulit", "jangan beritahu sesiapa", "jangan bagitau sesiapa", "jangan beritahu keluarga",
      "保密", "不要告诉任何人", "不要告诉家人", "别告诉",
      "ரகசிய*", "யாரிடமும் சொல்ல*",
      "don't tell", "do not tell", "jangan beritahu", "jangan bagitau", "do not inform", "jangan maklumkan", "do not call anyone", "don't call anyone", "jangan telefon sesiapa", "settle it quietly", "secara senyap"
    ],
    "install_lure": [
      "download", "install", "apk", "muat turun", "pasang aplikasi", "pasang app",
      "下载", "安装",
      "பதிவிறக்க*", "நிறுவ*"
    ],
    "prize": [
      "congratulations", "you have won", "you won", "winner", "prize", "lucky draw", "reward", "claim your",
      "tahniah", "anda telah menang", "anda menang", "hadiah", "cabutan bertuah", "tuntut",
      "恭喜", "中奖", "奖品", "奖金", "领取",
      "வாழ்த்துக்கள்", "பரிசு*", "வென்ற*"
    ],
    "fee": [
      "fee", "fees", "processing fee", "admin fee", "delivery fee", "handling fee", "customs fee", "tax",
      "cukai", "yuran", "caj", "bayaran pemprosesan", "bayaran pentadbiran",
      "手续费", "费用", "税费", "运费",
      "கட்டணம்*",
      "administrative charge", "admin charge", "release fee", "clearance fee", "yuran pelepasan", "caj pentadbiran", "yuran proses"
    ],
    "new_number": [
      "my new number", "this is my new number", "new number", "changed my number", "nombor baru", "no baru", "nombor baharu",
      "我的新号码", "换号码", "新号码", "新號碼",
      "புதிய எண்*", "pudhiya number", "puthiya number",
      "lost my phone", "using my friend number", "using my friend's number", "guna nombor kawan", "phone hilang", "telefon hilang", "handphone hilang"
    ],
    "money_need": [
      "need money", "urgent money", "borrow", "lend me", "help me pay", "pinjam", "pinjamkan", "perlu duit", "perlukan duit", "tolong bayar",
      "借钱", "急需钱", "借我", "帮我付",
      "பணம் தேவை*", "panam venum", "kadan",
      "need rm*", "perlukan rm*", "perlu rm*", "send rm*", "hantar rm*", "i owe", "pay you back", "repay you", "bayar balik"
    ],
    "callback": [
      "call", "call us", "call this number", "call back", "contact", "whatsapp", "reply", "hubungi", "telefon", "call balik",
      "致电", "打电话", "联系", "回电",
      "அழைக்க*", "தொடர்பு கொள்*"
    ],
    "bank_word": [
      "bank", "banking", "akaun bank", "银行", "銀行", "வங்கி*", "vangi"
    ],
    "parcel": [
      "parcel", "package", "delivery", "courier", "shipment", "bungkusan", "penghantaran", "kurier", "pos laju",
      "包裹", "快递", "快遞", "货件",
      "பார்சல்*", "டெலிவரி*",
      "gift box", "kotak hadiah"
    ],
    "job": [
      "part time job", "part-time job", "work from home", "daily salary", "earn rm", "commission per task",
      "kerja sambilan", "kerja dari rumah", "gaji harian", "komisen",
      "兼职", "日薪", "在家工作", "佣金",
      "பகுதி நேர வேலை*", "வீட்டிலிருந்து வேலை*"
    ],
    "guaranteed_return": [
      "guaranteed return", "guaranteed profit", "guaranteed returns", "risk free", "risk-free", "double your money",
      "pulangan dijamin", "untung dijamin", "keuntungan dijamin", "tanpa risiko",
      "保证回报", "稳赚", "保本", "无风险", "翻倍",
      "உறுதியான லாபம்*", "இரட்டிப்பு*",
      "guaranteed daily returns", "guaranteed daily", "pulangan harian terjamin", "pulangan terjamin", "keuntungan terjamin"
    ],
    "click_verb": [
      "click", "tap", "visit", "open", "log in", "login", "verify", "update your", "klik", "tekan", "layari", "log masuk", "sahkan", "kemas kini",
      "点击", "打开", "登录", "验证",
      "கிளிக்*", "திற*", "சரிபார்*"
    ],
    "ask_verb": [
      "confirm", "confirming", "replying with", "reply with", "give us", "give me", "send us", "send me", "share", "provide", "membalas", "balas", "berikan", "hantar*", "kongsi*", "sahkan"
    ],
    "credential": [
      "your pin", "pin number", "6-digit pin", "6 digit pin", "atm pin", "card pin", "pin 6 digit", "pin anda", "nombor pin", "cvv", "cvc", "card number", "nombor kad", "online banking login", "banking login", "online banking password", "banking password", "bank password", "login details", "kata laluan bank", "kata laluan perbankan", "username and password", "nama pengguna dan kata laluan"
    ],
    "personal_details": [
      "ic number", "nombor ic", "bank details", "butiran bank", "account details", "butiran akaun"
    ],
    "pay_demand": [
      "settle", "settlement", "jelaskan", "penyelesaian", "selesaikan"
    ],
    "plea": [
      "begging you", "i beg you", "i really need help", "i am in trouble", "i'm in trouble", "they are threatening me", "in hospital", "merayu", "tolonglah", "dalam masalah", "ada masalah besar", "don't be angry", "jangan marah"
    ],
    "held": [
      "held", "detained", "stopped", "on hold", "ditahan", "tertahan"
    ],
    "release_money": [
      "to release", "will be released", "be released after", "to receive the money", "first to receive", "untuk melepaskan", "akan dikeluarkan", "dikeluarkan selepas", "untuk terima wang", "untuk menerima wang", "dahulu untuk terima"
    ],
    "mule": [
      "payment agent", "ejen pembayaran", "receive transfers in your account", "terima pindahan dalam akaun", "use your bank account", "guna akaun bank anda", "rent your bank account", "sewa akaun bank", "hiring account holders", "let us use your"
    ],
    "investment": [
      "signal group", "stock signal", "trading platform", "platform dagangan", "investment group", "kumpulan pelaburan", "pelaburan saham", "gold trading", "dagangan emas", "forex", "crypto", "kripto", "profit last week", "untung minggu lepas"
    ],
    "gift_card": [
      "top-up cards", "top up cards", "game cards", "gift cards", "gift card", "kad top-up", "kad hadiah", "kad permainan", "reload card"
    ],
    "tech_support": [
      "virus", "infected", "malware", "security app", "aplikasi keselamatan", "tech team", "technical support"
    ]
  },
  "rules": [
    {
      "id": "OTP_REQUEST",
      "category": "HIGH",
      "reason": "Asks you to share a one-time code. Banks and officials never ask for it.",
      "playbook": "otp-theft",
      "fp_limit": 0.02,
      "all": [{"lex": "share_verb"}, {"lex": "otp_word"}],
      "window": 40,
      "none_near": [{"lex": "negation", "before": 60}, {"lex": "negation_post", "after": 20}]
    },
    {
      "id": "SECRECY_WITH_CODE_OR_MONEY",
      "category": "HIGH",
      "reason": "Tells you to keep it secret while asking for a code or money.",
      "playbook": "isolation",
      "fp_limit": 0.02,
      "all": [{"lex": "secrecy"}, {"any": [{"lex": "otp_word"}, {"lex": "transfer_verb"}, {"lex": "safe_account"}, {"lex": "money_need"}]}],
      "window": 160
    },
    {
      "id": "SAFE_ACCOUNT_TRANSFER",
      "category": "CRITICAL",
      "reason": "Asks you to move money to a 'safe account'. No bank or agency does this.",
      "playbook": "safe-account",
      "fp_limit": 0.02,
      "all": [{"lex": "safe_account"}, {"lex": "transfer_verb"}],
      "window": 160,
      "none_near": [{"lex": "negation", "before": 60}, {"lex": "negation_post", "after": 20}]
    },
    {
      "id": "AUTHORITY_THREAT_PAYMENT",
      "category": "CRITICAL",
      "reason": "Claims to be police, court or an agency, threatens you, and asks for money.",
      "playbook": "authority-impersonation",
      "fp_limit": 0.02,
      "all": [{"lex": "authority"}, {"lex": "legal_threat"}, {"any": [{"lex": "transfer_verb"}, {"lex": "safe_account"}]}],
      "window": 220,
      "none_near": [{"lex": "negation", "before": 60}, {"lex": "negation_post", "after": 20}]
    },
    {
      "id": "AUTHORITY_THREAT",
      "category": "HIGH",
      "reason": "Claims to be police, court or an agency and threatens arrest or legal action.",
      "playbook": "authority-impersonation",
      "fp_limit": 0.02,
      "all": [{"lex": "authority"}, {"lex": "legal_threat"}],
      "window": 160,
      "none_near": [{"lex": "negation", "before": 60}, {"lex": "negation_post", "after": 20}]
    },
    {
      "id": "ACCOUNT_THREAT_LINK",
      "category": "HIGH",
      "reason": "Says your account has a problem and sends a link. Malaysian banks do not send links by SMS.",
      "playbook": "bank-phishing",
      "fp_limit": 0.02,
      "all": [{"lex": "account_threat"}, {"feature": "url"}],
      "window": 200
    },
    {
      "id": "BANK_LINK",
      "category": "ELEVATED",
      "reason": "Mentions a bank and contains a link. Malaysian banks do not send links by SMS.",
      "playbook": "bank-phishing",
      "fp_limit": 0.02,
      "all": [{"lex": "bank_word"}, {"feature": "url"}],
      "window": 200
    },
    {
      "id": "APK_LINK",
      "category": "HIGH",
      "reason": "Links straight to an app file (.apk). Installing apps from messages can give scammers control of your phone.",
      "playbook": "malicious-app",
      "fp_limit": 0.02,
      "all": [{"feature": "url_apk"}]
    },
    {
      "id": "INSTALL_LURE",
      "category": "ELEVATED",
      "reason": "Asks you to download or install something from a link.",
      "playbook": "malicious-app",
      "fp_limit": 0.02,
      "all": [{"lex": "install_lure"}, {"feature": "url"}, {"any": [{"lex": "authority"}, {"lex": "bank_word"}, {"lex": "parcel"}, {"lex": "prize"}, {"lex": "account_threat"}]}],
      "window": 220
    },
    {
      "id": "URL_USERINFO",
      "category": "HIGH",
      "reason": "The link hides its real address: everything before the @ is decoration, and the link really opens the site written after it.",
      "playbook": "phishing-link",
      "fp_limit": 0.02,
      "all": [{"feature": "url_userinfo"}]
    },
    {
      "id": "RISKY_LINK_HOST",
      "category": "ELEVATED",
      "reason": "The link uses a raw IP address or look-alike letters instead of a normal web address.",
      "playbook": "phishing-link",
      "fp_limit": 0.02,
      "all": [{"any": [{"feature": "url_ip"}, {"feature": "url_punycode"}]}]
    },
    {
      "id": "SHORT_LINK_WITH_LURE",
      "category": "ELEVATED",
      "reason": "A shortened link hides where it goes, and the message pushes urgency, a prize, a parcel or your account.",
      "playbook": "phishing-link",
      "fp_limit": 0.02,
      "all": [{"feature": "url_shortener"}, {"any": [{"lex": "urgency"}, {"lex": "account_threat"}, {"lex": "prize"}, {"lex": "bank_word"}, {"lex": "parcel"}, {"lex": "fee"}]}],
      "window": 220
    },
    {
      "id": "SHORT_LINK",
      "category": "CAUTION",
      "reason": "A shortened link hides where it goes. JAGA never opens it.",
      "playbook": "phishing-link",
      "fp_limit": 0.05,
      "all": [{"feature": "url_shortener"}]
    },
    {
      "id": "TRANSFER_TO_ACCOUNT_URGENT",
      "category": "HIGH",
      "reason": "Pushes you to transfer money to an account number quickly.",
      "playbook": "payment-pressure",
      "fp_limit": 0.02,
      "all": [{"lex": "transfer_verb"}, {"feature": "account_number"}, {"lex": "urgency_strong"}],
      "window": 160,
      "none_near": [{"lex": "negation", "before": 60}, {"lex": "negation_post", "after": 20}]
    },
    {
      "id": "FAMILY_NEW_NUMBER_MONEY",
      "category": "HIGH",
      "reason": "Someone says they have a new number and asks for money. Call the person on their old, saved number first.",
      "playbook": "family-emergency-from-a-new-number",
      "fp_limit": 0.02,
      "all": [{"lex": "new_number"}, {"any": [{"lex": "money_need"}, {"lex": "transfer_verb"}]}],
      "window": 240
    },
    {
      "id": "NEW_NUMBER",
      "category": "CAUTION",
      "reason": "Someone says they have a new number. Check with them on their old number.",
      "playbook": "family-emergency-from-a-new-number",
      "fp_limit": 0.05,
      "all": [{"lex": "new_number"}]
    },
    {
      "id": "PRIZE_WITH_FEE_OR_LINK",
      "category": "ELEVATED",
      "reason": "Says you won something but wants a fee, a payment or a click first.",
      "playbook": "prize-scam",
      "fp_limit": 0.02,
      "all": [{"lex": "prize"}, {"any": [{"lex": "fee"}, {"lex": "transfer_verb"}, {"feature": "url"}]}],
      "window": 220
    },
    {
      "id": "PARCEL_FEE_LINK",
      "category": "ELEVATED",
      "reason": "Says a parcel is waiting and asks for a fee through a link.",
      "playbook": "parcel-scam",
      "fp_limit": 0.02,
      "all": [{"lex": "parcel"}, {"lex": "fee"}, {"feature": "url"}],
      "window": 220
    },
    {
      "id": "JOB_LURE",
      "category": "ELEVATED",
      "reason": "Offers easy part-time pay and asks you to make contact. A common task-scam opening.",
      "playbook": "job-task-scam",
      "fp_limit": 0.02,
      "all": [{"lex": "job"}, {"any": [{"feature": "amount"}, {"feature": "phone_mobile"}, {"feature": "url"}, {"lex": "callback"}]}],
      "window": 220
    },
    {
      "id": "GUARANTEED_RETURN",
      "category": "ELEVATED",
      "reason": "Promises guaranteed or risk-free returns. Real investments never do.",
      "playbook": "investment-scam",
      "fp_limit": 0.02,
      "all": [{"lex": "guaranteed_return"}]
    },
    {
      "id": "OFFICIAL_ON_MOBILE_NUMBER",
      "category": "ELEVATED",
      "reason": "Claims to be a bank or agency but gives a personal mobile number to call.",
      "playbook": "callback-scam",
      "fp_limit": 0.02,
      "all": [{"any": [{"lex": "authority"}, {"lex": "bank_word"}]}, {"lex": "callback"}, {"feature": "phone_mobile"}],
      "window": 200
    },
    {
      "id": "FAKE_JAGA_LABEL",
      "category": "ELEVATED",
      "reason": "The message contains a tag that pretends to come from JAGA. JAGA never adds text to your messages; its own notes appear outside the message.",
      "playbook": "authority-impersonation",
      "fp_limit": 0.02,
      "all": [{"feature": "fake_jaga_label"}]
    },
    {
      "id": "CREDENTIAL_REQUEST",
      "category": "HIGH",
      "reason": "Asks for your PIN, card number, password or banking login. No bank or official ever asks for these by message.",
      "playbook": "bank-phishing",
      "fp_limit": 0.02,
      "all": [{"lex": "ask_verb"}, {"lex": "credential"}],
      "window": 50,
      "none_near": [{"lex": "negation", "before": 60}, {"lex": "negation_post", "after": 20}]
    },
    {
      "id": "GIFT_CARD_CODES",
      "category": "HIGH",
      "reason": "Asks you to buy top-up or gift cards and send the codes. Once sent, the money cannot be traced or returned.",
      "playbook": "payment-pressure",
      "fp_limit": 0.02,
      "all": [{"lex": "gift_card"}, {"any": [{"lex": "share_verb"}, {"lex": "money_need"}, {"lex": "transfer_verb"}]}],
      "window": 160
    },
    {
      "id": "THREAT_WITH_PAYMENT",
      "category": "ELEVATED",
      "reason": "Threatens arrest, charges or a case and asks you to pay or settle. Real cases are never settled by a message.",
      "playbook": "authority-impersonation",
      "fp_limit": 0.02,
      "all": [{"lex": "legal_threat"}, {"any": [{"lex": "transfer_verb"}, {"lex": "fee"}, {"lex": "pay_demand"}]}],
      "window": 200,
      "none_near": [{"lex": "negation", "before": 60}, {"lex": "negation_post", "after": 20}]
    },
    {
      "id": "EMOTIONAL_MONEY_PLEA",
      "category": "ELEVATED",
      "reason": "An emotional plea for money in a hurry. Call the person on a number you already know before you send anything.",
      "playbook": "family-emergency-from-a-new-number",
      "fp_limit": 0.02,
      "all": [{"lex": "plea"}, {"any": [{"lex": "money_need"}, {"lex": "transfer_verb"}]}],
      "window": 200
    },
    {
      "id": "HELD_ITEM_FEE",
      "category": "ELEVATED",
      "reason": "Says a parcel or gift is held and asks for a fee to release it.",
      "playbook": "parcel-scam",
      "fp_limit": 0.02,
      "all": [{"lex": "parcel"}, {"lex": "held"}, {"lex": "fee"}],
      "window": 200
    },
    {
      "id": "FEE_TO_RELEASE",
      "category": "ELEVATED",
      "reason": "Asks for a fee before releasing a loan, prize or payout. Real ones take fees from the amount, not upfront.",
      "playbook": "prize-scam",
      "fp_limit": 0.02,
      "all": [{"lex": "fee"}, {"lex": "release_money"}],
      "window": 120
    },
    {
      "id": "MULE_RECRUIT",
      "category": "ELEVATED",
      "reason": "Asks to use your bank account to receive money for others. This makes you a money mule, which is a crime.",
      "playbook": "job-task-scam",
      "fp_limit": 0.02,
      "all": [{"lex": "mule"}]
    },
    {
      "id": "INVESTMENT_PUSH",
      "category": "ELEVATED",
      "reason": "Pushes a trading or investment group and asks you to deposit quickly.",
      "playbook": "investment-scam",
      "fp_limit": 0.02,
      "all": [{"lex": "investment"}, {"any": [{"lex": "transfer_verb"}, {"lex": "urgency"}]}],
      "window": 200
    },
    {
      "id": "PRIZE_WITH_DETAILS",
      "category": "ELEVATED",
      "reason": "Says you won or qualify for money and asks for your bank or personal details.",
      "playbook": "prize-scam",
      "fp_limit": 0.02,
      "all": [{"lex": "prize"}, {"any": [{"lex": "credential"}, {"lex": "personal_details"}]}],
      "window": 200
    },
    {
      "id": "FAKE_TECH_SUPPORT",
      "category": "ELEVATED",
      "reason": "Says your phone has a virus and asks you to install an app. Real support never does this by message.",
      "playbook": "malicious-app",
      "fp_limit": 0.02,
      "all": [{"lex": "tech_support"}, {"lex": "install_lure"}],
      "window": 200
    }
  ],
  "detectors": {
    "shorteners": ["bit.ly", "bitly.com", "tinyurl.com", "t.co", "goo.gl", "s.id", "cutt.ly", "is.gd", "rb.gy", "shorturl.at", "tiny.cc", "ow.ly", "rebrand.ly", "t.ly", "v.gd", "shorturl.asia", "short.gy", "u.to"],
    "url_tlds": ["com", "my", "net", "org", "info", "xyz", "top", "link", "site", "online", "app", "cc", "io", "co", "ly", "gl", "me", "shop", "vip", "club", "id", "at", "gd", "to", "in", "sg", "biz", "live", "click", "icu", "buzz", "tk", "ml", "ga", "cf", "gq", "asia", "gy", "cn", "hk"],
    "otp_keywords": ["otp", "tac", "code", "kod", "pin", "验证码", "驗證碼"],
    "sms_speak": {
      "pls": "please", "plz": "please", "pleaz": "please", "u": "you", "ur": "your", "tq": "thank you", "ty": "thank you",
      "msg": "message", "acc": "account", "acct": "account", "bnk": "bank", "immed": "immediately", "txt": "text", "nmbr": "number",
      "yg": "yang", "utk": "untuk", "dgn": "dengan", "sy": "saya", "blh": "boleh", "skrg": "sekarang", "cpt": "cepat",
      "sgt": "sangat", "akn": "akan", "dlm": "dalam", "tdk": "tidak", "jgn": "jangan", "kpd": "kepada", "drpd": "daripada", "hrs": "hours"
    }
  }
}
`,y={format:`JAGA-RULES/1`,file:`jaga-rules.json`,version:`0.4.0`,sha256:`d0b54a1ab4daddddb1eb63ee90957402063edbdc9a6cd4e2f11a92d815a442bf`,issued:`2026-12-30`,expires:`2027-06-28`,alg:`ECDSA-P256-SHA256 (DER, base64)`,signature:`MEQCIF+t55LJRfc9jrz4Yf6lhz0hmQV+v6jV95ex7bEBc2rAAiAOZOL5Ez24tBTb/nX6OaFbLdXmsb0SOMtCyiaeoLUEeg==`},b=`-----BEGIN PUBLIC KEY-----\r
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEnEH2ULaiAxySz0ptuvTeQUmL0f1C\r
grTuonZVTzZuL0HZ4O5d+ENcJyw1N3hSMcsaHJkOzjph0bSITFhHgID0tg==\r
-----END PUBLIC KEY-----\r
`,x=e=>Uint8Array.from(atob(e),e=>e.charCodeAt(0)),S=e=>Array.from(new Uint8Array(e),e=>e.toString(16).padStart(2,`0`)).join(``),C=(e,t)=>{let n=e.split(`.`).map(Number),r=t.split(`.`).map(Number);for(let e=0;e<3;e++)if((n[e]??0)!==(r[e]??0))return(n[e]??0)>(r[e]??0);return!1};function w(e){let t=2,n=()=>{if(e[t++]!==2)throw Error(`bad signature`);let n=e[t++],r=e.slice(t,t+n);for(t+=n;r.length>32&&r[0]===0;)r=r.slice(1);let i=new Uint8Array(32);return i.set(r,32-r.length),i};if(e[0]!==48)throw Error(`bad signature`);let r=n(),i=n(),a=new Uint8Array(64);return a.set(r),a.set(i,32),a}async function T(e=v,t=y,n=Date.now()){let r={version:t.version,issued:t.issued,expires:t.expires,expired:Date.parse(t.expires+`T23:59:59Z`)<n};try{if(S(await crypto.subtle.digest(`SHA-256`,new TextEncoder().encode(e.replace(/\r\n/g,`
`))))!==t.sha256)return{...r,ok:!1,error:`the rules file does not match its signature`};if(C(`0.4.0`,t.version))return{...r,ok:!1,error:`an older rule pack than this app accepts`};let n=x(b.replace(/-----[^-]+-----|\s/g,``)),i=await crypto.subtle.importKey(`spki`,n,{name:`ECDSA`,namedCurve:`P-256`},!1,[`verify`]),a=[`JAGA-RULES/1`,t.file,t.version,t.sha256,t.issued,t.expires].join(`
`);return await crypto.subtle.verify({name:`ECDSA`,hash:`SHA-256`},i,w(x(t.signature)),new TextEncoder().encode(a))?{...r,ok:!0}:{...r,ok:!1,error:`the rule pack signature is not valid`}}catch{return{...r,ok:!1,error:`the rule pack could not be checked`}}}var E=2e3,D=12,O=500,k={paste:`Pasted`,share:`Shared to JAGA`,demo:`Demo sample`,voice:`Voice note`},A=864e5,j=[0,7,30,90,365],M=6e5;async function N(){let d=new i(e),h=await T(),v=new Map(e.rules.map(e=>[e.id,e])),y=await p().catch(()=>null),b=y?await m(y).catch(()=>new Map):new Map,x=b.get(`events`)??[],S=b.get(`drills`)??[],C=b.get(`settings`)??{},w=y?await g(y).catch(()=>[]):[],N=C.firstUse??Date.now();C.firstUse||(C={...C,firstUse:N});let F=(e,t)=>{y&&function(e,t,n){return f(e.transaction(`kv`,`readwrite`).objectStore(`kv`).put(n,t))}(y,e,t).catch(()=>void 0)},I=null,L=e.detectors.sms_speak,R=e=>{if(e.ai&&e.ai!==`pending`&&(e.aiNudge!==void 0||e.ai===`off`||e.ai===`other`))return!1;if(C.secondOpinion===!1)return e.ai=`off`,!0;if(!I||!e.masked){let t=e.ai;return e.ai=`pending`,t!==`pending`}let t=e.ruleCategory??e.category,n=c(I.clf,I.cal,I.lid,e.masked,L,t,e.state);return e.ruleCategory=t,e.aiCell=n.cell,l.languages.includes(n.cell)?(e.category=n.final,e.ai=n.final===t?`same`:`raised`,e.aiNudge=n.nudge,!0):(e.ai=`other`,!0)};o().then(e=>{I=e;let t=!1;for(let e of x)t=R(e)||t;t&&(F(`events`,x),q({type:`events`}))}).catch(()=>void 0);let z=()=>{y&&g(y).then(e=>{w=e}).catch(()=>void 0)};F(`settings`,C);let B=()=>j.includes(C.historyDays)?C.historyDays:7,V=()=>{let e=B();if(e<=0)return 0;let t=Date.now()-e*A,n=x.length;return x=x.filter(e=>e.receiveTime>=t),x.length!==n&&F(`events`,x),n-x.length};V(),P(y,z),navigator.serviceWorker?.addEventListener(`message`,e=>{e.data?.type===`netlog`&&z()});let H=(e={})=>JSON.stringify({ok:!0,...e}),U=e=>JSON.stringify({ok:!1,error:e}),W=e=>{let t=v.get(e);return t?{id:e,category:t.category,reason:t.reason,playbook:t.playbook}:{id:e,category:`CAUTION`,reason:e,playbook:``}},G=e=>({masked:e.masked,category:e.category,rules:e.rules.map(W),evidence:e.evidence,signals:e.signals}),K=e=>({id:e.id,app:e.app,receiveTime:e.receiveTime,entryTime:e.entryTime,state:e.state,status:e.status,length:e.length,category:e.category,rules:e.rules,alerted:!1,demo:e.demo}),q=e=>setTimeout(()=>window.jagaNative?.(JSON.stringify(e)),0),J=e=>({mode:`LOCAL_ONLY`,processedOn:`browser`,platform:`web`,rulesVersion:d.spec.version,internetPermission:!0,networkCalls:w.filter(t=>t.at>=e).map(e=>({at:e.at,host:e.host,purpose:`${e.purpose} (${e.path}, by the ${e.by})`,bytesOut:e.bytesOut,bytesIn:e.bytesIn,ok:e.ok})),exports:Array.isArray(C.exports)?C.exports:[],expiry:null,expiryDays:B()}),Y=()=>{let e=C.handoffKey;return typeof e==`string`&&C.handoffConfirmed?t(e):null},X=()=>{let e=C.handoffKey;return typeof e==`string`&&!C.handoffConfirmed&&Date.now()-Number(C.handoffAt??0)<M?t(e):null};return{status:()=>{let t={};for(let e of x)t[`checked_${e.category.toLowerCase()}`]=(t[`checked_${e.category.toLowerCase()}`]??0)+1;return JSON.stringify({platform:`web`,enabled:!0,activationTime:N,access:!1,connected:!1,canAlert:!1,clockChangedAt:null,demoMode:!!C.demoMode,lockScreenText:``,rulesVersion:d.spec.version,rulesPack:h,rulesStatus:e.status??``,internetPermission:!0,apps:[],lastConnect:null,lastDisconnect:null,lastEvent:x[0]?.receiveTime??null,pending:0,held:0,states:{},counters:t,uiLang:C.uiLang===`ms`?`ms`:`en`,options:{threadBuffer:C.threadBuffer===!0,historyDays:B(),screenLang:C.screenLang===`ms`?`ms`:`en`,secondOpinion:C.secondOpinion!==!1},installed:matchMedia(`(display-mode: standalone)`).matches,offlineReady:!!navigator.serviceWorker?.controller})},setApps:()=>U(`not_on_web`),enable:()=>H(),pause:()=>H(),wipe:()=>(x=[],S=[],w=[],C={firstUse:Date.now()},y&&_(y).then(()=>F(`settings`,C)).catch(()=>void 0),q({type:`wiped`}),H()),deleteEvent:e=>{let t=x.length;x=x.filter(t=>t.id!==e);let n=Array.isArray(C.exports)?C.exports:[];return C={...C,exports:n.filter(t=>t.eventId!==e)},F(`events`,x),F(`settings`,C),H({deleted:t-x.length})},deleteHistory:()=>{let e=x.length;return x=[],C={...C,exports:[]},F(`events`,x),F(`settings`,C),H({deleted:e})},setOption:(e,t)=>{if(e===`historyDays`){let e=Number(t);return j.includes(e)?(C={...C,historyDays:e},F(`settings`,C),H({deleted:V()})):U(`bad_value`)}return e===`screenLang`?(C={...C,screenLang:t===`ms`?`ms`:`en`},F(`settings`,C),H()):e===`threadBuffer`?(C={...C,threadBuffer:t===`true`},F(`settings`,C),H()):e===`secondOpinion`?(C={...C,secondOpinion:t!==`false`},F(`settings`,C),H()):U(`unknown_option`)},setDemoMode:e=>(C={...C,demoMode:e},F(`settings`,C),H()),setLanguage:e=>e!==`en`&&e!==`ms`?U(`unsupported`):(C={...C,uiLang:e},F(`settings`,C),H()),open:()=>U(`not_on_web`),requestAlerts:()=>U(`not_on_web`),events:(e,t)=>(V(),JSON.stringify(x.filter(e=>e.demo===t).slice(0,Math.max(1,Math.min(e,500))).map(K))),event:e=>{let t=x.find(t=>t.id===e);return t?JSON.stringify({...K(t),rules:t.rules.map(W),evidence:t.evidence,signals:t.signals,masked:t.masked,features:t.features,display:t.display??null,from:t.from??null,ruleCategory:t.ruleCategory??t.category,ai:t.ai??null,aiCell:t.aiCell??null,aiNudge:t.aiNudge===!0}):U(`not_found`)},receipt:e=>{let t=x.find(t=>t.id===e);if(!t)return U(`not_found`);let n=(Array.isArray(C.exports)?C.exports:[]).filter(t=>t.eventId===e),r=B(),i=t.checkedAt??t.entryTime,a=w.filter(e=>e.at>=i-1e3&&e.at<=i+5e3).length;return JSON.stringify({...J(t.receiveTime),checkedAt:i,checkCalls:a,exports:n,expiry:r>0?t.receiveTime+r*A:null,eventId:t.id,app:t.app,receiveTime:t.receiveTime,state:t.state,category:t.category,demo:t.demo,maskedKept:!0})},receiptOverall:()=>(z(),JSON.stringify({...J(0),since:N})),analyse:e=>h.ok?e.length>E?U(`too_long`):JSON.stringify(G(d.analyse(e))):U(`rules_unverified`),check:(e,t)=>{if(!h.ok)return U(`rules_unverified`);if(!e.trim())return U(`empty`);let n=e.length>E,r=n?e.slice(0,E):e,i=d.analyse(r),a=d.detector.extract(r).display,o=Date.now(),s={id:(x[0]?.id??0)+1,app:k[t]??`Pasted`,receiveTime:o,entryTime:o,checkedAt:o,state:n?`TRUNCATED`:`NEW`,status:`DONE`,length:[...e].length,category:i.category,rules:i.rules,alerted:!1,demo:!!C.demoMode,masked:i.masked,evidence:i.evidence,signals:i.signals,features:i.features,display:a,ruleCategory:i.category};return R(s),x=[s,...x].slice(0,O),F(`events`,x),H({id:s.id})},handoffStatus:()=>{let e=Y()??X();return JSON.stringify({paired:!!Y(),pending:!Y()&&!!X(),pairedAt:C.handoffConfirmed??null,code:e?a(e):null,keyId:e?n(e):null,received:x.filter(e=>e.phoneId!==void 0).length,lostAt:C.handoffLostAt??null,lostWhy:C.handoffLostWhy??null,appSeen:!!C.relatedSeen})},handoffPair:()=>{let e=crypto.getRandomValues(new Uint8Array(32)),{handoffLostAt:t,handoffLostWhy:n,...i}=C;return C={...i,handoffKey:u(e),handoffAt:Date.now(),handoffConfirmed:null},F(`settings`,C),H({code:a(e),link:r(e)})},handoffUnpair:()=>{let{handoffKey:e,handoffAt:t,handoffConfirmed:n,...r}=C;return C=r,F(`settings`,C),H()},handoffLost:e=>{if(e!==`missing`&&e!==`unpaired`)return U(`bad_reason`);if(typeof C.handoffKey!=`string`)return H({cleared:!1});let{handoffKey:t,handoffAt:n,handoffConfirmed:r,...i}=C;return C={...i,handoffLostAt:Date.now(),handoffLostWhy:e},F(`settings`,C),H({cleared:!0})},recordExport:(e,t)=>{let n=Array.isArray(C.exports)?C.exports:[];return C={...C,exports:[...n,{at:Date.now(),eventId:e,kind:String(t).slice(0,20)}].slice(-200)},F(`settings`,C),H()},handoffAppSeen:()=>(C.relatedSeen||(C={...C,relatedSeen:!0},F(`settings`,C)),H()),handoffImport:e=>{if(!h.ok)return U(`rules_unverified`);let t=Y()??X(),n=s(e,t);if(!n.ok)return U(n.error);C.handoffConfirmed||(C={...C,handoffConfirmed:Date.now()},F(`settings`,C));let r=0,i=0,a=0,o=null;for(let e of[...n.events].sort((e,t)=>e.at-t.at)){if(x.some(t=>t.phoneId===e.id&&t.receiveTime===e.at)){i++;continue}let t=d.evaluate({masked:e.masked,features:e.features,spans:e.spans});e.phoneCategory&&e.phoneCategory!==t.category&&a++;let n={id:(x[0]?.id??0)+1,app:`${e.app} · from phone`,receiveTime:e.at,entryTime:e.at,checkedAt:Date.now(),state:`NEW`,status:`DONE`,length:[...e.masked].length,category:t.category,rules:t.rules,alerted:!1,demo:e.app===`Demo`,masked:t.masked,evidence:t.evidence,signals:t.signals,features:t.features,phoneId:e.id,phoneCategory:e.phoneCategory,display:e.display,from:e.from,ruleCategory:t.category};R(n),x=[n,...x].slice(0,O),o=n.id,r++}return r&&F(`events`,x),H({added:r,skipped:i,differ:a,id:r===1?o:null})},drillCanStart:()=>{let e=S.filter(e=>e.started>Date.now()-36e5).length;return JSON.stringify({ok:e<D,startedLastHour:e,limit:D})},drillSave:e=>{let t=JSON.parse(e);for(let e of t.steps??[])typeof e.reply==`string`&&(e.reply=d.detector.extract(e.reply.slice(0,500)).masked);let n={id:(S[0]?.id??0)+1,started:Number(t.started),ended:t.ended?Number(t.ended):null,scenario:String(t.scenario).slice(0,64),lang:String(t.lang).slice(0,8),outcome:t.outcome?String(t.outcome).slice(0,16):null,log:t};return S=[n,...S].slice(0,200),F(`drills`,S),H({id:n.id})},drillSessions:e=>JSON.stringify(S.slice(0,Math.max(1,Math.min(e,100))).map(({id:e,started:t,ended:n,scenario:r,lang:i,outcome:a})=>({id:e,started:t,ended:n,scenario:r,lang:i,outcome:a})))}}function P(e,t){if(!e||typeof PerformanceObserver>`u`)return;let n=new Set,r=r=>{if(!navigator.serviceWorker?.controller)for(let i of r){let r=i.name+i.startTime,a;if(!n.has(r)){n.add(r);try{a=new URL(i.name)}catch{continue}(a.protocol===`http:`||a.protocol===`https:`)&&h(e,{at:Math.round(performance.timeOrigin+i.startTime),host:a.host,path:a.pathname,by:`page`,purpose:i.entryType===`navigation`?`load the app page`:`load an app file`,bytesOut:0,bytesIn:i.transferSize??0,ok:(i.responseStatus??200)<400}).then(t).catch(()=>void 0)}}};for(let e of[`navigation`,`resource`])try{new PerformanceObserver(e=>r(e.getEntries())).observe({type:e,buffered:!0})}catch{}}export{N as browserBridge};