const express = require("express");
const path = require("path");
const fs = require("fs");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, "database", "db.json");

app.use(cors());
app.use(express.json({ limit: "15mb" }));
app.use(express.static(path.join(__dirname, "public")));

// ---- Reference Hubs, Fair Prices & Seasonal Demand Series ----
const HUB_COORDS = {
  "Hosahalli": { lat: 13.1731, lng: 77.5542 },
  "Rajanukunte": { lat: 13.1750, lng: 77.5580 },
  "Mandya, Karnataka": { lat: 12.5218, lng: 76.8951 },
  "Mysuru, Karnataka": { lat: 12.2958, lng: 76.6394 },
  "Devanahalli": { lat: 13.2473, lng: 77.7139 },
  "Yelahanka": { lat: 13.1007, lng: 77.5963 },
  "Hebbal": { lat: 13.0358, lng: 77.5970 },
  "Indiranagar": { lat: 12.9784, lng: 77.6408 },
  "Koramangala": { lat: 12.9352, lng: 77.6245 },
  "Jayanagar": { lat: 12.9299, lng: 77.5824 },
  "Whitefield": { lat: 12.9698, lng: 77.7500 },
  "Bengaluru": { lat: 12.9716, lng: 77.5946 }
};

const FAIR_PRICES = {
  "Tomato": { min: 14, suggested: 15, max: 20, traditionalFarmer: 10, traditionalRetail: 40, shelfLifeDays: 4 },
  "Onion": { min: 18, suggested: 21, max: 26, traditionalFarmer: 13, traditionalRetail: 45, shelfLifeDays: 14 },
  "Potato": { min: 17, suggested: 20, max: 24, traditionalFarmer: 12, traditionalRetail: 38, shelfLifeDays: 18 },
  "Banana": { min: 24, suggested: 28, max: 35, traditionalFarmer: 16, traditionalRetail: 55, shelfLifeDays: 5 },
  "Ragi": { min: 34, suggested: 38, max: 44, traditionalFarmer: 26, traditionalRetail: 62, shelfLifeDays: 60 },
  "Paddy": { min: 22, suggested: 25, max: 30, traditionalFarmer: 18, traditionalRetail: 48, shelfLifeDays: 60 },
  "Carrot": { min: 26, suggested: 30, max: 36, traditionalFarmer: 18, traditionalRetail: 60, shelfLifeDays: 7 },
  "Chilli": { min: 38, suggested: 44, max: 54, traditionalFarmer: 26, traditionalRetail: 85, shelfLifeDays: 6 }
};

const HISTORICAL_DEMAND_KG = {
  "Tomato": [410, 435, 460, 495, 530, 580, 560, 440, 465, 490, 520, 565, 615, 595],
  "Onion":  [340, 355, 360, 380, 410, 450, 430, 365, 375, 390, 405, 440, 480, 460],
  "Potato": [310, 320, 335, 345, 370, 400, 390, 330, 340, 355, 365, 395, 425, 410],
  "Banana": [220, 235, 240, 260, 295, 340, 315, 240, 250, 265, 280, 315, 360, 335],
  "Ragi":   [480, 495, 510, 520, 540, 565, 550, 495, 510, 525, 540, 560, 590, 575],
  "Paddy":  [620, 640, 655, 670, 710, 740, 725, 650, 665, 680, 705, 745, 780, 760],
  "Carrot": [180, 190, 200, 210, 235, 265, 250, 195, 205, 215, 225, 250, 280, 265],
  "Chilli": [120, 125, 130, 140, 155, 175, 165, 130, 138, 145, 152, 168, 188, 178]
};

function readDb() {
  try {
    const raw = JSON.parse(fs.readFileSync(DB_PATH, "utf-8"));
    return {
      users: Array.isArray(raw.users) ? raw.users : [],
      otps: Array.isArray(raw.otps) ? raw.otps : [],
      items: Array.isArray(raw.items) ? raw.items : [],
      orders: Array.isArray(raw.orders) ? raw.orders : [],
      vehicles: Array.isArray(raw.vehicles) ? raw.vehicles : [],
      messages: Array.isArray(raw.messages) ? raw.messages : []
    };
  } catch (err) {
    return { users: [], otps: [], items: [], orders: [], vehicles: [], messages: [] };
  }
}

function writeDb(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), "utf-8");
}

