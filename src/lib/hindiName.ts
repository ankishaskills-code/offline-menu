/*
 * English dish names written in Hindi letters, the way Indian menus print them:
 * "Butter Chicken" → "बटर चिकन" (not a translation such as "मक्खन मुर्गा").
 *
 * 1. Common menu words come from a word list (spelling checked by hand).
 * 2. Other words are spelled by sound ("Rajeev" → "राजीव").
 * Runs in the browser, free and offline. The owner can always correct the result.
 */

/* prettier-ignore */
const WORDS: Record<string, string> = {
  // Paneer, veg, dal
  paneer: 'पनीर', panir: 'पनीर', tikka: 'टिक्का', tika: 'टिक्का', masala: 'मसाला', butter: 'बटर', makhani: 'मखनी', makhanwala: 'मखनवाला',
  kadai: 'कड़ाही', kadhai: 'कड़ाही', karahi: 'कड़ाही', kadhi: 'कढ़ी', palak: 'पालक', saag: 'साग', sarson: 'सरसों', da: 'दा', ka: 'का', ki: 'की', ke: 'के',
  shahi: 'शाही', malai: 'मलाई', kofta: 'कोफ्ता', matar: 'मटर', mutter: 'मटर', mushroom: 'मशरूम', aloo: 'आलू', alu: 'आलू', gobi: 'गोभी', gobhi: 'गोभी',
  bhindi: 'भिंडी', baingan: 'बैंगन', bharta: 'भर्ता', jeera: 'जीरा', jeeera: 'जीरा', dum: 'दम', mix: 'मिक्स', mixed: 'मिक्स्ड', veg: 'वेज', vegetable: 'वेजिटेबल', vegetables: 'वेजिटेबल्स',
  dal: 'दाल', daal: 'दाल', tadka: 'तड़का', tarka: 'तड़का', fry: 'फ्राई', fried: 'फ्राइड', rajma: 'राजमा', chole: 'छोले', chhole: 'छोले', chana: 'चना', channa: 'चना',
  bhature: 'भटूरे', bhatura: 'भटूरा', kulche: 'कुलचे', kulcha: 'कुलचा', amritsari: 'अमृतसरी', pindi: 'पिंडी', lobia: 'लोबिया', kaju: 'काजू', curry: 'करी', kari: 'करी',
  handi: 'हांडी', lababdar: 'लबाबदार', pasanda: 'पसंदा', korma: 'कोरमा', kurma: 'कोरमा', navratan: 'नवरत्न', jalfrezi: 'जलफ्रेज़ी', methi: 'मेथी', bhurji: 'भुर्जी',
  chilli: 'चिली', chili: 'चिली', chilly: 'चिली', soya: 'सोया', chaap: 'चाप', chap: 'चाप', malai_chaap: 'मलाई चाप', afghani: 'अफ़गानी', achari: 'अचारी', hariyali: 'हरियाली',
  tandoori: 'तंदूरी', tandoor: 'तंदूर', seekh: 'सीख', sheekh: 'सीख', kebab: 'कबाब', kabab: 'कबाब', kabob: 'कबाब', reshmi: 'रेशमी', galouti: 'गलौटी', shami: 'शामी',
  hara: 'हरा', bhara: 'भरा', dahi: 'दही', ke_: 'के', corn: 'कॉर्न', baby: 'बेबी', crispy: 'क्रिस्पी', honey: 'हनी', garlic: 'गार्लिक', lemon: 'लेमन',
  // Non-veg
  chicken: 'चिकन', mutton: 'मटन', fish: 'फिश', prawn: 'प्रॉन', prawns: 'प्रॉन्स', egg: 'एग', eggs: 'एग्स', anda: 'अंडा', keema: 'कीमा', kheema: 'कीमा',
  rogan: 'रोगन', josh: 'जोश', nihari: 'निहारी', laal: 'लाल', lal: 'लाल', maas: 'मास', tangdi: 'टंगड़ी', leg: 'लेग', piece: 'पीस', pieces: 'पीस', wings: 'विंग्स',
  lollipop: 'लॉलीपॉप', omelette: 'ऑमलेट', omelet: 'ऑमलेट', boiled: 'बॉयल्ड', bhuna: 'भुना', bhuni: 'भुनी', changezi: 'चंगेज़ी', mughlai: 'मुगलई', murg: 'मुर्ग',
  gosht: 'गोश्त', tawa: 'तवा', tava: 'तवा', amritsari_fish: 'अमृतसरी फिश', pomfret: 'पॉम्फ्रेट', surmai: 'सुरमई', bombil: 'बोम्बिल',
  // Breads, rice
  roti: 'रोटी', tandoori_roti: 'तंदूरी रोटी', naan: 'नान', nan: 'नान', paratha: 'पराठा', parantha: 'पराठा', prantha: 'पराठा', lachha: 'लच्छा', laccha: 'लच्छा',
  missi: 'मिस्सी', rumali: 'रुमाली', puri: 'पूरी', poori: 'पूरी', chapati: 'चपाती', phulka: 'फुलका', bhatoora: 'भटूरा', stuffed: 'स्टफ्ड', plain: 'प्लेन', kulchas: 'कुलचे',
  rice: 'राइस', chawal: 'चावल', biryani: 'बिरयानी', biriyani: 'बिरयानी', pulao: 'पुलाव', pulav: 'पुलाव', khichdi: 'खिचड़ी', khichri: 'खिचड़ी', steamed: 'स्टीम्ड',
  hyderabadi: 'हैदराबादी', lucknowi: 'लखनवी', kolkata: 'कोलकाता', dum_biryani: 'दम बिरयानी', curd: 'कर्ड', raita: 'रायता', boondi: 'बूंदी', salad: 'सलाद', papad: 'पापड़',
  pickle: 'पिकल', achaar: 'अचार', achar: 'अचार', onion: 'अनियन', green: 'ग्रीन', thali: 'थाली', combo: 'कॉम्बो', meal: 'मील', meals: 'मील्स', special: 'स्पेशल',
  deluxe: 'डीलक्स', mini: 'मिनी', family: 'फैमिली', pack: 'पैक', full: 'फुल', half: 'हाफ', quarter: 'क्वार्टर', small: 'स्मॉल', medium: 'मीडियम', large: 'लार्ज',
  regular: 'रेगुलर', single: 'सिंगल', double: 'डबल', jumbo: 'जंबो', extra: 'एक्स्ट्रा', cheese: 'चीज़', with: 'विद', and: 'एंड', in: 'इन', of: 'ऑफ', the: 'द',
  // South Indian
  dosa: 'डोसा', dosai: 'डोसा', masala_dosa: 'मसाला डोसा', rava: 'रवा', rawa: 'रवा', onion_rava: 'अनियन रवा', mysore: 'मैसूर', idli: 'इडली', idly: 'इडली', vada: 'वड़ा', wada: 'वड़ा',
  medu: 'मेदु', sambar: 'सांभर', sambhar: 'सांभर', uttapam: 'उत्तपम', uthappam: 'उत्तपम', upma: 'उपमा', chutney: 'चटनी', coconut: 'कोकोनट', appam: 'अप्पम', rasam: 'रसम',
  pongal: 'पोंगल', podi: 'पोडी', ghee: 'घी', paper: 'पेपर', set: 'सेट', filter: 'फ़िल्टर',
  // Chinese / continental / fast food
  chowmein: 'चाउमीन', chowmin: 'चाउमीन', chaumin: 'चाउमीन', noodles: 'नूडल्स', noodle: 'नूडल', hakka: 'हक्का', manchurian: 'मंचूरियन', schezwan: 'शेज़वान', szechuan: 'शेज़वान',
  sezwan: 'शेज़वान', momos: 'मोमोज़', momo: 'मोमो', spring: 'स्प्रिंग', roll: 'रोल', rolls: 'रोल्स', manchow: 'मनचाउ', hot: 'हॉट', sour: 'सॉर', soup: 'सूप', soups: 'सूप',
  sweet: 'स्वीट', corn_soup: 'कॉर्न सूप', gravy: 'ग्रेवी', dry: 'ड्राई', chopsuey: 'चॉप्सी', american: 'अमेरिकन', triple: 'ट्रिपल', singapore: 'सिंगापुर', fried_rice: 'फ्राइड राइस',
  dimsum: 'डिमसम', steam: 'स्टीम', pan: 'पैन', kurkure: 'कुरकुरे', tandoori_momos: 'तंदूरी मोमोज़', pizza: 'पिज़्ज़ा', burger: 'बर्गर', sandwich: 'सैंडविच',
  pasta: 'पास्ता', red: 'रेड', white: 'व्हाइट', sauce: 'सॉस', penne: 'पेने', margherita: 'मार्गरिटा', farmhouse: 'फार्महाउस', grilled: 'ग्रिल्ड', grill: 'ग्रिल',
  club: 'क्लब', toast: 'टोस्ट', french: 'फ्रेंच', fries: 'फ्राइज़', finger: 'फिंगर', fingers: 'फिंगर्स', nuggets: 'नगेट्स', wrap: 'रैप', frankie: 'फ्रैंकी', kathi: 'काठी',
  maggi: 'मैगी', pav: 'पाव', bhaji: 'भाजी', pav_bhaji: 'पाव भाजी', vada_pav: 'वड़ा पाव', misal: 'मिसल', burji: 'भुर्जी', peri: 'पेरी', periperi: 'पेरी पेरी', loaded: 'लोडेड',
  mayo: 'मेयो', mayonnaise: 'मेयोनेज़', ketchup: 'केचप', spicy: 'स्पाइसी', classic: 'क्लासिक', crunchy: 'क्रंची', chef: 'शेफ़', house: 'हाउस',
  // Snacks, chaat
  samosa: 'समोसा', samose: 'समोसे', kachori: 'कचौरी', pakora: 'पकौड़ा', pakoda: 'पकौड़ा', pakore: 'पकौड़े', pakode: 'पकौड़े', bhajia: 'भजिया', chaat: 'चाट', chat: 'चाट',
  papdi: 'पापड़ी', pani: 'पानी', golgappe: 'गोलगप्पे', golgappa: 'गोलगप्पा', panipuri: 'पानीपूरी', bhel: 'भेल', sev: 'सेव', aloo_tikki: 'आलू टिक्की', tikki: 'टिक्की',
  dabeli: 'दाबेली', dhokla: 'ढोकला', khandvi: 'खांडवी', fafda: 'फाफड़ा', poha: 'पोहा', jalebi: 'जलेबी', cutlet: 'कटलेट', nachos: 'नाचोज़', peanut: 'पीनट', namkeen: 'नमकीन',
  // Sweets
  gulab: 'गुलाब', jamun: 'जामुन', rasgulla: 'रसगुल्ला', rasmalai: 'रसमलाई', ras: 'रस', kheer: 'खीर', halwa: 'हलवा', gajar: 'गाजर', moong: 'मूंग', suji: 'सूजी', sooji: 'सूजी',
  kulfi: 'कुल्फ़ी', falooda: 'फ़ालूदा', faluda: 'फ़ालूदा', rabri: 'रबड़ी', rabdi: 'रबड़ी', phirni: 'फिरनी', firni: 'फिरनी', barfi: 'बर्फ़ी', burfi: 'बर्फ़ी', ladoo: 'लड्डू', laddu: 'लड्डू',
  peda: 'पेड़ा', sandesh: 'संदेश', malpua: 'मालपुआ', imarti: 'इमरती', shrikhand: 'श्रीखंड', payasam: 'पायसम', brownie: 'ब्राउनी', cake: 'केक', pastry: 'पेस्ट्री',
  ice: 'आइस', cream: 'क्रीम', icecream: 'आइसक्रीम', sundae: 'संडे', vanilla: 'वनीला', chocolate: 'चॉकलेट', strawberry: 'स्ट्रॉबेरी', butterscotch: 'बटरस्कॉच', mango: 'मैंगो',
  pista: 'पिस्ता', kesar: 'केसर', badam: 'बादाम', dry_fruit: 'ड्राई फ्रूट', fruit: 'फ्रूट', fruits: 'फ्रूट्स', custard: 'कस्टर्ड', sizzler: 'सिज़लर', sizzling: 'सिज़लिंग',
  // Drinks
  lassi: 'लस्सी', chaas: 'छाछ', chhach: 'छाछ', chach: 'छाछ', buttermilk: 'बटरमिल्क', tea: 'टी', chai: 'चाय', adrak: 'अदरक', elaichi: 'इलायची', coffee: 'कॉफ़ी', cold: 'कोल्ड',
  filter_coffee: 'फ़िल्टर कॉफ़ी', milk: 'मिल्क', doodh: 'दूध', shake: 'शेक', milkshake: 'मिल्कशेक', shakes: 'शेक्स', juice: 'जूस', fresh: 'फ्रेश', lime: 'लाइम', soda: 'सोडा',
  nimbu: 'नींबू', shikanji: 'शिकंजी', jaljeera: 'जलजीरा', water: 'वॉटर', mineral: 'मिनरल', bottle: 'बोतल', drink: 'ड्रिंक', drinks: 'ड्रिंक्स', mocktail: 'मॉकटेल',
  mojito: 'मोजितो', mint: 'मिंट', blue: 'ब्लू', lagoon: 'लैगून', virgin: 'वर्जिन', orange: 'ऑरेंज', pineapple: 'पाइनएप्पल', watermelon: 'वॉटरमेलन', banana: 'बनाना',
  oreo: 'ओरियो', kitkat: 'किटकैट', thandai: 'ठंडाई', masala_chai: 'मसाला चाय', sweet_lassi: 'स्वीट लस्सी', salted: 'सॉल्टेड', namak: 'नमक', meetha: 'मीठा', meethi: 'मीठी',
  // Menu sections
  starters: 'स्टार्टर्स', starter: 'स्टार्टर', appetizers: 'एपेटाइज़र्स', main: 'मेन', course: 'कोर्स', mains: 'मेन कोर्स', desserts: 'डेज़र्ट्स', dessert: 'डेज़र्ट',
  beverages: 'बेवरेजेस', beverage: 'बेवरेज', breads: 'ब्रेड्स', bread: 'ब्रेड', indian: 'इंडियन', south: 'साउथ', north: 'नॉर्थ', chinese: 'चाइनीज़', continental: 'कॉन्टिनेंटल',
  italian: 'इटैलियन', snacks: 'स्नैक्स', snack: 'स्नैक', sides: 'साइड्स', side: 'साइड', dish: 'डिश', dishes: 'डिशेज़', today: 'टुडे', breakfast: 'ब्रेकफ़ास्ट',
  // Places, names, regional food, cold drinks
  ji: 'जी', dhaba: 'ढाबा', bhojanalaya: 'भोजनालय', bhojan: 'भोजन', restaurant: 'रेस्टोरेंट', cafe: 'कैफ़े', kitchen: 'किचन', corner: 'कॉर्नर', point: 'पॉइंट',
  darbar: 'दरबार', mahal: 'महल', moti: 'मोती', raja: 'राजा', rani: 'रानी', maharaja: 'महाराजा', royal: 'रॉयल', nawabi: 'नवाबी', awadhi: 'अवधी', kashmiri: 'कश्मीरी',
  punjabi: 'पंजाबी', rajasthani: 'राजस्थानी', gujarati: 'गुजराती', bengali: 'बंगाली', kathiyawadi: 'काठियावाड़ी', banarasi: 'बनारसी', bihari: 'बिहारी', desi: 'देसी',
  paan: 'पान', pan_masala: 'पान मसाला', litti: 'लिट्टी', chokha: 'चोखा', baati: 'बाटी', bati: 'बाटी', churma: 'चूरमा', gatte: 'गट्टे', ker: 'केर', sangri: 'सांगरी',
  thepla: 'थेपला', undhiyu: 'उंधियू', handvo: 'हांडवो', khakhra: 'खाखरा', mathri: 'मठरी', bun: 'बन', maska: 'मस्का', sabzi: 'सब्ज़ी', sabji: 'सब्ज़ी', subzi: 'सब्ज़ी',
  kofte: 'कोफ्ते', besan: 'बेसन', pyaz: 'प्याज़', pyaaz: 'प्याज़', kanda: 'कांदा', tamatar: 'टमाटर', mirchi: 'मिर्ची', mirch: 'मिर्च', hari: 'हरी', dhaniya: 'धनिया',
  pudina: 'पुदीना', nariyal: 'नारियल', imli: 'इमली', gud: 'गुड़', makki: 'मक्की', bajra: 'बाजरा', jowar: 'ज्वार', ragi: 'रागी', dalia: 'दलिया', sattu: 'सत्तू',
  potato: 'पोटैटो', potatoes: 'पोटैटो', tomato: 'टोमैटो', tomatoes: 'टोमैटो', capsicum: 'कैप्सिकम', carrot: 'कैरट', peas: 'पीज़', beans: 'बीन्स', spinach: 'स्पिनच',
  coke: 'कोक', cola: 'कोला', coca: 'कोका', pepsi: 'पेप्सी', sprite: 'स्प्राइट', fanta: 'फैंटा', limca: 'लिम्का', thums: 'थम्स', up: 'अप', maaza: 'माज़ा', frooti: 'फ्रूटी',
  mountain: 'माउंटेन', dew: 'ड्यू', redbull: 'रेड बुल', energy: 'एनर्जी', lemonade: 'लेमनेड', iced: 'आइस्ड', latte: 'लाटे', cappuccino: 'कैपुचीनो', espresso: 'एस्प्रेसो',
  hot_chocolate: 'हॉट चॉकलेट', green_tea: 'ग्रीन टी', black: 'ब्लैक', kadak: 'कड़क', cutting: 'कटिंग', kulhad: 'कुल्हड़', kullad: 'कुल्हड़', tandoori_chai: 'तंदूरी चाय',
  lunch: 'लंच', dinner: 'डिनर', sweets: 'स्वीट्स', fast: 'फ़ास्ट', food: 'फ़ूड', tandoor_se: 'तंदूर से', se: 'से', non: 'नॉन', nonveg: 'नॉन-वेज', jain: 'जैन',
}

