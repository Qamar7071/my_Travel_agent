/* =========================================================
   The Travel Agency - Sample Data
   All prices are ESTIMATES in PKR for demo purposes.
   Later this file can be replaced by Flask API calls
   (e.g. GET /api/destinations, GET /api/hotels?dest=skardu).
   ========================================================= */

const IMG = (id, w = 900) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=70`;

const TTA_DATA = {
  heroImage: IMG("photo-1464822759023-fed622ff2c3b", 1800),
  loginImage: IMG("photo-1506905925346-21bda4d32df4", 2000),

  /* Home dashboard artwork */
  homeImages: {
    hero: IMG("photo-1476514525535-07fb3b4ae5f1", 2000),
    planner: IMG("photo-1551632811-561732d1e306", 700),
    explore: IMG("photo-1520962922320-2038eebab146", 700)
  },

  destinations: [
    {
      id: "skardu", name: "Skardu", region: "Gilgit-Baltistan", rating: 4.9,
      tagline: "Majestic Lakes & Mountains",
      desc: "Gateway to the Karakoram with turquoise lakes, cold deserts and the Deosai plains.",
      img: IMG("photo-1454496522488-7a8e488e8606"),
      distanceKm: 630, roadHours: 18, flight: { available: true, oneWay: 28000, hours: 1 },
      priceMult: 1.0, jeepRegion: true, bestTime: "May – October",
      weather: "Cold nights even in summer; strong sun at altitude (2,200 m+).",
      altitude: "2,228 m",
      hospitals: [
        { name: "DHQ Hospital Skardu", type: "Hospital", note: "Main district hospital, emergency ward" },
        { name: "CMH Skardu", type: "Hospital", note: "Military hospital, accepts emergencies" },
        { name: "Pharmacies near Yadgar Chowk", type: "Pharmacy", note: "Several pharmacies in main bazaar" }
      ]
    },
    {
      id: "hunza", name: "Hunza", region: "Gilgit-Baltistan", rating: 4.8,
      tagline: "Nature's Paradise",
      desc: "Ancient forts, apricot orchards, Attabad Lake and views of Rakaposhi and Ultar.",
      img: IMG("photo-1501785888041-af3ef285b470"),
      distanceKm: 600, roadHours: 14, flight: { available: true, oneWay: 22000, hours: 1, note: "Fly to Gilgit, then 2.5 h by road" },
      priceMult: 1.1, jeepRegion: true, bestTime: "April – October",
      weather: "Pleasant days, chilly evenings; blossom season in April.",
      altitude: "2,438 m",
      hospitals: [
        { name: "Aga Khan Medical Centre, Aliabad", type: "Hospital", note: "Well-equipped centre in central Hunza" },
        { name: "DHQ Hospital Gilgit", type: "Hospital", note: "2.5 h away, major referral hospital" },
        { name: "Karimabad Bazaar pharmacies", type: "Pharmacy", note: "Basic medicines available" }
      ]
    },
    {
      id: "swat", name: "Swat", region: "Khyber Pakhtunkhwa", rating: 4.7,
      tagline: "Peace & Beauty",
      desc: "The 'Switzerland of the East' — rivers, Malam Jabba slopes and Kalam's forests.",
      img: IMG("photo-1470071459604-3b5ec3a7fe05"),
      distanceKm: 250, roadHours: 5, flight: { available: false },
      priceMult: 0.85, jeepRegion: false, bestTime: "March – October (snow: Dec – Feb)",
      weather: "Mild summers; heavy snow in upper Swat during winter.",
      altitude: "980 m (Mingora)",
      hospitals: [
        { name: "Saidu Group of Teaching Hospitals", type: "Hospital", note: "Largest hospital in Swat" },
        { name: "Kalam Civil Hospital", type: "Hospital", note: "Basic care in upper Swat" },
        { name: "Mingora pharmacies", type: "Pharmacy", note: "Open late in main city" }
      ]
    },
    {
      id: "murree", name: "Murree", region: "Punjab", rating: 4.5,
      tagline: "Cool Hills & Forests",
      desc: "Classic hill station with pine forests, Mall Road and the Patriata chair lift.",
      img: IMG("photo-1441974231531-c6227db76b6e"),
      distanceKm: 60, roadHours: 1.5, flight: { available: false },
      priceMult: 1.0, jeepRegion: false, bestTime: "All year (snow: Dec – Feb)",
      weather: "Cool summers; snowfall and icy roads in winter.",
      altitude: "2,291 m",
      hospitals: [
        { name: "THQ Hospital Murree", type: "Hospital", note: "Emergency services available" },
        { name: "CMH Murree", type: "Hospital", note: "Military hospital" },
        { name: "Mall Road pharmacies", type: "Pharmacy", note: "Many options" }
      ]
    },
    {
      id: "naran", name: "Naran Kaghan", region: "Khyber Pakhtunkhwa", rating: 4.7,
      tagline: "Lakes of Legends",
      desc: "Saif-ul-Malook lake, Babusar Top and the Kunhar river through a green valley.",
      img: IMG("photo-1439066615861-d1af74d74000"),
      distanceKm: 270, roadHours: 6, flight: { available: false },
      priceMult: 0.95, jeepRegion: true, bestTime: "May – September",
      weather: "Roads close in winter; cold, wet evenings near lakes.",
      altitude: "2,409 m",
      hospitals: [
        { name: "Civil Hospital Naran", type: "Hospital", note: "Basic emergency care" },
        { name: "DHQ Hospital Balakot", type: "Hospital", note: "Larger hospital 2 h away" },
        { name: "Naran Bazaar pharmacies", type: "Pharmacy", note: "Seasonal; carry your own meds" }
      ]
    },
    {
      id: "fairy", name: "Fairy Meadows", region: "Gilgit-Baltistan", rating: 4.8,
      tagline: "At the Foot of Nanga Parbat",
      desc: "Alpine meadow with face-to-face views of Nanga Parbat, reached by jeep and hike.",
      img: IMG("photo-1519681393784-d120267933ba"),
      distanceKm: 500, roadHours: 13, flight: { available: true, oneWay: 22000, hours: 1, note: "Fly to Gilgit, then road + jeep + hike" },
      priceMult: 0.9, jeepRegion: true, bestTime: "June – September",
      weather: "Freezing nights; 3–4 h uphill hike at 3,300 m.",
      altitude: "3,300 m",
      hospitals: [
        { name: "Basic first-aid at camps", type: "Clinic", note: "No hospital at the meadow" },
        { name: "THQ Hospital Chilas", type: "Hospital", note: "Nearest hospital, ~2 h" },
        { name: "DHQ Hospital Gilgit", type: "Hospital", note: "Major hospital, ~3 h" }
      ]
    },
    {
      id: "neelum", name: "Neelum Valley", region: "Azad Kashmir", rating: 4.6,
      tagline: "The Blue Gem",
      desc: "Emerald river, Keran, Sharda and Arang Kel — remote villages and dense forests.",
      img: IMG("photo-1472214103451-9374bd1c798e"),
      distanceKm: 250, roadHours: 7, flight: { available: false },
      priceMult: 0.8, jeepRegion: true, bestTime: "April – October",
      weather: "Monsoon landslides possible in July–August.",
      altitude: "1,500 – 2,500 m",
      hospitals: [
        { name: "DHQ Hospital Athmuqam", type: "Hospital", note: "District hospital" },
        { name: "CMH Muzaffarabad", type: "Hospital", note: "Major hospital, ~3 h" },
        { name: "Keran & Sharda pharmacies", type: "Pharmacy", note: "Limited stock" }
      ]
    }
  ],

  /* Attractions per destination, tagged with interests */
  attractions: {
    skardu: [
      { name: "Shangrila Resort (Lower Kachura)", tags: ["lakes", "photography", "nature", "peaceful"], cost: 500, img: IMG("photo-1476514525535-07fb3b4ae5f1"), desc: "Heart-shaped lake with red-roofed resort cottages." },
      { name: "Upper Kachura Lake", tags: ["lakes", "hiking", "nature", "photography"], cost: 0, img: IMG("photo-1439066615861-d1af74d74000"), desc: "Crystal-clear lake, short hike down; boating available." },
      { name: "Deosai National Park", tags: ["mountains", "adventure", "nature", "photography"], cost: 3000, img: IMG("photo-1500530855697-b586d89ba3ee"), desc: "Second-highest plateau in the world; jeep safari, Sheosar Lake." },
      { name: "Satpara Lake", tags: ["lakes", "peaceful", "nature"], cost: 0, img: IMG("photo-1501785888041-af3ef285b470"), desc: "Calm lake just 8 km from Skardu city." },
      { name: "Manthoka Waterfall", tags: ["nature", "peaceful", "photography"], cost: 300, img: IMG("photo-1433086966358-54859d0ed716"), desc: "Tall waterfall with trout restaurants nearby." },
      { name: "Shigar Fort", tags: ["historical", "photography"], cost: 1000, img: IMG("photo-1469474968028-56623f02e42e"), desc: "400-year-old restored fort in Shigar valley." },
      { name: "Katpana Cold Desert", tags: ["adventure", "photography", "mountains"], cost: 0, img: IMG("photo-1454496522488-7a8e488e8606"), desc: "High-altitude sand dunes surrounded by snow peaks." },
      { name: "Kharpocho Fort Hike", tags: ["hiking", "historical", "adventure"], cost: 300, img: IMG("photo-1464822759023-fed622ff2c3b"), desc: "Hike up to a hilltop fort overlooking Skardu." }
    ],
    hunza: [
      { name: "Attabad Lake", tags: ["lakes", "photography", "adventure"], cost: 2000, img: IMG("photo-1439066615861-d1af74d74000"), desc: "Turquoise lake; jet-ski and boating." },
      { name: "Baltit Fort", tags: ["historical", "photography"], cost: 1200, img: IMG("photo-1469474968028-56623f02e42e"), desc: "700-year-old fort above Karimabad." },
      { name: "Altit Fort & Royal Garden", tags: ["historical", "peaceful"], cost: 1200, img: IMG("photo-1441974231531-c6227db76b6e"), desc: "Oldest monument in Gilgit-Baltistan." },
      { name: "Eagle's Nest Viewpoint", tags: ["mountains", "photography"], cost: 0, img: IMG("photo-1454496522488-7a8e488e8606"), desc: "Sunrise over Rakaposhi, Ultar and Lady Finger." },
      { name: "Passu Cones & Hussaini Bridge", tags: ["adventure", "photography", "mountains"], cost: 500, img: IMG("photo-1464822759023-fed622ff2c3b"), desc: "Iconic cathedral peaks and the famous suspension bridge." },
      { name: "Khunjerab Pass", tags: ["mountains", "adventure"], cost: 3000, img: IMG("photo-1519681393784-d120267933ba"), desc: "Pakistan–China border at 4,693 m." },
      { name: "Ultar Meadows Hike", tags: ["hiking", "nature", "adventure"], cost: 0, img: IMG("photo-1500530855697-b586d89ba3ee"), desc: "Half-day hike to a glacier meadow." },
      { name: "Borith Lake", tags: ["lakes", "peaceful", "nature"], cost: 0, img: IMG("photo-1476514525535-07fb3b4ae5f1"), desc: "Quiet lake loved by birdwatchers." }
    ],
    swat: [
      { name: "Malam Jabba", tags: ["adventure", "mountains"], cost: 2500, img: IMG("photo-1519681393784-d120267933ba"), desc: "Ski resort with chair lift and zipline." },
      { name: "Kalam Valley", tags: ["nature", "peaceful", "photography"], cost: 0, img: IMG("photo-1441974231531-c6227db76b6e"), desc: "Pine forests and the Swat river." },
      { name: "Mahodand Lake", tags: ["lakes", "nature", "photography"], cost: 2500, img: IMG("photo-1439066615861-d1af74d74000"), desc: "Lake of fish, reached by jeep from Kalam." },
      { name: "Ushu Forest", tags: ["nature", "hiking", "peaceful"], cost: 0, img: IMG("photo-1447752875215-b2761acb3c5d"), desc: "Dense cedar forest near Kalam." },
      { name: "Swat Museum & Butkara Stupa", tags: ["historical"], cost: 500, img: IMG("photo-1469474968028-56623f02e42e"), desc: "Gandhara Buddhist heritage." },
      { name: "Fizagat Park", tags: ["peaceful", "nature"], cost: 100, img: IMG("photo-1470071459604-3b5ec3a7fe05"), desc: "Riverside park in Mingora." }
    ],
    murree: [
      { name: "Mall Road", tags: ["peaceful", "historical"], cost: 0, img: IMG("photo-1470071459604-3b5ec3a7fe05"), desc: "Colonial-era promenade with cafes and shops." },
      { name: "Patriata (New Murree) Chair Lift", tags: ["adventure", "mountains", "photography"], cost: 1000, img: IMG("photo-1464822759023-fed622ff2c3b"), desc: "Cable car and chair lift over forested hills." },
      { name: "Pindi Point", tags: ["photography", "nature"], cost: 300, img: IMG("photo-1441974231531-c6227db76b6e"), desc: "Viewpoint with chair lift." },
      { name: "Ayubia & Pipeline Track", tags: ["hiking", "nature", "peaceful"], cost: 200, img: IMG("photo-1447752875215-b2761acb3c5d"), desc: "Easy 4 km forest walk." },
      { name: "Nathia Gali", tags: ["mountains", "nature", "hiking"], cost: 0, img: IMG("photo-1454496522488-7a8e488e8606"), desc: "Mukshpuri and Miranjani hikes." },
      { name: "Kashmir Point", tags: ["photography", "peaceful"], cost: 0, img: IMG("photo-1501785888041-af3ef285b470"), desc: "Sunset views towards Kashmir." }
    ],
    naran: [
      { name: "Lake Saif-ul-Malook", tags: ["lakes", "photography", "nature"], cost: 2500, img: IMG("photo-1439066615861-d1af74d74000"), desc: "Legendary lake beneath Malika Parbat." },
      { name: "Babusar Top", tags: ["mountains", "adventure", "photography"], cost: 0, img: IMG("photo-1454496522488-7a8e488e8606"), desc: "High pass at 4,173 m." },
      { name: "Lulusar Lake", tags: ["lakes", "peaceful"], cost: 0, img: IMG("photo-1501785888041-af3ef285b470"), desc: "Source of the Kunhar river." },
      { name: "Ansoo Lake Trek", tags: ["hiking", "adventure"], cost: 3000, img: IMG("photo-1464822759023-fed622ff2c3b"), desc: "Tear-shaped lake; full-day trek." },
      { name: "Kunhar River Rafting", tags: ["adventure", "nature"], cost: 2500, img: IMG("photo-1500530855697-b586d89ba3ee"), desc: "Seasonal rafting near Kaghan." },
      { name: "Shogran & Siri Paye", tags: ["nature", "peaceful", "photography"], cost: 3000, img: IMG("photo-1470071459604-3b5ec3a7fe05"), desc: "Meadows above Kaghan valley." }
    ],
    fairy: [
      { name: "Nanga Parbat Viewpoint", tags: ["mountains", "photography", "nature"], cost: 0, img: IMG("photo-1519681393784-d120267933ba"), desc: "Sunrise on the 'Killer Mountain'." },
      { name: "Beyal Camp Hike", tags: ["hiking", "adventure"], cost: 0, img: IMG("photo-1464822759023-fed622ff2c3b"), desc: "Hike further into the meadows." },
      { name: "Nanga Parbat Base Camp", tags: ["hiking", "adventure", "mountains"], cost: 2000, img: IMG("photo-1454496522488-7a8e488e8606"), desc: "Full-day trek with a guide." },
      { name: "Reflection Lake", tags: ["lakes", "photography", "peaceful"], cost: 0, img: IMG("photo-1476514525535-07fb3b4ae5f1"), desc: "Small pond reflecting Nanga Parbat." },
      { name: "Raikot Bridge Jeep Ride", tags: ["adventure"], cost: 4000, img: IMG("photo-1500530855697-b586d89ba3ee"), desc: "One of the most thrilling jeep tracks." },
      { name: "Stargazing at the Meadow", tags: ["nature", "peaceful", "photography"], cost: 0, img: IMG("photo-1519681393784-d120267933ba"), desc: "Zero light pollution." }
    ],
    neelum: [
      { name: "Keran Village", tags: ["nature", "peaceful"], cost: 0, img: IMG("photo-1472214103451-9374bd1c798e"), desc: "Riverside village on the Line of Control." },
      { name: "Sharda Peeth Ruins", tags: ["historical", "photography"], cost: 0, img: IMG("photo-1469474968028-56623f02e42e"), desc: "Ancient centre of learning." },
      { name: "Arang Kel", tags: ["hiking", "nature", "photography"], cost: 1000, img: IMG("photo-1470071459604-3b5ec3a7fe05"), desc: "Chairlift + hike to a fairytale village." },
      { name: "Ratti Gali Lake", tags: ["lakes", "adventure", "hiking"], cost: 4000, img: IMG("photo-1439066615861-d1af74d74000"), desc: "Alpine lake via jeep track." },
      { name: "Kutton Waterfall", tags: ["nature", "peaceful"], cost: 200, img: IMG("photo-1433086966358-54859d0ed716"), desc: "Waterfall in Kutton village." },
      { name: "Taobat", tags: ["mountains", "nature", "photography"], cost: 0, img: IMG("photo-1472214103451-9374bd1c798e"), desc: "Last village of the valley." }
    ]
  },

  foods: {
    skardu: [
      { name: "Mamtu", price: 600, img: IMG("photo-1563245372-f21724e3856d", 500), desc: "Steamed dumplings filled with minced meat and onion.", tags: ["meat"] },
      { name: "Chapshuro", price: 500, img: IMG("photo-1555939594-58d7cb561ad1", 500), desc: "Baked bread stuffed with spiced minced meat — Balti 'pizza'.", tags: ["meat", "gluten"] },
      { name: "Balti Gosht", price: 1500, img: IMG("photo-1512058564366-18510be2db19", 500), desc: "Traditional slow-cooked meat curry.", tags: ["meat"] },
      { name: "Hari Soup (Local Soup)", price: 350, img: IMG("photo-1547592180-85f173990554", 500), desc: "Warm noodle & vegetable soup for cold nights.", tags: ["vegetarian", "gluten"] },
      { name: "Trout Fish (Manthoka)", price: 2000, img: IMG("photo-1555396273-367ea4eb4db5", 500), desc: "Fresh fried trout near the waterfall.", tags: ["fish"] },
      { name: "Apricot & Dry Fruits", price: 800, img: IMG("photo-1546069901-ba9599a7e63c", 500), desc: "Local dried apricots, almonds and walnuts.", tags: ["vegetarian", "nuts"] }
    ],
    hunza: [
      { name: "Chapshuro", price: 500, img: IMG("photo-1555939594-58d7cb561ad1", 500), desc: "Meat-stuffed bread, a Hunza favourite.", tags: ["meat", "gluten"] },
      { name: "Diram Fitti", price: 400, img: IMG("photo-1512058564366-18510be2db19", 500), desc: "Sprouted-wheat bread with apricot oil.", tags: ["vegetarian", "gluten"] },
      { name: "Hunza Walnut Cake", price: 450, img: IMG("photo-1546069901-ba9599a7e63c", 500), desc: "Famous cake from Karimabad cafes.", tags: ["vegetarian", "nuts", "gluten"] },
      { name: "Mamtu", price: 600, img: IMG("photo-1563245372-f21724e3856d", 500), desc: "Steamed meat dumplings.", tags: ["meat"] },
      { name: "Daudo Soup", price: 350, img: IMG("photo-1547592180-85f173990554", 500), desc: "Noodle soup with vegetables.", tags: ["vegetarian", "gluten"] }
    ],
    default: [
      { name: "Chapli Kebab", price: 400, img: IMG("photo-1555939594-58d7cb561ad1", 500), desc: "Spicy minced beef patties.", tags: ["meat"] },
      { name: "Trout Fish", price: 1800, img: IMG("photo-1555396273-367ea4eb4db5", 500), desc: "Fresh river trout, a mountain speciality.", tags: ["fish"] },
      { name: "Karahi", price: 2500, img: IMG("photo-1512058564366-18510be2db19", 500), desc: "Chicken or mutton karahi for the group.", tags: ["meat"] },
      { name: "Pakoras & Chai", price: 300, img: IMG("photo-1565299624946-b28f40a0ae38", 500), desc: "Riverside snack on a cold day.", tags: ["vegetarian", "gluten"] },
      { name: "Daal & Roti", price: 350, img: IMG("photo-1547592180-85f173990554", 500), desc: "Simple, budget-friendly vegetarian meal.", tags: ["vegetarian", "gluten"] },
      { name: "Fresh Fruit Chaat", price: 300, img: IMG("photo-1546069901-ba9599a7e63c", 500), desc: "Seasonal fruits from local orchards.", tags: ["vegetarian"] }
    ]
  },

  restaurants: {
    skardu: ["Dewan-e-Khas Restaurant (Main Bazaar)", "Manthoka Trout Huts", "Shangrila Lakeside Dining", "Local Balti food stalls, Yadgar Chowk"],
    hunza: ["Cafe de Hunza (Karimabad)", "Hunza Food Pavilion", "Baltit Inn Food Street", "Attabad Lakeside cafes"],
    swat: ["Kalam riverside BBQ", "Mingora Food Street", "Malam Jabba cafes"],
    murree: ["Mall Road food court", "Lintott's Cafe area", "Kashmir Point dhabas"],
    naran: ["Naran Bazaar trout points", "Kunhar riverside dhabas", "Saif-ul-Malook tea stalls"],
    fairy: ["Camp-site kitchens (meals usually included)", "Raikot Bridge tea stop"],
    neelum: ["Keran riverside dhabas", "Sharda guest-house kitchens", "Athmuqam food stops"]
  },

  /* Accommodation templates; actual listings are generated per destination */
  accommodationTemplates: [
    { type: "hotel", name: "{D} Grand View Hotel", base: 14000, rating: 4.6, facilities: ["WiFi", "Heating", "Restaurant", "Parking", "Mountain View"], guests: 3, img: IMG("photo-1566073771259-6a8506099945", 700) },
    { type: "hotel", name: "Snow Peak Inn {D}", base: 9500, rating: 4.3, facilities: ["WiFi", "Heating", "Breakfast", "Parking"], guests: 3, img: IMG("photo-1551882547-ff40c63fe5fa", 700) },
    { type: "hotel", name: "Alpine Luxury Resort {D}", base: 22000, rating: 4.8, facilities: ["WiFi", "Heating", "Restaurant", "Lake View", "Room Service", "Bonfire"], guests: 4, img: IMG("photo-1520250497591-112f2f40a3f4", 700) },
    { type: "guesthouse", name: "{D} Family Guest House", base: 5500, rating: 4.4, facilities: ["Home-cooked Meals", "WiFi", "Parking"], guests: 4, img: IMG("photo-1470071459604-3b5ec3a7fe05", 700) },
    { type: "guesthouse", name: "Riverside Cottage {D}", base: 7000, rating: 4.5, facilities: ["River View", "Kitchen", "Heating"], guests: 5, img: IMG("photo-1441974231531-c6227db76b6e", 700) },
    { type: "hostel", name: "Backpackers Hub {D}", base: 2200, rating: 4.2, facilities: ["Shared Dorm", "WiFi", "Lockers", "Common Kitchen"], guests: 1, perBed: true, img: IMG("photo-1555396273-367ea4eb4db5", 700) },
    { type: "hostel", name: "Mountain Nomads Hostel {D}", base: 1800, rating: 4.0, facilities: ["Shared Dorm", "Hot Water", "Tea Corner"], guests: 1, perBed: true, img: IMG("photo-1469474968028-56623f02e42e", 700) },
    { type: "camping", name: "{D} Starlight Camps", base: 3500, rating: 4.4, facilities: ["Tents", "Sleeping Bags", "Bonfire", "Meals Available"], guests: 3, img: IMG("photo-1504280390367-361c6d9f38f4", 700) },
    { type: "camping", name: "Lakeside Glamping {D}", base: 6500, rating: 4.7, facilities: ["Luxury Tents", "Attached Washroom", "Breakfast", "Bonfire"], guests: 2, img: IMG("photo-1500530855697-b586d89ba3ee", 700) }
  ],

  interests: [
    { id: "mountains", label: "Mountains", icon: "fa-mountain" },
    { id: "lakes", label: "Lakes", icon: "fa-water" },
    { id: "hiking", label: "Hiking", icon: "fa-person-hiking" },
    { id: "photography", label: "Photography", icon: "fa-camera" },
    { id: "adventure", label: "Adventure", icon: "fa-person-skiing" },
    { id: "historical", label: "Historical Places", icon: "fa-landmark" },
    { id: "nature", label: "Nature", icon: "fa-leaf" },
    { id: "peaceful", label: "Peaceful Places", icon: "fa-spa" }
  ],

  transportModes: [
    { id: "car", label: "Car (rental with driver)", icon: "fa-car" },
    { id: "bus", label: "Bus", icon: "fa-bus" },
    { id: "airplane", label: "Airplane", icon: "fa-plane" },
    { id: "private", label: "Private Vehicle", icon: "fa-car-side" }
  ],

  accommodationTypes: [
    { id: "hotel", label: "Hotel", icon: "fa-hotel" },
    { id: "hostel", label: "Hostel", icon: "fa-bed" },
    { id: "camping", label: "Camping", icon: "fa-campground" },
    { id: "guesthouse", label: "Guest House", icon: "fa-house-chimney" }
  ],

  travelTips: [
    "Keep warm clothes — mountain nights are cold even in summer.",
    "Carry basic medicines and a first-aid kit.",
    "Stay hydrated; drink more water at high altitude.",
    "Keep cash — ATMs are limited in remote valleys.",
    "Check road and weather updates before leaving.",
    "Download offline maps; mobile signal can drop.",
    "Respect local culture and dress modestly.",
    "Don't litter — carry a trash bag for your group."
  ],

  healthChecklist: [
    "Personal prescription medicines (enough for the trip + 3 days)",
    "Paracetamol / pain relief",
    "ORS sachets for dehydration",
    "Motion-sickness tablets for mountain roads",
    "Sunscreen SPF 50 & lip balm",
    "Band-aids, antiseptic & crepe bandage",
    "Allergy medicine (antihistamine) if prescribed",
    "Thermal wear & warm socks",
    "Copy of CNIC and medical records",
    "Hand sanitizer and masks"
  ],

  emergencyContacts: [
    { name: "Rescue 1122 (KP / Punjab / GB)", number: "1122" },
    { name: "Police Emergency", number: "15" },
    { name: "Motorway Police", number: "130" },
    { name: "Edhi Ambulance", number: "115" },
    { name: "Tourist Police Helpline (GB)", number: "1422" }
  ]
};