function sanitizeUser(u) {
  const { password, ...safe } = u;
  return safe;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getCoords(loc) {
  const s = String(loc || "").trim().toLowerCase();
  const exact = Object.keys(HUB_COORDS).find((k) => k.toLowerCase() === s);
  if (exact) return HUB_COORDS[exact];
  const partial = Object.keys(HUB_COORDS).find(
    (k) => s.includes(k.toLowerCase()) || k.toLowerCase().includes(s)
  );
  return partial ? HUB_COORDS[partial] : HUB_COORDS["Bengaluru"];
}

function findFairPrice(cropName) {
  const q = String(cropName || "").trim().toLowerCase();
  const match = Object.keys(FAIR_PRICES).find((k) => q.includes(k.toLowerCase()));
  return match ? { crop: match, ...FAIR_PRICES[match] } : null;
}

function enrichItemFreshness(item) {
  const now = new Date();
  const harvestDate = item.harvest_date || (item.created_at ? item.created_at.slice(0, 10) : now.toISOString().slice(0, 10));
  const harvested = new Date(harvestDate);
  const ageDays = Math.max(0, Math.floor((now - harvested) / 86400000));
  const fair = findFairPrice(item.crop_name);
  const shelfLife = Number(item.shelf_life_days || (fair ? fair.shelfLifeDays : 5));
  const daysRemaining = Math.max(0, shelfLife - ageDays);
  const traditionalRetail = fair ? fair.traditionalRetail : Math.round((Number(item.price_per_kg) || 25) * 2.1);

  return {
    ...item,
    harvest_date: harvestDate,
    shelf_life_days: shelfLife,
    days_remaining: daysRemaining,
    is_urgent: daysRemaining <= 2,
    traditional_retail_price: traditionalRetail
  };
}

// Generate unique seller username based on name + random chars/numbers
function generateSellerUsername(name, db) {
  const cleanName = (name || "farmer").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);
  const randSuffix = Math.random().toString(36).substring(2, 6) + Math.floor(10 + Math.random() * 90);
  const username = `${cleanName}_${randSuffix}`;
  if (db.users.some((u) => u.username === username)) {
    return generateSellerUsername(name, db);
  }
  return username;
}

// =========================================================
// ORIGINAL AUTH, SELLER, ITEM, ADMIN & CHAT APIs (PRESERVED)
// =========================================================

// SIGN UP (No Admin signup allowed)
app.post("/api/auth/signup", (req, res) => {
  const { name, phone, location, password } = req.body;
  if (!name || !phone || !password) {
    return res.status(400).json({ success: false, message: "Name, mobile number, and password are required." });
  }
  const cleanPhone = String(phone).trim();
  if (cleanPhone.toLowerCase() === "admin") {
    return res.status(403).json({ success: false, message: "Admin account cannot be registered via Sign Up." });
  }

  const db = readDb();
  if (db.users.find((u) => u.phone === cleanPhone)) {
    return res.status(400).json({ success: false, message: "Mobile number already registered. Please Login." });
  }

  const newUser = {
    id: db.users.length > 0 ? Math.max(...db.users.map((u) => u.id)) + 1 : 1,
    name: name.trim(),
    phone: cleanPhone,
    password: String(password).trim(),
    location: (location || "Karnataka").trim(),
    is_admin: false,
    is_seller_registered: false,
    farm_name: null,
    aadhaar_number: null,
    username: null,
    upi_id: null
  };
  db.users.push(newUser);
  writeDb(db);
  res.json({ success: true, message: "Account created successfully!", user: sanitizeUser(newUser) });
});

// LOGIN (Supports mobile number or admin username 'admin' and password 'daRshaN')
app.post("/api/auth/login", (req, res) => {
  const { identifier, password } = req.body;
  const cleanId = String(identifier || "").trim();
  const cleanPass = String(password || "").trim();

  const db = readDb();
  const user = db.users.find(
    (u) => (u.phone === cleanId || u.username === cleanId || (u.is_admin && cleanId === "admin")) && u.password === cleanPass
  );

  if (!user) {
    return res.status(401).json({ success: false, message: "Invalid credentials. Please check your mobile number/username and password." });
  }
  res.json({ success: true, message: "Login successful!", user: sanitizeUser(user) });
});

