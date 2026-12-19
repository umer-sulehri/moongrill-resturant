/**
 * Moon Grill menu, taken from the restaurant's own "Material List" (18 Dec 2026).
 * Every price keeps its original FM code so staff can search by it.
 *
 * - One price:   ["Dish name", "FM-0001", 1190]
 * - Many sizes:  ["Dish name", [["Half", "FM-0001", 500], ["Full", "FM-0002", 900]]]
 *
 * The list does not name pizza and salad sizes (only "XL"), so they are ordered by price.
 */
export type Price = [label: string, code: string, price: number];
export type Dish = [name: string, code: string, price: number] | [name: string, prices: Price[]];

export interface Section {
  name: string;
  station?: string;
  prep?: number;
  /** Buffet style items that only make sense at a table. */
  dineInOnly?: string[];
  dishes: Dish[];
}
export interface Category {
  name: string;
  slug: string;
  image: string | null;
  station: string;
  published?: boolean;
  sections: Section[];
}

const half = (code1: string, p1: number, code2: string, p2: number): Price[] => [
  ["Half", `FM-${code1}`, p1],
  ["Full", `FM-${code2}`, p2],
];
const sizes = (labels: string, ...rows: Array<[string, number]>): Price[] =>
  labels.split(" ").map((label, i) => [label, `FM-${rows[i][0]}`, rows[i][1]]);

const DESI = "Karahi & Desi";
const GRILL = "Grill";
const FAST = "Fast Food";
const SWEET = "Drinks & Desserts";
const MAIN = "Main Kitchen";