/* ---------- Spelling by sound (for names not in the list) ---------- */

// Longest first. Each maps to [consonant] or [independent vowel, vowel sign].
const CONS: [string, string][] = [
  ['chh', 'छ'], ['ksh', 'क्ष'], ['shr', 'श्र'], ['tr', 'ट्र'], ['sh', 'श'], ['ch', 'च'], ['th', 'थ'], ['dh', 'ध'], ['bh', 'भ'], ['ph', 'फ'], ['kh', 'ख'], ['gh', 'घ'],
  ['jh', 'झ'], ['ck', 'क'], ['qu', 'क्व'], ['ng', 'ंग'], ['k', 'क'], ['g', 'ग'], ['j', 'ज'], ['t', 'त'], ['d', 'द'], ['n', 'न'], ['p', 'प'], ['b', 'ब'], ['m', 'म'],
  ['y', 'य'], ['r', 'र'], ['l', 'ल'], ['v', 'व'], ['w', 'व'], ['s', 'स'], ['h', 'ह'], ['f', 'फ़'], ['z', 'ज़'], ['q', 'क'], ['x', 'क्स'],
]
const VOWELS: [string, string, string][] = [
  ['aa', 'आ', 'ा'], ['ee', 'ई', 'ी'], ['oo', 'ऊ', 'ू'], ['ai', 'ऐ', 'ै'], ['au', 'औ', 'ौ'], ['ou', 'औ', 'ौ'], ['ea', 'ई', 'ी'], ['ie', 'ई', 'ी'],
  ['a', 'अ', ''], ['i', 'इ', 'ि'], ['u', 'उ', 'ु'], ['e', 'ए', 'े'], ['o', 'ओ', 'ो'],
]
const VIRAMA = '्'