// FORGOT PASSWORD OTP
app.post("/api/auth/forgot-password/send-otp", (req, res) => {
  const { phone } = req.body;
  const cleanPhone = String(phone || "").trim();
  const db = readDb();
  const user = db.users.find((u) => u.phone === cleanPhone);
  if (!user) return res.status(404).json({ success: false, message: "Mobile number not found." });

  const otpCode = String(Math.floor(100000 + Math.random() * 900000));
  db.otps = (db.otps || []).filter((o) => o.phone !== cleanPhone);
  db.otps.push({ phone: cleanPhone, otp_code: otpCode, expires_at: Date.now() + 10 * 60 * 1000 });
  writeDb(db);
  res.json({ success: true, demo_otp: otpCode });
});

app.post("/api/auth/forgot-password/reset", (req, res) => {
  const { phone, otp_code, new_password } = req.body;
  const db = readDb();
  const otpRecord = (db.otps || []).find((o) => o.phone === String(phone).trim() && o.otp_code === String(otp_code).trim());
  if (!otpRecord || Date.now() > otpRecord.expires_at) {
    return res.status(400).json({ success: false, message: "Invalid or expired OTP." });
  }
  const user = db.users.find((u) => u.phone === String(phone).trim());
  if (!user) return res.status(404).json({ success: false, message: "User not found." });

  user.password = String(new_password).trim();
  db.otps = db.otps.filter((o) => o.phone !== String(phone).trim());
  writeDb(db);
  res.json({ success: true, message: "Password updated successfully!" });
});

// SELLER REGISTRATION
app.post("/api/seller/register", (req, res) => {
  const { user_id, farm_name, aadhaar_number, upi_id, location } = req.body;
  if (!user_id || !farm_name || !aadhaar_number) {
    return res.status(400).json({ success: false, message: "Farm Name and 12-digit Aadhaar Number are required." });
  }

  const cleanAadhaar = String(aadhaar_number).trim();
  if (cleanAadhaar.length < 12) {
    return res.status(400).json({ success: false, message: "Please enter a valid Aadhaar number (at least 12 digits)." });
  }

  const db = readDb();
  const user = db.users.find((u) => u.id === Number(user_id));
  if (!user) return res.status(404).json({ success: false, message: "User not found." });

  const generatedUsername = generateSellerUsername(user.name, db);

  user.is_seller_registered = true;
  user.farm_name = farm_name.trim();
  user.aadhaar_number = cleanAadhaar;
  user.username = generatedUsername;
  user.upi_id = (upi_id || "").trim();
  if (location) user.location = location.trim();

  writeDb(db);
  res.json({
    success: true,
    message: `Seller registration successful! Your unique username is: @${generatedUsername}`,
    user: sanitizeUser(user)
  });
});

// UPLOAD ITEM WITH MANDATORY LIVE CAMERA PHOTO (Status = pending)
app.post("/api/items", (req, res) => {
  const {
    seller_id,
    crop_name,
    category,
    quantity_kg,
    price_per_kg,
    quality_grade,
    location,
    description,
    image_data,
    captured_at,
    harvest_date,
    shelf_life_days
  } = req.body;

  if (!image_data || !String(image_data).startsWith("data:image/")) {
    return res.status(400).json({ success: false, message: "Mandatory live camera picture missing." });
  }

  const db = readDb();
  const seller = db.users.find((u) => u.id === Number(seller_id));
  if (!seller || !seller.is_seller_registered) {
    return res.status(403).json({ success: false, message: "Seller registration required first." });
  }

  const fair = findFairPrice(crop_name);
  const qtyNum = parseFloat(quantity_kg) || 100;
  const newItem = {
    id: db.items.length > 0 ? Math.max(...db.items.map((i) => i.id)) + 1 : 101,
    seller_id: seller.id,
    seller_name: seller.name,
    seller_username: seller.username,
    seller_phone: seller.phone,
    farm_name: seller.farm_name || "Verified Farm",
    crop_name: String(crop_name || "").trim(),
    category: category || "Vegetables",
    quantity_kg: qtyNum,
    initial_quantity_kg: qtyNum,
    price_per_kg: parseFloat(price_per_kg) || 25,
    quality_grade: quality_grade || "Grade A",
    location: location || seller.location || "Karnataka",
    description: description || "Fresh farm produce.",
    harvest_date: harvest_date || new Date().toISOString().slice(0, 10),
    shelf_life_days: parseInt(shelf_life_days, 10) || (fair ? fair.shelfLifeDays : 5),
    image_data,
    captured_at: captured_at || new Date().toLocaleString(),
    status: "pending",
    created_at: new Date().toISOString()
  };

  db.items.push(newItem);
  writeDb(db);
  res.json({ success: true, message: "Item & Live Camera Photo submitted for Admin approval!", item: enrichItemFreshness(newItem) });
});