export const MENU: Category[] = [
  {
    name: "Deals",
    slug: "deals",
    image: "/images/brand-family-dining.jpg",
    station: MAIN,
    sections: [
      {
        name: "Super Deals",
        dishes: [
          ["Super Deal 1", "FM-0222", 650],
          ["Super Deal 2", "FM-0223", 1450],
          ["Super Deal 3", "FM-0224", 1390],
          ["Super Deal 4", "FM-0225", 2250],
          ["Super Deal 5", "FM-0226", 1950],
          ["Super Deal 6", "FM-0227", 950],
          ["Family Deal", "FM-0382", 6800],
          ["Friends Deal", "FM-0383", 4890],
        ],
      },
      {
        name: "Buffet & Iftar",
        dineInOnly: ["Buffet"],
        dishes: [
          ["Buffet", [["Child", "FM-0451", 1190], ["Full", "FM-0450", 2490]]],
          ["Iftar Platter", [["Single", "FM-0448", 690], ["2 Persons", "FM-0449", 1290]]],
        ],
      },
    ],
  },
  {
    name: "Starters, Soup & Salads",
    slug: "starters-soup-salads",
    image: "/images/dish-fish.jpg",
    station: MAIN,
    sections: [
      {
        name: "Starters",
        station: FAST,
        dishes: [
          ["Finger Fish", "FM-0001", 1190],
          ["Fish Fillet", "FM-0465", 1190],
          ["Honey Chilli Wings", "FM-0003", 790],
          ["Honey Lemon Chicken", "FM-0004", 750],
          ["Lollipop Chicken", "FM-0373", 690],
          ["Dynamite Chicken", "FM-0384", 1050],
          ["Fish Crackers", "FM-0006", 280],
          ["French Fries", "FM-0007", 320],
          ["Masala Fries", "FM-0336", 350],
          ["Loaded Fries", "FM-0310", 650],
          ["Hummus with Pita Bread", "FM-0411", 650],
        ],
      },
      {
        name: "Soup",
        dishes: [
          ["Moon Special Soup", half("0015", 770, "0014", 1290)],
          ["Hot & Sour Soup", half("0017", 600, "0016", 1150)],
          ["Chicken Corn Soup", half("0019", 500, "0018", 1000)],
          ["Chicken Thai Soup", half("0021", 500, "0020", 1000)],
          ["Chicken Vegetable Soup", half("0023", 450, "0022", 850)],
          ["Schezwan Soup", half("0413", 650, "0412", 1150)],
          ["Thai Clear Soup", half("0415", 450, "0414", 850)],
        ],
      },
      {
        name: "Salads",
        dishes: [
          ["Moon Special Mix Platter", [["Medium", "FM-0416", 750], ["Full", "FM-0417", 1300]]],
          ["Moon Special Salad", sizes("Small Medium Large", ["0008", 450], ["0241", 900], ["0242", 1500])],
          ["Russian Salad", sizes("Small Medium Large", ["0009", 400], ["0243", 700], ["0244", 1350])],
          ["Grilled Chicken Salad", "FM-0253", 550],
          ["Fattoush Salad", "FM-0252", 350],
          ["Red Bean Salad", "FM-0334", 350],
          ["Kachumber Salad", "FM-0011", 220],
          ["Fresh Salad", "FM-0010", 180],
          ["Mint Raita", "FM-0012", 130],
        ],
      },
    ],
  },
  {
    name: "BBQ, Shinwari & Fish",
    slug: "bbq-shinwari-fish",
    image: "/images/dish-bbq-platter.jpg",
    station: GRILL,
    sections: [
      {
        name: "BBQ",
        dishes: [
          ["BBQ Platter", [["2 Persons", "FM-0286", 2290], ["4 Persons", "FM-0125", 3890]]],
          ["Turkish Platter", [["2 Persons", "FM-0386", 2350], ["4 Persons", "FM-0385", 4599]]],
          ["Moon Special Boneless Fish", half("0111", 1000, "0112", 1950)],
          ["Malai Boti", half("0236", 550, "0118", 1100)],
          ["Chicken Kabab", half("0237", 420, "0119", 950)],
          ["Chicken Reshmi Kabab", half("0238", 550, "0120", 1050)],
          ["Mutton Kabab", half("0240", 520, "0121", 980)],
          ["Beef Kabab", half("0239", 550, "0122", 1090)],
          ["Tikka Boti", "FM-0116", 950],
          ["Pasha Boti", "FM-0117", 950],
          ["Chicken Shish Tawook Boti", "FM-0407", 990],
          ["Tangri Tikka", "FM-0406", 880],
          ["Fish Tikka", "FM-0123", 1000],
          ["Hi Brown Kabab", "FM-0405", 950],
          ["Turkish Kabab", "FM-0454", 999],
          ["Makhmali Kabab (4 Pieces)", "FM-0447", 1190],
          ["Chicken Leg Piece", "FM-0113", 380],
          ["Chicken Chest Piece", "FM-0114", 380],
        ],
      },
      {
        name: "Shinwari",
        dishes: [
          ["Mutton Shinwari", half("0268", 2250, "0267", 4150)],
          ["Mutton Sulemani", half("0326", 2350, "0325", 3850)],
          ["Mutton Charsi Tikka", half("0290", 1390, "0289", 2590)],
          ["Dumba Sulemani", half("0128", 1790, "0129", 3150)],
          ["Beef Shinwari", half("0292", 1450, "0291", 2490)],
          ["Chicken Shinwari", half("0130", 1190, "0131", 1790)],
        ],
      },
      { name: "Fish", dishes: [["Rahu Fish", half("0264", 1050, "0263", 1950)]] },
    ],
  },
  {
    name: "Karahi & Handi",
    slug: "karahi-handi",
    image: "/images/dish-mutton-karahi.jpg",
    station: DESI,
    sections: [
      {
        name: "Chicken Karahi",
        dishes: [
          ["Moon Special Chicken Karahi", half("0146", 1190, "0147", 1850)],
          ["Chicken Karahi", half("0148", 990, "0149", 1690)],
          ["White Chicken Karahi", half("0156", 1250, "0157", 1950)],
          ["Chicken Hari Mirch Karahi", half("0154", 1190, "0155", 1690)],
          ["Chicken Rajasthani Karahi", half("0398", 1150, "0397", 1750)],
          ["Chicken Achar Gosht", half("0152", 1100, "0153", 1790)],
          ["Desi Murgh Karahi", half("0150", 2250, "0151", 3890)],
          ["Desi Murgh Yakhni", half("0330", 2490, "0329", 4150)],
        ],
      },
      {
        name: "Mutton Karahi",
        dishes: [
          ["Moon Special Mutton Karahi", half("0164", 2250, "0165", 3950)],
          ["Mutton Karahi", half("0168", 2150, "0169", 3850)],
          ["Mutton White Karahi", half("0170", 2150, "0171", 3890)],
          ["Mutton Achar Gosht", half("0166", 2090, "0167", 3790)],
          ["Mutton Handi", "FM-0294", 2750],
          ["Mutton Kabab Masala", "FM-0277", 1200],
        ],
      },
      {
        name: "Beef Karahi",
        dishes: [
          ["Moon Special Beef Karahi", half("0174", 1450, "0175", 2490)],
          ["Beef Karahi", half("0176", 1450, "0177", 2490)],
          ["Beef White Karahi", half("0178", 1550, "0179", 2550)],
          ["Beef Sulemani", half("0424", 1450, "0423", 2490)],
          ["Beef Rajasthani", half("0427", 1190, "0426", 2150)],
          ["Beef Boneless Handi", "FM-0425", 1350],
        ],
      },
      {
        name: "Handi",
        dishes: [
          ["Chicken Handi", "FM-0158", 1200],
          ["Chicken Makhni Handi", "FM-0159", 1150],
          ["Chicken Achari Handi", "FM-0161", 1250],
          ["Patiala Handi", "FM-0273", 1150],
          ["Turkish Handi", "FM-0431", 1390],
          ["Fish Handi", "FM-0331", 1590],
          ["Chicken Ginger", "FM-0162", 1100],
          ["Chicken Jalfrezi", "FM-0163", 1190],
          ["Chicken Kabab Masala", "FM-0333", 1050],
          ["Chicken Bharta", "FM-0453", 1050],
        ],
      },
      {
        name: "Daal & Vegetables",
        dishes: [
          ["Shahi Daal", "FM-0220", 490],
          ["Daal Mash", "FM-0219", 400],
          ["Mix Vegetable", "FM-0221", 400],
        ],
      },
    ],
  },
  {
    name: "Mandi, Biryani & Daig",
    slug: "mandi-biryani-daig",
    image: null,
    station: DESI,
    sections: [
      {
        name: "Moon Special Mandi",
        dishes: [
          ["Dajaj Mandi", "FM-0132", 2850],
          ["Lahm Mandi", "FM-0133", 4800],
          ["Mutton Mandi", [["Regular", "FM-0306", 6000], ["Large", "FM-0297", 13500], ["12 Kg", "FM-0134", 48000]]],
          ["Chicken Saji with Rice", half("0464", 1190, "0456", 2190)],
          ["Extra Rice", "FM-0466", 450],
        ],
      },
      {
        name: "Biryani & Pulao",
        dishes: [
          ["Chicken Biryani", half("0135", 290, "0136", 390)],
          ["Matka Biryani", "FM-0452", 550],
          ["Pulao", half("0388", 300, "0387", 390)],
        ],
      },
      {
        name: "Daig",
        dishes: [
          ["Daig", sizes("10kg 12kg 14kg 15kg", ["0457", 20000], ["0458", 20000], ["0459", 22000], ["0460", 25000])],
        ],
      },
    ],
  },
  {
    name: "Tandoor",
    slug: "tandoor",
    image: null,
    station: DESI,
    sections: [
      {
        name: "Naan, Roti & Paratha",
        dishes: [
          ["Moon Special Naan", "FM-0182", 450],
          ["Chicken Cheese Naan", "FM-0183", 450],
          ["Roghni Naan", "FM-0184", 90],
          ["Garlic Naan", "FM-0185", 100],
          ["Kalonji Naan", "FM-0186", 100],
          ["Sada Naan", "FM-0293", 60],
          ["Tandoori Paratha", "FM-0187", 140],
          ["Achari Paratha", "FM-0188", 140],
          ["Roti", "FM-0190", 20],
          ["Jau Roti", "FM-0332", 60],
          ["Roti (PH)", "FM-0189", 90],
        ],
      },
    ],
  },
  {
    name: "Pizza",
    slug: "pizza",
    image: "/images/dish-pizza.jpg",
    station: FAST,
    sections: [
      {
        name: "Special Pizza",
        dishes: [
          ["Moon Special Pizza", sizes("Small Medium Large XL", ["0056", 750], ["0057", 1500], ["0058", 2100], ["0352", 2790])],
          ["Fire House Pizza", sizes("Small Medium Large XL", ["0389", 720], ["0390", 1320], ["0404", 1800], ["0392", 2550])],
          ["Doner Pizza", sizes("Medium Large XL", ["0257", 1490], ["0258", 1990], ["0356", 2790])],
          ["Mexican Doner Pizza", sizes("Medium Large XL", ["0321", 1490], ["0320", 1990], ["0319", 2790])],
          ["Malai Doner Pizza", sizes("Medium Large XL", ["0348", 1450], ["0347", 2050], ["0349", 2700])],
          ["Double Doner Pizza", sizes("Medium Large XL", ["0393", 1450], ["0395", 2050], ["0396", 2700])],
          ["Double Cheese Pizza", sizes("Medium Large XL", ["0324", 1500], ["0323", 1940], ["0322", 2940])],
          ["Stuffed Crust Pizza", sizes("Medium Large XL", ["0059", 1450], ["0060", 2050], ["0353", 2700])],
          ["Lasagna Pizza", sizes("Medium Large XL", ["0061", 1450], ["0062", 2050], ["0355", 2700])],
          ["Behari Kabab Pizza", sizes("Medium Large XL", ["0063", 1450], ["0064", 2050], ["0343", 2700])],
          ["Donut Pizza", sizes("Medium Large XL", ["0065", 1450], ["0066", 2050], ["0354", 2700])],
          ["Spice Lover Pizza", sizes("Medium XL", ["0309", 1390], ["0357", 2650])],
          ["Thin Crust Pizza", sizes("Medium Large", ["0351", 1250], ["0350", 1690])],
        ],
      },
      {
        name: "Regular Pizza",
        dishes: [
          ["Tikka Pizza", sizes("Small Medium Large XL", ["0067", 700], ["0068", 1300], ["0069", 1750], ["0345", 2400])],
          ["Fajita Pizza", sizes("Small Medium Large XL", ["0070", 700], ["0071", 1350], ["0072", 1800], ["0462", 2450])],
          ["Malai Boti Pizza", sizes("Small Medium Large XL", ["0073", 700], ["0074", 1350], ["0075", 1850], ["0346", 2500])],
          ["American Heat Pizza", sizes("Small Medium Large XL", ["0079", 750], ["0080", 1500], ["0081", 2100], ["0461", 2790])],
          ["Hot & Spicy Pizza", sizes("Small Medium Large", ["0247", 750], ["0248", 1390], ["0249", 1790])],
          ["XL Regular Pizza", "FM-0281", 2390],
        ],
      },
    ],
  },
  {
    name: "Burgers & Fast Food",
    slug: "burgers-fast-food",
    image: "/images/dish-burger.jpg",
    station: FAST,
    sections: [
      {
        name: "Burgers",
        dishes: [
          ["Moon Special Burger", "FM-0246", 650],
          ["Special Beef Burger", "FM-0394", 680],
          ["Fish Burger", "FM-0280", 680],
          ["Steak Burger", "FM-0254", 650],
          ["Grill Burger", "FM-0455", 550],
          ["Tower Burger", "FM-0375", 550],
          ["Classic Jumbo Zinger", "FM-0376", 490],
          ["Double Patty Cheese Burger", "FM-0295", 400],
          ["Zinger Cheese Burger", "FM-0296", 390],
          ["Sizzler Burger", "FM-0041", 390],
          ["Zinger Burger", "FM-0039", 350],
          ["Chicken Cheese Patty Burger", "FM-0043", 350],
          ["Plain Zinger", "FM-0369", 330],
          ["Chicken Patty Burger", "FM-0042", 280],
          ["Plain Patty", "FM-0368", 250],
        ],
      },
      {
        name: "Sandwiches",
        dishes: [
          ["Moon Special Sandwich", "FM-0035", 550],
          ["Pizza Sandwich", "FM-0372", 690],
          ["Club Sandwich", "FM-0037", 650],
          ["Buffalo Sandwich", "FM-0378", 550],
          ["Grilled Chicken Sandwich", "FM-0038", 480],
          ["Cold Sandwich", "FM-0379", 450],
          ["Chicken Sandwich", "FM-0036", 330],
        ],
      },
      {
        name: "Shawarma, Wraps & Paratha Rolls",
        dishes: [
          ["Chicken Shawarma", "FM-0046", 270],
          ["Zinger Shawarma", "FM-0047", 350],
          ["Chicken Cheese Shawarma", "FM-0048", 360],
          ["Zinger Wrap", "FM-0328", 490],
          ["Steak Wrap", "FM-0337", 490],
          ["Loaded Wrap", "FM-0380", 490],
          ["Garlic Wrap", "FM-0317", 450],
          ["Grilled Wrap", "FM-0381", 450],
          ["Moon Special Chicken Paratha Roll", "FM-0049", 400],
          ["Zinger Paratha Roll", "FM-0050", 380],
          ["Chicken Cheese Paratha Roll", "FM-0052", 350],
          ["Chicken Paratha Roll", "FM-0051", 280],
        ],
      },
      {
        name: "Broast, Wings & Nuggets",
        dishes: [
          ["Chicken Broast", half("0053", 750, "0054", 1500)],
          ["Chicken Fried Piece", "FM-0251", 240],
          ["Oven Baked Wings", "FM-0367", 750],
          ["Hot Wings", [["Plate", "FM-0088", 700], ["1 Piece", "FM-0090", 70]]],
          ["Nuggets", [["Plate", "FM-0089", 600], ["1 Piece", "FM-0091", 65]]],
          ["Cheese Sticks", "FM-0327", 700],
        ],
      },
    ],
  },
  {
    name: "Steaks, Continental & Pasta",
    slug: "steaks-pasta",
    image: "/images/dish-steak.jpg",
    station: GRILL,
    sections: [
      {
        name: "Steaks",
        dishes: [
          ["Moon Special Steak", "FM-0024", 1250],
          ["Black Pepper Chicken Steak", "FM-0025", 1250],
          ["Mexican Chicken Steak", "FM-0026", 1250],
          ["Good Old American Steak", "FM-0442", 1250],
          ["Mushroom Steak", "FM-0027", 1190],
          ["Tarragon Steak", "FM-0028", 1190],
          ["Butterfly Steak", "FM-0443", 1190],
          ["Moroccan Steak", "FM-0444", 1190],
        ],
      },
      {
        name: "Continental Platters",
        station: MAIN,
        dishes: [
          ["Stuffed Chicken Breast", "FM-0399", 1250],
          ["Italian Chicken", "FM-0400", 1150],
          ["Crispy Chicken with Rice", "FM-0401", 1150],
          ["Mexican Grilled Fish with Rice", "FM-0030", 1100],
          ["Mediterranean Grilled Fish with Rice", "FM-0031", 1100],
          ["Moroccan Stuffed Chicken", "FM-0029", 850],
        ],
      },
      {
        name: "Pasta",
        station: MAIN,
        dishes: [
          ["Alfredo Chicken Pasta", "FM-0033", 800],
          ["Alfredo Pan Pasta", "FM-0370", 800],
          ["Oven Baked Pasta", "FM-0410", 800],
          ["Cheese Penne Pasta", "FM-0032", 750],
          ["Spicy Penne Pasta", "FM-0034", 740],
        ],
      },
    ],
  },
  {
    name: "Chinese & Thai",
    slug: "chinese-thai",
    image: null,
    station: MAIN,
    sections: [
      {
        name: "Gravy Bowls",
        dishes: [
          ["Chicken Manchurian", "FM-0092", 1250],
          ["Chicken Almond", "FM-0093", 1250],
          ["Chicken Chilli Dry", "FM-0095", 1250],
          ["Chicken Cashew Nut", "FM-0096", 1250],
          ["Chicken Shashlik", "FM-0433", 1250],
          ["Crispy Beef", "FM-0432", 1250],
          ["Black Pepper Chicken", "FM-0094", 950],
          ["Hot Garlic Chicken", "FM-0097", 950],
          ["Sweet & Sour Fish", "FM-0434", 1300],
          ["Thai Combo Platter", "FM-0441", 1450],
          ["Thai Schezwan Chicken", "FM-0438", 1300],
          ["Thai Crispy Fish", "FM-0439", 1300],
          ["Thai Red Curry", "FM-0440", 1250],
          ["Thai Cashew Nut Chicken", "FM-0435", 1090],
          ["Thai Mint Chilli Chicken", "FM-0436", 1050],
          ["Thai Mongolian Chicken", "FM-0437", 1050],
        ],
      },
      {
        name: "Platters with Rice",
        dishes: [
          ["Chicken Manchurian with Rice", "FM-0098", 1050],
          ["Chicken Almond with Rice", "FM-0099", 1050],
          ["Black Pepper Chicken with Rice", "FM-0100", 1050],
          ["Chicken Chilli Dry with Rice", "FM-0101", 1050],
          ["Chicken Cashew Nut with Rice", "FM-0102", 1050],
          ["Hot Garlic Chicken with Rice", "FM-0103", 1050],
        ],
      },
      {
        name: "Rice & Noodles",
        dishes: [
          ["Moon Special Rice", "FM-0104", 720],
          ["Chicken Fried Rice", "FM-0106", 690],
          ["Chicken Masala Rice", "FM-0107", 690],
          ["Vegetable Rice", "FM-0108", 590],
          ["Egg Fried Rice", "FM-0105", 570],
          ["Moon Special Chowmein", "FM-0374", 850],
          ["Chicken Chowmein", "FM-0109", 790],
          ["Vegetable Chowmein", "FM-0110", 690],
        ],
      },
    ],
  },
  {
    name: "Desserts",
    slug: "desserts",
    image: "/images/dish-kunafa.jpg",
    station: SWEET,
    sections: [
      {
        name: "Sweets",
        dishes: [
          ["Cheese Kunafa", "FM-0191", 1050],
          ["Molten Lava Cake", "FM-0266", 750],
          ["Ice Cream (Double Scoop)", "FM-0193", 330],
          ["Shahi Kheer", "FM-0366", 250],
          ["Gur Wale Chawal", [["Plate", "FM-0269", 180], ["Platter", "FM-0270", 480]]],
          ["Special Sweet Mutanjan", "FM-0262", 1200],
        ],
      },
    ],
  },
  {
    name: "Drinks, Shakes & Tea",
    slug: "drinks-shakes-tea",
    image: null,
    station: SWEET,
    sections: [
      {
        name: "Ice Cream Shakes",
        prep: 10,
        dishes: [
          ["Love Story Shake", "FM-0200", 550],
          ["Khoya Khajoor Shake", "FM-0402", 550],
          ["Dairy Milk Shake", "FM-0408", 550],
          ["Snickers Shake", "FM-0360", 550],
          ["KitKat Shake", "FM-0359", 550],
          ["Oreo Shake", "FM-0198", 450],
          ["Chocolate Shake", "FM-0199", 450],
          ["Choco Blast Shake", "FM-0403", 450],
          ["Bounty Shake", "FM-0358", 450],
          ["Vanilla Shake", "FM-0202", 450],
          ["Apple Date Shake", "FM-0203", 450],
          ["Pista Shake", "FM-0205", 450],
          ["Kulfa Shake", "FM-0206", 450],
          ["Mango Shake", "FM-0204", 400],
          ["Smoothie Shake", "FM-0361", 400],
          ["Strawberry Shake", "FM-0201", 390],
        ],
      },
      {
        name: "Mocktails & Fresh Drinks",
        prep: 10,
        dishes: [
          ["Heaven Drink", "FM-0430", 1100],
          ["Pina Colada", "FM-0211", 450],
          ["Red Eyes", "FM-0421", 370],
          ["Blue Lady", "FM-0420", 350],
          ["Mojito", "FM-0422", 300],
          ["Blue Margarita", "FM-0342", 300],
          ["Dair Smoki", "FM-0419", 300],
          ["Mint Margarita", "FM-0208", 280],
          ["Lemonade", "FM-0209", 280],
          ["Pineapple Juice", "FM-0418", 220],
          ["Fresh Lime", "FM-0207", 150],
        ],
      },
      {
        name: "Cold Drinks & Water",
        prep: 5,
        dishes: [
          ["Pepsi", [["345 ml", "FM-0265", 100], ["1 Litre", "FM-0214", 190], ["1.5 Litre", "FM-0213", 240]]],
          ["Gourmet Cola", [["Half Litre", "FM-0364", 100], ["1 Litre", "FM-0362", 150], ["1.5 Litre", "FM-0363", 190]]],
          ["Sprite (1.5 Litre)", "FM-0315", 240],
          ["Teen Pack", "FM-0218", 150],
          ["Energy Drink", "FM-0428", 450],
          ["Booster", "FM-0429", 150],
          ["Mineral Water", [["0.5 Litre", "FM-0217", 60], ["1.5 Litre", "FM-0216", 160]]],
        ],
      },
      {
        name: "Tea & Coffee",
        prep: 10,
        dishes: [
          ["Cold Coffee", "FM-0197", 550],
          ["Cappuccino", "FM-0196", 320],
          ["Special Kahwa", "FM-0463", 150],
          ["Mix Tea", "FM-0195", 130],
          ["Green Tea", "FM-0194", 100],
        ],
      },
    ],
  },
  {
    // Saved for staff, not shown to customers.
    name: "Staff Only Items",
    slug: "staff-only-items",
    image: null,
    station: MAIN,
    published: false,
    sections: [
      {
        name: "Charges & Extras",
        dishes: [
          ["Service Charges", [["100", "FM-0304", 100], ["50", "FM-0305", 50]]],
          ["Hall Charges", "FM-0314", 500],
          ["Breakfast (Per Head)", "FM-0365", 1000],
          ["Delivery Charges", "FM-0233", 10],
          ["Disposable Item", "FM-0234", 10],
          ["Birthday Decoration", "FM-0235", 100],
          ["Cheese Slice", "FM-0245", 60],
          ["Olive Oil", "FM-0303", 490],
          ["Leg Piece Wash", "FM-0371", 380],
        ],
      },
    ],
  },
];