function bySound(word: string): string {
  const w = word.toLowerCase()
  let out = ''
  let afterConsonant = false
  let i = 0
  while (i < w.length) {
    const rest = w.slice(i)
    // "c" sounds like s before e / i / y, otherwise like k
    if (rest[0] === 'c' && !rest.startsWith('ch') && !rest.startsWith('ck')) {
      const soft = /^[eiy]/.test(rest.slice(1))
      out += (afterConsonant ? VIRAMA : '') + (soft ? 'स' : 'क')
      afterConsonant = true
      i++
      continue
    }
    // "y" after a consonant at the end of a word is a vowel: "curry", "Bunny"
    if (rest === 'y' && afterConsonant) {
      out += 'ी'
      afterConsonant = false
      i++
      continue
    }
    const v = VOWELS.find(([en]) => rest.startsWith(en))
    if (v) {
      const [en, full, sign] = v
      // Word-final a / i / u after a consonant are long in Indian names: Rekha, Moti, Babu
      const final = i + en.length === w.length && i > 0
      const long: Record<string, string> = { a: 'ा', i: 'ी', u: 'ू' }
      if (afterConsonant) out += final && long[en] ? long[en] : sign
      else out += full
      afterConsonant = false
      i += en.length
      continue
    }
    // "n" / "m" before another consonant after a vowel: a nasal dot (tandoori → तंदूरी)
    if ((rest[0] === 'n' || rest[0] === 'm') && !afterConsonant && i > 0 && /^[bcdfgjklpqstvz]/.test(rest.slice(1)) && !rest.startsWith('ng')) {
      out += 'ं'
      i++
      continue
    }
    const c = CONS.find(([en]) => rest.startsWith(en))
    if (c) {
      const [en, hi] = c
      // "ng" after a vowel is a nasal + g (Rang → रंग); consonant + consonant joins with ्
      out += hi === 'ंग' ? (afterConsonant ? VIRAMA + 'ङ' : hi) : (afterConsonant ? VIRAMA : '') + hi
      afterConsonant = true
      i += en.length
      continue
    }
    out += w[i] // anything else (digits, ', -) stays
    afterConsonant = false
    i++
  }
  return out
}

const key = (w: string) => w.toLowerCase().replace(/[’']/g, '')

/** "Paneer Butter Masala" → "पनीर बटर मसाला". Empty in, empty out. */
export function toHindiName(english: string): string {
  const parts = english.trim().split(/(\s+|[-/&(),+]+)/)
  const out: string[] = []
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k]
    if (!p || /^(\s+|[-/&(),+]+)$/.test(p) || /^\d+$/.test(p)) {
      out.push(p)
      continue
    }
    // Two-word entries first (e.g. "pav bhaji"), then one word, then by sound
    const next = parts[k + 2]
    const pair = next && /^\s+$/.test(parts[k + 1] ?? '') ? WORDS[`${key(p)}_${key(next)}`] : undefined
    if (pair) {
      out.push(pair)
      k += 2
      continue
    }
    const known = WORDS[key(p)]
    if (known) out.push(known)
    else if (/^[a-z]+$/i.test(p)) out.push(bySound(p))
    else out.push(p) // "7UP", "65", brand names with digits stay as written
  }
  return out.join('').replace(/\s+/g, ' ').trim()
}

/** True when the text is already in Hindi letters (nothing to make). */
export const isHindi = (s: string) => /[\u0900-\u097F]/.test(s)