app.get("/api/items/approved", (req, res) => {
  const db = readDb();
  const approved = db.items
    .filter((i) => i.status === "approved" && Number(i.quantity_kg) > 0)
    .map(enrichItemFreshness)
    .reverse();
  res.json({ success: true, items: approved });
});

app.get("/api/items/seller/:sellerId", (req, res) => {
  const db = readDb();
  const items = db.items
    .filter((i) => i.seller_id === Number(req.params.sellerId))
    .map(enrichItemFreshness)
    .reverse();
  res.json({ success: true, items });
});

// ADMIN APPROVAL
app.get("/api/admin/items", (req, res) => {
  const db = readDb();
  res.json({
    success: true,
    pending: db.items.filter((i) => i.status === "pending").map(enrichItemFreshness).reverse(),
    all: db.items.map(enrichItemFreshness).reverse()
  });
});

app.post("/api/admin/items/moderate", (req, res) => {
  const { item_id, status } = req.body;
  const db = readDb();
  const item = db.items.find((i) => i.id === Number(item_id));
  if (!item) return res.status(404).json({ success: false, message: "Item not found." });
  item.status = status;
  writeDb(db);
  res.json({ success: true, message: `Item marked as ${status.toUpperCase()}!`, item });
});

// CHAT PLATFORM API
app.get("/api/chat/messages/:userId", (req, res) => {
  const userId = Number(req.params.userId);
  const db = readDb();
  const userMessages = db.messages.filter((m) => m.sender_id === userId || m.receiver_id === userId);

  const partnersMap = {};
  userMessages.forEach((m) => {
    const partnerId = m.sender_id === userId ? m.receiver_id : m.sender_id;
    const partnerName = m.sender_id === userId ? m.receiver_name : m.sender_name;
    if (!partnersMap[partnerId]) {
      partnersMap[partnerId] = {
        partner_id: partnerId,
        partner_name: partnerName,
        last_message: m.text,
        last_item: m.item_name || "Crop Inquiry",
        timestamp: m.timestamp
      };
    } else {
      partnersMap[partnerId].last_message = m.text;
      partnersMap[partnerId].timestamp = m.timestamp;
    }
  });

  const directory = db.users.filter((u) => u.id !== userId && !u.is_admin).map(sanitizeUser);
  res.json({ success: true, messages: userMessages, conversations: Object.values(partnersMap).reverse(), directory });
});

app.post("/api/chat/send", (req, res) => {
  const { sender_id, sender_name, receiver_id, receiver_name, item_name, text } = req.body;
  if (!sender_id || !receiver_id || !text) {
    return res.status(400).json({ success: false, message: "Missing chat details." });
  }

  const db = readDb();
  const newMsg = {
    id: db.messages.length > 0 ? Math.max(...db.messages.map((m) => m.id)) + 1 : 1,
    sender_id: Number(sender_id),
    sender_name: sender_name || "User",
    receiver_id: Number(receiver_id),
    receiver_name: receiver_name || "User",
    item_name: item_name || "Crop Inquiry",
    text: text.trim(),
    timestamp: new Date().toISOString()
  };
  db.messages.push(newMsg);
  writeDb(db);
  res.json({ success: true, message: newMsg });
});

// =========================================================
// NEW FEATURES: FAIR PRICES, DIRECT/BULK ORDERS, LOGISTICS,
// SHARED DELIVERY, AI ROUTE OPTIMIZATION & DEMAND FORECAST
// =========================================================

app.get("/api/prices/fair", (req, res) => {
  const crop = req.query.crop;
  if (crop) {
    const match = findFairPrice(crop);
    return res.json({ success: true, match, all: FAIR_PRICES, hubs: Object.keys(HUB_COORDS) });
  }
  res.json({ success: true, prices: FAIR_PRICES, hubs: Object.keys(HUB_COORDS) });
});

