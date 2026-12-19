import type { MenuData } from '../menuData'

/**
 * Demo menu bundled inside the APK so the first launch works with no setup.
 * The restaurant replaces it from Admin or with a menu package.
 * Images are illustrations in /public/demo/images (made by tools/gen-demo-images.mjs).
 */
const img = (slug: string) => `demo/images/${slug}.svg`
const model = (slug: string) => `demo/models/${slug}.glb`

/** Bump when the demo menu changes, so tablets still showing the demo get the new one. */
export const DEMO_VERSION = 3

export const DEMO_MENU: MenuData = {
  restaurant: {
    name: 'The Saffron Table',
    tagline: 'Modern Indian Kitchen',
    logo: 'demo/images/logo.svg',
    primaryColor: '#c8a96a',
    accentColor: '#e2553f',
    currencyCode: 'INR',
    currencySymbol: '₹',
    welcomeTitle: 'Welcome',
    welcomeMessage: 'Tap anywhere to explore our menu in 3D',
    i18n: { hi: { tagline: 'आधुनिक भारतीय रसोई', welcomeTitle: 'स्वागत है', welcomeMessage: 'हमारा 3D मेन्यू देखने के लिए कहीं भी टैप करें' } },
  },
  categories: [
    { id: 'cat-starters', name: 'Starters', description: 'From the tandoor and the tawa', i18n: { hi: { name: 'स्टार्टर्स', description: 'तंदूर और तवे से' } } },
    { id: 'cat-south', name: 'South Indian', description: 'Crisp dosas, fresh off the tawa', i18n: { hi: { name: 'दक्षिण भारतीय', description: 'तवे से ताज़ा कुरकुरे डोसे' } } },
    { id: 'cat-mains', name: 'Main Course', description: 'Slow-cooked curries', i18n: { hi: { name: 'मुख्य व्यंजन', description: 'धीमी आँच पर पकी करी' } } },
    { id: 'cat-breads', name: 'Breads', description: 'Fresh from the clay oven', i18n: { hi: { name: 'रोटियाँ', description: 'तंदूर से ताज़ा' } } },
    { id: 'cat-rice', name: 'Rice & Biryani', description: 'Long-grain basmati', i18n: { hi: { name: 'चावल और बिरयानी', description: 'लंबे दाने वाला बासमती' } } },
    { id: 'cat-desserts', name: 'Desserts', description: 'Something sweet', i18n: { hi: { name: 'मिठाइयाँ', description: 'कुछ मीठा हो जाए' } } },
    { id: 'cat-drinks', name: 'Beverages', description: 'Coolers and chai', i18n: { hi: { name: 'पेय', description: 'ठंडे पेय और चाय' } } },
  ],
  items: [
    {
      id: 'itm-paneer-tikka', categoryId: 'cat-starters', name: 'Paneer Tikka', priceMinor: 32900, diet: 'veg', spiceLevel: 2, prepTimeMin: 20, serves: 2, isBestseller: true,
      shortDesc: 'Chargrilled cottage cheese, peppers, onion',
      description: 'Cubes of fresh paneer marinated overnight in hung curd, Kashmiri chilli and house spices, chargrilled in the tandoor with peppers and onion. Served with mint chutney.',
      images: [img('paneer-tikka')], model: model('paneer-tikka'), modelConfig: { steam: 1 }, ingredients: ['Paneer', 'Hung curd', 'Bell peppers', 'Onion', 'Kashmiri chilli', 'Mint chutney'], allergens: ['milk', 'mustard'],
      i18n: { hi: { name: 'पनीर टिक्का', shortDesc: 'तंदूरी पनीर, शिमला मिर्च, प्याज़', description: 'ताज़े पनीर के टुकड़े, दही और मसालों में रात भर मैरिनेट करके तंदूर में पकाए गए। पुदीने की चटनी के साथ।' } },
    },
    {
      id: 'itm-hara-bhara', categoryId: 'cat-starters', name: 'Hara Bhara Kabab', priceMinor: 26900, diet: 'veg', spiceLevel: 1, prepTimeMin: 15, serves: 2,
      shortDesc: 'Spinach, peas and potato patties',
      description: 'Pan-seared patties of spinach, green peas and potato, flavoured with ginger, green chilli and chaat masala.',
      images: [img('hara-bhara')], model: model('hara-bhara'), modelConfig: { steam: 1 }, ingredients: ['Spinach', 'Green peas', 'Potato', 'Ginger', 'Green chilli'], allergens: [],
      i18n: { hi: { name: 'हरा भरा कबाब', shortDesc: 'पालक, मटर और आलू की टिक्की', description: 'पालक, हरी मटर और आलू की टिक्की, अदरक, हरी मिर्च और चाट मसाले के साथ।' } },
    },
    {
      id: 'itm-chicken-tikka', categoryId: 'cat-starters', name: 'Chicken Tikka', priceMinor: 37900, diet: 'non_veg', spiceLevel: 2, prepTimeMin: 25, serves: 2, isBestseller: true,
      shortDesc: 'Boneless chicken from the tandoor',
      description: 'Boneless chicken thigh in a yoghurt, ginger-garlic and garam masala marinade, roasted in the tandoor and finished with butter.',
      images: [img('chicken-tikka')], model: model('chicken-tikka'), modelConfig: { steam: 1 }, ingredients: ['Chicken thigh', 'Yoghurt', 'Ginger-garlic', 'Garam masala', 'Butter'], allergens: ['milk'],
      i18n: { hi: { name: 'चिकन टिक्का', shortDesc: 'तंदूर से बोनलेस चिकन', description: 'दही, अदरक-लहसुन और गरम मसाले में मैरिनेट बोनलेस चिकन, तंदूर में भुना हुआ।' } },
    },
    {
      id: 'itm-tandoori-prawns', categoryId: 'cat-starters', name: 'Tandoori Prawns', priceMinor: 54900, diet: 'non_veg', spiceLevel: 3, prepTimeMin: 25, serves: 2,
      shortDesc: 'Ajwain-spiced tiger prawns',
      description: 'Tiger prawns marinated with ajwain, chilli and lemon, cooked in the tandoor until smoky.',
      images: [img('tandoori-prawns')], model: model('tandoori-prawns'), modelConfig: { steam: 1 }, ingredients: ['Tiger prawns', 'Ajwain', 'Red chilli', 'Lemon', 'Yoghurt'], allergens: ['crustaceans', 'milk'],
      i18n: { hi: { name: 'तंदूरी झींगे', shortDesc: 'अजवाइन वाले टाइगर झींगे', description: 'अजवाइन, मिर्च और नींबू में मैरिनेट टाइगर झींगे, तंदूर में पकाए गए।' } },
    },
    {
      id: 'itm-masala-dosa', categoryId: 'cat-south', name: 'Masala Dosa', priceMinor: 24900, diet: 'veg', spiceLevel: 1, prepTimeMin: 15, serves: 1, isBestseller: true,
      shortDesc: 'Crisp rice crepe, spiced potato, sambar',
      description: 'A golden, paper-thin crepe of fermented rice and lentil batter, roasted crisp on the tawa and filled with potato masala. Served hot with sambar and fresh coconut and tomato chutneys.',
      images: [img('masala-dosa')], model: model('masala-dosa'), modelConfig: { steam: 2 },
      ingredients: [
        { name: 'Rice & urad batter', i18n: { hi: { name: 'चावल-उड़द का घोल' } } },
        { name: 'Potato masala', i18n: { hi: { name: 'आलू मसाला' } } },
        { name: 'Sambar', i18n: { hi: { name: 'सांबर' } } },
        { name: 'Coconut chutney', i18n: { hi: { name: 'नारियल चटनी' } } },
        { name: 'Ghee', i18n: { hi: { name: 'घी' } } },
      ],
      allergens: ['milk', 'mustard'],
      i18n: { hi: { name: 'मसाला डोसा', shortDesc: 'कुरकुरा डोसा, आलू मसाला, सांबर', description: 'चावल और उड़द के घोल से बना सुनहरा, पतला डोसा, तवे पर कुरकुरा सेंका और आलू मसाले से भरा। गरम सांबर, नारियल और टमाटर की चटनी के साथ।' } },
    },
    {
      id: 'itm-butter-chicken', categoryId: 'cat-mains', name: 'Butter Chicken', priceMinor: 44900, diet: 'non_veg', spiceLevel: 1, prepTimeMin: 25, serves: 2, isBestseller: true,
      shortDesc: 'Tandoori chicken in tomato-butter gravy',
      description: 'Our signature. Tandoori chicken simmered in a velvety tomato, butter and cream gravy with dried fenugreek.',
      images: [img('butter-chicken')], model: model('butter-chicken'), modelConfig: { steam: 2 }, ingredients: ['Chicken', 'Tomato', 'Butter', 'Cream', 'Kasuri methi', 'Cashew'], allergens: ['milk', 'tree_nuts'],
      i18n: { hi: { name: 'बटर चिकन', shortDesc: 'टमाटर-मक्खन ग्रेवी में तंदूरी चिकन', description: 'हमारी खासियत। तंदूरी चिकन, टमाटर, मक्खन और क्रीम की मुलायम ग्रेवी में।' } },
    },
    {
      id: 'itm-dal-makhani', categoryId: 'cat-mains', name: 'Dal Makhani', priceMinor: 32900, diet: 'veg', spiceLevel: 1, prepTimeMin: 15, serves: 2, isBestseller: true,
      shortDesc: 'Black lentils slow-cooked overnight',
      description: 'Whole black lentils and kidney beans cooked for 18 hours over charcoal, finished with butter and cream.',
      images: [img('dal-makhani')], model: model('dal-makhani'), modelConfig: { steam: 2 }, ingredients: ['Black urad', 'Rajma', 'Butter', 'Cream', 'Tomato'], allergens: ['milk'],
      i18n: { hi: { name: 'दाल मखनी', shortDesc: 'रात भर पकी काली दाल', description: 'काली उड़द और राजमा, कोयले पर 18 घंटे पकाई गई, मक्खन और क्रीम के साथ।' } },
    },
    {
      id: 'itm-palak-paneer', categoryId: 'cat-mains', name: 'Palak Paneer', priceMinor: 34900, diet: 'veg', spiceLevel: 1, prepTimeMin: 20, serves: 2,
      shortDesc: 'Cottage cheese in spinach gravy',
      description: 'Fresh paneer in a smooth gravy of blanched spinach, garlic and cumin.',
      images: [img('palak-paneer')], model: model('palak-paneer'), modelConfig: { steam: 1 }, ingredients: ['Spinach', 'Paneer', 'Garlic', 'Cumin', 'Cream'], allergens: ['milk'],
      i18n: { hi: { name: 'पालक पनीर', shortDesc: 'पालक की ग्रेवी में पनीर', description: 'ताज़ा पनीर, पालक, लहसुन और जीरे की मुलायम ग्रेवी में।' } },
    },
    {
      id: 'itm-rogan-josh', categoryId: 'cat-mains', name: 'Rogan Josh', priceMinor: 49900, diet: 'non_veg', spiceLevel: 3, prepTimeMin: 30, serves: 2,
      shortDesc: 'Kashmiri lamb curry',
      description: 'Tender lamb braised with Kashmiri chilli, fennel and dry ginger in the traditional Kashmiri style.',
      images: [img('rogan-josh')], model: model('rogan-josh'), modelConfig: { steam: 2 }, ingredients: ['Lamb', 'Kashmiri chilli', 'Fennel', 'Dry ginger', 'Yoghurt'], allergens: ['milk'],
      i18n: { hi: { name: 'रोगन जोश', shortDesc: 'कश्मीरी मटन करी', description: 'कश्मीरी मिर्च, सौंफ और सोंठ के साथ धीमी आँच पर पका मुलायम मटन।' } },
    },
    {
      id: 'itm-butter-naan', categoryId: 'cat-breads', name: 'Butter Naan', priceMinor: 7900, diet: 'veg', spiceLevel: 0, prepTimeMin: 8, serves: 1,
      shortDesc: 'Leavened bread with butter',
      description: 'Soft leavened bread baked against the tandoor wall and brushed with butter.',
      images: [img('butter-naan')], model: model('butter-naan'), modelConfig: { steam: 1 }, ingredients: ['Refined flour', 'Yoghurt', 'Butter'], allergens: ['gluten', 'milk'],
      i18n: { hi: { name: 'बटर नान', shortDesc: 'मक्खन वाला नान', description: 'तंदूर में सेंका गया मुलायम नान, मक्खन लगाकर।' } },
    },
    {
      id: 'itm-garlic-naan', categoryId: 'cat-breads', name: 'Garlic Naan', priceMinor: 8900, diet: 'veg', spiceLevel: 0, prepTimeMin: 8, serves: 1, isBestseller: true,
      shortDesc: 'Naan with garlic and coriander',
      description: 'Naan topped with chopped garlic and fresh coriander, finished with butter.',
      images: [img('garlic-naan')], model: model('garlic-naan'), modelConfig: { steam: 1 }, ingredients: ['Refined flour', 'Garlic', 'Coriander', 'Butter'], allergens: ['gluten', 'milk'],
      i18n: { hi: { name: 'गार्लिक नान', shortDesc: 'लहसुन और धनिया वाला नान', description: 'कटे लहसुन और हरे धनिये वाला नान, मक्खन के साथ।' } },
    },
    {
      id: 'itm-laccha', categoryId: 'cat-breads', name: 'Laccha Paratha', priceMinor: 8900, diet: 'veg', spiceLevel: 0, prepTimeMin: 10, serves: 1,
      shortDesc: 'Flaky layered whole-wheat bread',
      description: 'Whole-wheat paratha folded into many crisp, flaky layers.',
      images: [img('laccha')], model: model('laccha'), modelConfig: { steam: 1 }, ingredients: ['Whole wheat', 'Ghee'], allergens: ['gluten', 'milk'],
      i18n: { hi: { name: 'लच्छा पराठा', shortDesc: 'परतदार गेहूँ का पराठा', description: 'गेहूँ का पराठा, कई कुरकुरी परतों वाला।' } },
    },
    {
      id: 'itm-chicken-biryani', categoryId: 'cat-rice', name: 'Hyderabadi Chicken Biryani', priceMinor: 42900, diet: 'non_veg', spiceLevel: 2, prepTimeMin: 30, serves: 1, isBestseller: true,
      shortDesc: 'Dum-cooked basmati with chicken',
      description: 'Basmati rice and marinated chicken layered with saffron, fried onion and mint, sealed and slow-cooked on dum. Served with raita.',
      images: [img('chicken-biryani')], model: model('chicken-biryani'), modelConfig: { steam: 3 }, ingredients: ['Basmati rice', 'Chicken', 'Saffron', 'Fried onion', 'Mint', 'Raita'], allergens: ['milk'],
      i18n: { hi: { name: 'हैदराबादी चिकन बिरयानी', shortDesc: 'दम पर पकी चिकन बिरयानी', description: 'बासमती चावल और चिकन, केसर, तले प्याज़ और पुदीने के साथ दम पर पकाए गए। रायते के साथ।' } },
    },
    {
      id: 'itm-veg-biryani', categoryId: 'cat-rice', name: 'Veg Dum Biryani', priceMinor: 33900, diet: 'veg', spiceLevel: 2, prepTimeMin: 25, serves: 1,
      shortDesc: 'Seasonal vegetables and basmati',
      description: 'Seasonal vegetables and basmati rice layered with whole spices and saffron, cooked on dum.',
      images: [img('veg-biryani')], model: model('veg-biryani'), modelConfig: { steam: 2 }, ingredients: ['Basmati rice', 'Seasonal vegetables', 'Saffron', 'Whole spices'], allergens: ['milk'],
      i18n: { hi: { name: 'वेज दम बिरयानी', shortDesc: 'मौसमी सब्ज़ियाँ और बासमती', description: 'मौसमी सब्ज़ियाँ और बासमती चावल, साबुत मसालों और केसर के साथ दम पर पकाए गए।' } },
    },
    {
      id: 'itm-jeera-rice', categoryId: 'cat-rice', name: 'Jeera Rice', priceMinor: 19900, diet: 'vegan', spiceLevel: 0, prepTimeMin: 10, serves: 1,
      shortDesc: 'Basmati tempered with cumin',
      description: 'Steamed basmati tempered with cumin seeds.',
      images: [img('jeera-rice')], model: model('jeera-rice'), modelConfig: { steam: 1 }, ingredients: ['Basmati rice', 'Cumin', 'Oil'], allergens: [],
      i18n: { hi: { name: 'जीरा राइस', shortDesc: 'जीरे के तड़के वाला बासमती', description: 'जीरे के तड़के वाला उबला बासमती चावल।' } },
    },
    {
      id: 'itm-gulab-jamun', categoryId: 'cat-desserts', name: 'Gulab Jamun', priceMinor: 14900, diet: 'veg', spiceLevel: 0, prepTimeMin: 5, serves: 1, isBestseller: true,
      shortDesc: 'Warm milk dumplings in syrup',
      description: 'Two warm khoya dumplings soaked in cardamom and rose syrup.',
      images: [img('gulab-jamun')], model: model('gulab-jamun'), modelConfig: { steam: 1 }, ingredients: ['Khoya', 'Sugar', 'Cardamom', 'Rose water'], allergens: ['milk', 'gluten'],
      i18n: { hi: { name: 'गुलाब जामुन', shortDesc: 'चाशनी में गरम गुलाब जामुन', description: 'इलायची और गुलाब की चाशनी में डूबे दो गरम खोये के जामुन।' } },
    },
    {
      id: 'itm-rasmalai', categoryId: 'cat-desserts', name: 'Rasmalai', priceMinor: 16900, diet: 'veg', spiceLevel: 0, prepTimeMin: 5, serves: 1,
      shortDesc: 'Cottage cheese discs in saffron milk',
      description: 'Soft chhena discs in chilled saffron and cardamom milk, topped with pistachio.',
      images: [img('rasmalai')], model: model('rasmalai'), modelConfig: { steam: 0 }, ingredients: ['Chhena', 'Milk', 'Saffron', 'Pistachio'], allergens: ['milk', 'tree_nuts'],
      i18n: { hi: { name: 'रसमलाई', shortDesc: 'केसर वाले दूध में छेना', description: 'ठंडे केसर-इलायची वाले दूध में मुलायम छेने की टिकिया, पिस्ते के साथ।' } },
    },
    {
      id: 'itm-kulfi', categoryId: 'cat-desserts', name: 'Kulfi Falooda', priceMinor: 18900, diet: 'veg', spiceLevel: 0, prepTimeMin: 5, serves: 1,
      shortDesc: 'Malai kulfi with falooda and rose',
      description: 'Traditional malai kulfi with falooda noodles, basil seeds and rose syrup.',
      images: [img('kulfi')], model: model('kulfi'), modelConfig: { steam: 0 }, ingredients: ['Malai kulfi', 'Falooda', 'Basil seeds', 'Rose syrup'], allergens: ['milk', 'tree_nuts'],
      i18n: { hi: { name: 'कुल्फ़ी फ़ालूदा', shortDesc: 'मलाई कुल्फ़ी, फ़ालूदा और गुलाब', description: 'मलाई कुल्फ़ी, फ़ालूदा, सब्ज़ा और गुलाब शरबत के साथ।' } },
    },
    {
      id: 'itm-mango-lassi', categoryId: 'cat-drinks', name: 'Mango Lassi', priceMinor: 12900, diet: 'veg', spiceLevel: 0, prepTimeMin: 5, serves: 1, isBestseller: true,
      shortDesc: 'Alphonso mango and yoghurt',
      description: 'Chilled yoghurt blended with Alphonso mango pulp and a pinch of cardamom.',
      images: [img('mango-lassi')], model: model('mango-lassi'), modelConfig: { steam: 0 }, ingredients: ['Yoghurt', 'Alphonso mango', 'Cardamom'], allergens: ['milk'],
      i18n: { hi: { name: 'मैंगो लस्सी', shortDesc: 'अल्फ़ांसो आम और दही', description: 'ठंडा दही, अल्फ़ांसो आम के गूदे और इलायची के साथ।' } },
    },
    {
      id: 'itm-masala-chai', categoryId: 'cat-drinks', name: 'Masala Chai', priceMinor: 6900, diet: 'veg', spiceLevel: 0, prepTimeMin: 5, serves: 1,
      shortDesc: 'Spiced milk tea',
      description: 'Assam tea brewed with milk, ginger, cardamom and cinnamon.',
      images: [img('masala-chai')], model: model('masala-chai'), modelConfig: { steam: 2 }, ingredients: ['Assam tea', 'Milk', 'Ginger', 'Cardamom', 'Cinnamon'], allergens: ['milk'],
      i18n: { hi: { name: 'मसाला चाय', shortDesc: 'मसालेदार दूध वाली चाय', description: 'असम चाय, दूध, अदरक, इलायची और दालचीनी के साथ।' } },
    },
    {
      id: 'itm-lime-soda', categoryId: 'cat-drinks', name: 'Fresh Lime Soda', priceMinor: 9900, diet: 'vegan', spiceLevel: 0, prepTimeMin: 3, serves: 1,
      shortDesc: 'Sweet, salted or mixed',
      description: 'Fresh lime with chilled soda, served sweet, salted or mixed.',
      images: [img('lime-soda')], model: model('lime-soda'), modelConfig: { steam: 0 }, ingredients: ['Lime', 'Soda', 'Sugar', 'Black salt'], allergens: [],
      i18n: { hi: { name: 'फ्रेश लाइम सोडा', shortDesc: 'मीठा, नमकीन या मिक्स', description: 'ताज़ा नींबू और ठंडा सोडा, मीठा, नमकीन या मिक्स।' } },
    },
  ],
}