/** The same dish at the same price, listed twice in the PDF. */
export const DUPLICATE_CODES: Record<string, { sameAs: string; price: number }> = {
  "FM-0307": { sameAs: "FM-0306", price: 6000 },
  "FM-0409": { sameAs: "FM-0403", price: 450 },
};

/** Sample dishes that are really one of the dishes above: they are updated, so recipes and old orders stay linked. */
export const SAMPLE_TO_CODE: Record<string, string> = {
  "moon-special-chicken-karahi": "FM-0146",
  "mutton-kabab-masala": "FM-0277",
  "mushroom-steak": "FM-0027",
  "alfredo-chicken-pasta": "FM-0033",
  "sizzling-bbq-platter": "FM-0286",
  "special-finger-fish": "FM-0001",
  "moon-special-burger": "FM-0246",
  "grill-special-burger": "FM-0455",
  "moon-grill-signature-pizza": "FM-0056",
  "tandoori-paratha": "FM-0187",
  "turkish-cheese-kunafa": "FM-0191",
};
/** Sample dishes that are not on the real menu. They are hidden, never deleted. */
export const SAMPLE_TO_HIDE = [
  "mutton-patyala-karahi",
  "mutton-boneless-handi",
  "desi-murgh-shorba",
  "stuffed-chicken",
  "tawa-fish",
  "chicken-soup",
  "artisanal-coffee-desserts",
];
export const SAMPLE_CATEGORIES = [
  "desi-karahi",
  "steaks-continental",
  "bbq-seafood",
  "fast-food-pizza",
  "sides",
  "desserts-drinks",
];

/** Photos we really have. Every other dish shows its category icon until a photo is uploaded. */
export const PHOTOS: Record<string, string> = {
  "FM-0001": "/images/dish-fish.jpg",
  "FM-0024": "/images/dish-steak.jpg",
  "FM-0027": "/images/dish-steak.jpg",
  "FM-0056": "/images/dish-pizza.jpg",
  "FM-0146": "/images/dish-chicken-karahi.jpg",
  "FM-0164": "/images/dish-mutton-karahi.jpg",
  "FM-0191": "/images/dish-kunafa.jpg",
  "FM-0246": "/images/dish-burger.jpg",
  "FM-0286": "/images/dish-bbq-platter.jpg",
};