// DIRECT CONSUMER & BULK ORDERS WITH AUTOMATIC STOCK DEDUCTION
app.get("/api/orders", (req, res) => {
  const { buyer_id, seller_id } = req.query;
  const db = readDb();
  let orders = db.orders.slice();
  if (buyer_id) orders = orders.filter((o) => Number(o.buyer_id) === Number(buyer_id));
  if (seller_id) orders = orders.filter((o) => Number(o.seller_id) === Number(seller_id));
  res.json({ success: true, orders: orders.reverse() });
});

app.post("/api/orders", (req, res) => {
  const { buyer_id, buyer_name, buyer_type, item_id, quantity_kg, drop_location } = req.body;
  const qty = parseFloat(quantity_kg);
  if (!buyer_id || !item_id || !qty || qty <= 0) {
    return res.status(400).json({ success: false, message: "Buyer, item, and valid quantity (kg) are required." });
  }

  const db = readDb();
  const item = db.items.find((i) => i.id === Number(item_id) && i.status === "approved");
  if (!item) {
    return res.status(404).json({ success: false, message: "Approved item not found." });
  }
  if (qty > Number(item.quantity_kg)) {
    return res.status(400).json({ success: false, message: `Only ${item.quantity_kg} kg available in stock.` });
  }

  // Deduct stock automatically
  item.quantity_kg = Number((Number(item.quantity_kg) - qty).toFixed(2));

  const pickupLoc = item.location || "Hosahalli";
  const dropLoc = (drop_location || "Bengaluru").trim();
  const pCoords = getCoords(pickupLoc);
  const dCoords = getCoords(dropLoc);
  const distKm = Math.max(4, haversineKm(pCoords.lat, pCoords.lng, dCoords.lat, dCoords.lng));
  const deliveryFee = Math.round(50 + distKm * 10 + qty * 0.4);
  const subtotal = Number((qty * Number(item.price_per_kg)).toFixed(2));
  const totalAmount = Number((subtotal + deliveryFee).toFixed(2));

  const fair = findFairPrice(item.crop_name);
  const retailUnit = fair ? fair.traditionalRetail : Math.round(Number(item.price_per_kg) * 2.1);
  const buyerSavings = Math.max(0, Math.round(qty * retailUnit - totalAmount));

  const newOrder = {
    id: db.orders.length > 0 ? Math.max(...db.orders.map((o) => o.id)) + 1 : 1001,
    buyer_id: Number(buyer_id),
    buyer_name: buyer_name || "Buyer",
    buyer_type: qty >= 50 ? "bulk" : (buyer_type || "consumer"),
    item_id: item.id,
    seller_id: item.seller_id,
    seller_name: item.seller_name,
    crop_name: item.crop_name,
    quantity_kg: qty,
    unit_price: Number(item.price_per_kg),
    subtotal,
    delivery_fee: deliveryFee,
    total_amount: totalAmount,
    buyer_savings: buyerSavings,
    pickup_location: pickupLoc,
    drop_location: dropLoc,
    vehicle_id: null,
    vehicle_label: null,
    shared_discount_applied: false,
    status: "placed",
    created_at: new Date().toISOString()
  };

  db.orders.push(newOrder);
  writeDb(db);
  res.json({
    success: true,
    message: `Order #${newOrder.id} placed! Remaining stock updated to ${item.quantity_kg} kg.`,
    order: newOrder
  });
});

app.patch("/api/orders/:id/status", (req, res) => {
  const { status } = req.body;
  const valid = ["placed", "confirmed", "assigned", "in_transit", "delivered"];
  if (!valid.includes(status)) {
    return res.status(400).json({ success: false, message: "Invalid delivery status." });
  }
  const db = readDb();
  const order = db.orders.find((o) => o.id === Number(req.params.id));
  if (!order) return res.status(404).json({ success: false, message: "Order not found." });

  order.status = status;
  if (status === "delivered" && order.vehicle_id) {
    const veh = db.vehicles.find((v) => v.id === Number(order.vehicle_id));
    if (veh) {
      veh.current_load_kg = Math.max(0, Number((Number(veh.current_load_kg) - Number(order.quantity_kg)).toFixed(1)));
    }
  }
  writeDb(db);
  res.json({ success: true, message: `Order #${order.id} updated to ${status.toUpperCase()}!`, order });
});

// LOGISTICS: VEHICLES & SHARED DELIVERY GROUPING
app.get("/api/logistics/vehicles", (req, res) => {
  const db = readDb();
  res.json({ success: true, vehicles: db.vehicles.slice().reverse() });
});

app.post("/api/logistics/vehicles", (req, res) => {
  const { driver_name, vehicle_type, plate_number, capacity_kg, base_location } = req.body;
  if (!driver_name || !vehicle_type || !plate_number || !capacity_kg) {
    return res.status(400).json({ success: false, message: "Driver, vehicle type, plate number, and capacity are required." });
  }
  const db = readDb();
  const newVeh = {
    id: db.vehicles.length > 0 ? Math.max(...db.vehicles.map((v) => v.id)) + 1 : 501,
    driver_name: driver_name.trim(),
    vehicle_type: vehicle_type.trim(),
    plate_number: plate_number.trim().toUpperCase(),
    capacity_kg: parseFloat(capacity_kg) || 750,
    current_load_kg: 0,
    base_location: (base_location || "Yelahanka").trim(),
    created_at: new Date().toISOString()
  };
  db.vehicles.push(newVeh);
  writeDb(db);
  res.json({ success: true, message: "Transporter vehicle registered!", vehicle: newVeh });
});

app.get("/api/logistics/groups", (req, res) => {
  const db = readDb();
  const unassigned = db.orders.filter((o) => !o.vehicle_id && ["placed", "confirmed"].includes(o.status));
  const buckets = {};
  unassigned.forEach((o) => {
    const zone = o.pickup_location || "Bengaluru";
    if (!buckets[zone]) buckets[zone] = [];
    buckets[zone].push(o);
  });

  const groups = Object.entries(buckets).map(([pickup_zone, orders], idx) => {
    const total_weight_kg = Number(orders.reduce((s, o) => s + Number(o.quantity_kg), 0).toFixed(1));
    const individual_cost = orders.reduce((s, o) => s + Number(o.delivery_fee), 0);
    const isShared = orders.length > 1;
    const shared_cost = isShared ? Math.round(individual_cost * 0.65) : individual_cost;
    const matchingVeh = db.vehicles.find((v) => Number(v.capacity_kg) - Number(v.current_load_kg) >= total_weight_kg);

    return {
      group_id: `BATCH-${idx + 1}`,
      pickup_zone,
      order_ids: orders.map((o) => o.id),
      orders_count: orders.length,
      total_weight_kg,
      drop_stops: [...new Set(orders.map((o) => o.drop_location))],
      individual_cost,
      shared_cost,
      savings_rs: Math.max(0, individual_cost - shared_cost),
      savings_pct: isShared ? 35 : 0,
      recommended_vehicle_id: matchingVeh ? matchingVeh.id : null,
      recommended_vehicle_label: matchingVeh
        ? `${matchingVeh.vehicle_type} (${matchingVeh.plate_number}) — ${matchingVeh.capacity_kg} kg`
        : "Register a vehicle with enough capacity"
    };
  });

  res.json({ success: true, groups });
});

app.post("/api/logistics/assign", (req, res) => {
  const { order_ids, vehicle_id, apply_shared_discount } = req.body;
  if (!Array.isArray(order_ids) || order_ids.length === 0 || !vehicle_id) {
    return res.status(400).json({ success: false, message: "Order IDs and Vehicle ID are required." });
  }
  const db = readDb();
  const veh = db.vehicles.find((v) => v.id === Number(vehicle_id));
  if (!veh) return res.status(404).json({ success: false, message: "Vehicle not found." });

  const idSet = new Set(order_ids.map(Number));
  const orders = db.orders.filter((o) => idSet.has(Number(o.id)));
  if (orders.length === 0) return res.status(404).json({ success: false, message: "Orders not found." });

  const addedWeight = orders.reduce((s, o) => s + Number(o.quantity_kg), 0);
  if (Number(veh.current_load_kg) + addedWeight > Number(veh.capacity_kg)) {
    return res.status(400).json({
      success: false,
      message: `Vehicle capacity exceeded (Available: ${veh.capacity_kg - veh.current_load_kg} kg, Required: ${addedWeight} kg).`
    });
  }

  veh.current_load_kg = Number((Number(veh.current_load_kg) + addedWeight).toFixed(1));
  orders.forEach((o) => {
    o.vehicle_id = veh.id;
    o.vehicle_label = `${veh.vehicle_type} (${veh.plate_number})`;
    if (apply_shared_discount && orders.length > 1 && !o.shared_discount_applied) {
      const saved = Math.round(Number(o.delivery_fee) * 0.35);
      o.delivery_fee = Math.max(40, Number(o.delivery_fee) - saved);
      o.total_amount = Number((Number(o.subtotal) + o.delivery_fee).toFixed(2));
      o.buyer_savings = Number(o.buyer_savings || 0) + saved;
      o.shared_discount_applied = true;
    }
    o.status = "assigned";
  });

  writeDb(db);
  res.json({ success: true, message: `Assigned ${orders.length} order(s) to ${veh.vehicle_type} (${veh.plate_number})!` });
});

// AI ROUTE OPTIMIZATION (MULTI-STOP NEAREST-NEIGHBOR)
app.post("/api/ai/optimize-route", (req, res) => {
  const db = readDb();
  let { pickup_location, drop_locations } = req.body || {};

  if (!Array.isArray(drop_locations) || drop_locations.length === 0) {
    const activeOrders = db.orders.filter((o) => o.status !== "delivered");
    if (activeOrders.length > 0) {
      pickup_location = activeOrders[0].pickup_location || "Hosahalli";
      drop_locations = [...new Set(activeOrders.map((o) => o.drop_location))];
    } else {
      pickup_location = pickup_location || "Hosahalli";
      drop_locations = ["Yelahanka", "Hebbal", "Indiranagar", "Koramangala"];
    }
  }

  const origin = { name: pickup_location, ...getCoords(pickup_location), type: "pickup" };
  const stops = drop_locations.map((loc) => ({ name: loc, ...getCoords(loc), type: "drop" }));

  let unoptKm = 0;
  stops.forEach((s) => (unoptKm += haversineKm(origin.lat, origin.lng, s.lat, s.lng) * 2));
  unoptKm = Number(Math.max(10, unoptKm * 1.18).toFixed(1));

  const remaining = stops.slice();
  const ordered = [origin];
  let current = origin;
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    remaining.forEach((r, i) => {
      const d = haversineKm(current.lat, current.lng, r.lat, r.lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    });
    current = remaining.splice(bestIdx, 1)[0];
    ordered.push(current);
  }

  let optKm = 0;
  for (let i = 0; i < ordered.length - 1; i++) {
    optKm += haversineKm(ordered[i].lat, ordered[i].lng, ordered[i + 1].lat, ordered[i + 1].lng) * 1.18;
  }
  optKm += haversineKm(ordered[ordered.length - 1].lat, ordered[ordered.length - 1].lng, origin.lat, origin.lng) * 1.18;
  optKm = Number(optKm.toFixed(1));

  const unoptCost = Math.round(unoptKm * 18);
  const optCost = Math.round(optKm * 18);
  const unoptMins = Math.round((unoptKm / 32) * 60 + stops.length * 15);
  const optMins = Math.round((optKm / 32) * 60 + stops.length * 10);
  const kmSaved = Math.max(0, Number((unoptKm - optKm).toFixed(1)));

  res.json({
    success: true,
    algorithm: "Nearest-Neighbor Multi-Stop Route Optimizer (Haversine Road-Factor 1.18)",
    optimized_sequence: ordered,
    comparison: {
      unoptimized_km: unoptKm,
      optimized_km: optKm,
      km_saved: kmSaved,
      savings_pct: unoptKm > 0 ? Math.round((kmSaved / unoptKm) * 100) : 0,
      unoptimized_cost: unoptCost,
      optimized_cost: optCost,
      cost_saved: Math.max(0, unoptCost - optCost),
      unoptimized_mins: unoptMins,
      optimized_mins: optMins,
      time_saved_mins: Math.max(0, unoptMins - optMins)
    }
  });
});

// AI DEMAND FORECASTING (HOLT-WINTERS SEASONAL EXPONENTIAL SMOOTHING)
app.get("/api/ai/forecast", (req, res) => {
  const crop = HISTORICAL_DEMAND_KG[req.query.crop] ? req.query.crop : "Tomato";
  const horizon = Math.min(14, Math.max(3, Number(req.query.days) || 7));
  const history = HISTORICAL_DEMAND_KG[crop];
  const priceMeta = FAIR_PRICES[crop] || FAIR_PRICES["Tomato"];

  const seasonLen = 7;
  const avgAll = history.reduce((a, b) => a + b, 0) / history.length;
  const seasonalFactors = [];
  for (let i = 0; i < seasonLen; i++) {
    seasonalFactors.push(((history[i] + history[i + seasonLen]) / 2) / avgAll);
  }

  const deseasonalized = history.map((v, idx) => v / seasonalFactors[idx % seasonLen]);
  let level = deseasonalized[0];
  let trend = (deseasonalized[deseasonalized.length - 1] - deseasonalized[0]) / (deseasonalized.length - 1);

  const absErr = [];
  const pctErr = [];
  for (let i = 1; i < deseasonalized.length; i++) {
    const predActual = (level + trend) * seasonalFactors[i % seasonLen];
    const err = Math.abs(history[i] - predActual);
    absErr.push(err);
    pctErr.push((err / history[i]) * 100);
    const prev = level;
    level = 0.42 * deseasonalized[i] + 0.58 * (level + trend);
    trend = 0.18 * (level - prev) + 0.82 * trend;
  }

  const mae = Number((absErr.reduce((a, b) => a + b, 0) / absErr.length).toFixed(1));
  const mape = Number((pctErr.reduce((a, b) => a + b, 0) / pctErr.length).toFixed(2));

  const today = new Date();
  const historySeries = history.map((v, idx) => {
    const d = new Date(today);
    d.setDate(today.getDate() - (history.length - idx));
    return { date: d.toISOString().slice(5, 10), demand_kg: v };
  });

  const forecastSeries = [];
  for (let step = 1; step <= horizon; step++) {
    const d = new Date(today);
    d.setDate(today.getDate() + step);
    const predicted = Math.round((level + step * trend) * seasonalFactors[(history.length + step - 1) % seasonLen]);
    const band = Math.round(mae * (1.35 + step * 0.08));
    const expectedPrice = Number((priceMeta.suggested * (0.94 + (predicted / avgAll) * 0.07)).toFixed(1));
    forecastSeries.push({
      day: `Day +${step}`,
      date: d.toISOString().slice(5, 10),
      predicted_kg: predicted,
      lower_90: Math.max(50, predicted - band),
      upper_90: predicted + band,
      expected_price: expectedPrice
    });
  }

  const peakDay = forecastSeries.reduce((b, c) => (c.predicted_kg > b.predicted_kg ? c : b), forecastSeries[0]);
  res.json({
    success: true,
    crop,
    horizon_days: horizon,
    metrics: { mape_pct: mape, mae_kg: mae, confidence: "90%" },
    fair_price: priceMeta,
    history: historySeries,
    forecast: forecastSeries,
    peak_day: peakDay,
    advice: `Peak demand of ~${peakDay.predicted_kg} kg expected on ${peakDay.date}. List fresh stock 24h earlier near ₹${peakDay.expected_price}/kg for better earnings.`
  });
});

// ADMIN SUPPLY-CHAIN IMPACT ANALYTICS
app.get("/api/analytics/impact", (req, res) => {
  const db = readDb();
  const totalKg = db.orders.reduce((s, o) => s + Number(o.quantity_kg), 0);
  const farmerRevenue = db.orders.reduce((s, o) => s + Number(o.subtotal), 0);
  const buyerSavings = db.orders.reduce((s, o) => s + Number(o.buyer_savings || 0), 0);
  const avgFarmerUnit = totalKg > 0 ? Number((farmerRevenue / totalKg).toFixed(2)) : 15;
  const avgConsumerUnit =
    totalKg > 0 ? Number((db.orders.reduce((s, o) => s + Number(o.total_amount), 0) / totalKg).toFixed(2)) : 18.5;

  res.json({
    success: true,
    summary: {
      total_users: db.users.length,
      verified_sellers: db.users.filter((u) => u.is_seller_registered).length,
      approved_items: db.items.filter((i) => i.status === "approved").length,
      pending_items: db.items.filter((i) => i.status === "pending").length,
      total_orders: db.orders.length,
      registered_vehicles: db.vehicles.length,
      total_kg_traded: Number(totalKg.toFixed(1)),
      farmer_revenue: Math.round(farmerRevenue),
      buyer_savings: Math.round(buyerSavings),
      intermediaries_bypassed: 4
    },
    comparison: {
      traditional_farmer: 10,
      traditional_middlemen: 26,
      traditional_consumer: 40,
      direct_farmer: avgFarmerUnit,
      direct_middlemen: 0,
      direct_consumer: avgConsumerUnit
    }
  });
});

app.listen(PORT, () => {
  console.log(`KrishiSetu running on http://localhost:${PORT}`);
});
