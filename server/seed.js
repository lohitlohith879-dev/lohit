const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const db = require('./db');

async function seed() {
  console.log('Seeding Snakky Neon PostgreSQL database...');
  await db.verifyConnection();
  await db.initDB();

  // Clear existing data in correct FK order
  await db.query(`
    DELETE FROM complaints;
    DELETE FROM manual_payments;
    DELETE FROM banners;
    DELETE FROM notifications;
    DELETE FROM favorites;
    DELETE FROM reviews;
    DELETE FROM payments;
    DELETE FROM order_items;
    DELETE FROM orders;
    DELETE FROM carts;
    DELETE FROM addresses;
    DELETE FROM food_items;
    DELETE FROM categories;
    DELETE FROM delivery_partners;
    DELETE FROM restaurants;
    DELETE FROM coupons;
    DELETE FROM settings;
    DELETE FROM users;
  `);

  const passwordHash = await bcrypt.hash('password123', 10);
  const adminPasswordHash = await bcrypt.hash('admin123', 10);

  // 1. Users
  const adminId = 'usr-admin-01';
  const ownerBiryaniId = 'usr-owner-01';
  const ownerPizzaId = 'usr-owner-02';
  const ownerBurgerId = 'usr-owner-03';
  const ownerDosaId = 'usr-owner-04';
  const ownerChineseId = 'usr-owner-05';
  const ownerDessertId = 'usr-owner-06';

  const riderRahulId = 'usr-rider-01';
  const riderPriyaId = 'usr-rider-02';

  const customerArunId = 'usr-cust-01';
  const customerSnehaId = 'usr-cust-02';

  const insertUser = {
    run: (...args) => db.run(
      `INSERT INTO users (id, name, email, phone, password_hash, role, avatar, is_verified)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 1)`,
      args
    )
  };

  await insertUser.run(adminId, 'SNAKKY Super Admin', 'admin@snakky.com', '+91 9876543210', adminPasswordHash, 'admin', 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80');
  await insertUser.run(ownerBiryaniId, 'Vikram Meghana', 'owner.biryani@snakky.com', '+91 9811122233', passwordHash, 'restaurant', 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80');
  await insertUser.run(ownerPizzaId, 'Marco Toscano', 'owner.pizza@snakky.com', '+91 9822233344', passwordHash, 'restaurant', 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=300&q=80');
  await insertUser.run(ownerBurgerId, 'Farhan Seigneur', 'owner.burger@snakky.com', '+91 9833344455', passwordHash, 'restaurant', 'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?auto=format&fit=crop&w=300&q=80');
  await insertUser.run(ownerDosaId, 'Raghavendra Rao', 'owner.dosa@snakky.com', '+91 9844455566', passwordHash, 'restaurant', 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=300&q=80');
  await insertUser.run(ownerChineseId, 'Chef Lin Chen', 'owner.chinese@snakky.com', '+91 9855566677', passwordHash, 'restaurant', 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?auto=format&fit=crop&w=300&q=80');
  await insertUser.run(ownerDessertId, 'Sofia Rossi', 'owner.dessert@snakky.com', '+91 9866677788', passwordHash, 'restaurant', 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=80');

  await insertUser.run(riderRahulId, 'Rahul Sharma', 'rider.rahul@snakky.com', '+91 9911223344', passwordHash, 'delivery', 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=300&q=80');
  await insertUser.run(riderPriyaId, 'Priya Nair', 'rider.priya@snakky.com', '+91 9922334455', passwordHash, 'delivery', 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=300&q=80');

  await insertUser.run(customerArunId, 'Arun Kumar', 'customer.arun@snakky.com', '+91 9711223344', passwordHash, 'customer', 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=300&q=80');
  await insertUser.run(customerSnehaId, 'Sneha Reddy', 'customer.sneha@snakky.com', '+91 9722334455', passwordHash, 'customer', 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=300&q=80');

  // 2. Delivery Partners Details
  const insertDeliveryPartner = {
    run: (...args) => db.run(
      `INSERT INTO delivery_partners (id, user_id, vehicle_type, vehicle_number, driving_license, is_online, is_available, current_lat, current_lng, rating, total_deliveries, total_earnings)
       VALUES ($1, $2, $3, $4, $5, 1, 1, $6, $7, $8, $9, $10)`,
      args
    )
  };

  const dp1Id = 'dp-01';
  const dp2Id = 'dp-02';
  await insertDeliveryPartner.run(dp1Id, riderRahulId, 'Hero Splendor Plus', 'KA-01-EQ-4491', 'DL-KA012020003412', 12.9716, 77.5946, 4.9, 148, 6420);
  await insertDeliveryPartner.run(dp2Id, riderPriyaId, 'Ather 450X EV', 'KA-04-AB-1288', 'DL-KA042021008912', 12.9780, 77.6400, 4.8, 92, 4150);

  // 3. Customer Saved Addresses
  const insertAddress = {
    run: (...args) => db.run(
      `INSERT INTO addresses (id, user_id, label, address_line, landmark, city, postal_code, latitude, longitude, is_default, contact_phone)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      args
    )
  };
  const addr1 = 'addr-01';
  const addr2 = 'addr-02';
  await insertAddress.run(addr1, customerArunId, 'Home', 'Flat 402, Sunshine Heights, 12th Main, HAL 2nd Stage, Indiranagar', 'Near Sony Signal', 'Bangalore', '560038', 12.9784, 77.6408, 1, '+91 9711223344');
  await insertAddress.run(addr2, customerArunId, 'Work', '4th Floor, Tech Innovation Park, Outer Ring Road, Bellandur', 'Opposite EcoSpace', 'Bangalore', '560103', 12.9260, 77.6762, 0, '+91 9711223344');
  await insertAddress.run('addr-03', customerSnehaId, 'Home', 'Villa 18, Palm Meadows, Whitefield Main Road', 'Behind Forum Value Mall', 'Bangalore', '560066', 12.9698, 77.7499, 1, '+91 9722334455');

  // 4. Categories (10 requested categories)
  const categories = [
    { id: 'cat-biryani', name: 'Biryani', slug: 'biryani', image_url: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=500&q=80', description: 'Aromatic basmati rice cooked with rich spices and tender meats' },
    { id: 'cat-pizza', name: 'Pizza', slug: 'pizza', image_url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=500&q=80', description: 'Wood-fired crispy pizzas with fresh mozzarella & gourmet toppings' },
    { id: 'cat-burger', name: 'Burgers', slug: 'burgers', image_url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=500&q=80', description: 'Juicy handcrafted brioche burgers with house sauces' },
    { id: 'cat-south-indian', name: 'South Indian', slug: 'south-indian', image_url: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=500&q=80', description: 'Crispy ghee podi dosas, fluffy idlis and steaming filter coffee' },
    { id: 'cat-north-indian', name: 'North Indian', slug: 'north-indian', image_url: 'https://images.unsplash.com/photo-1588166524941-3bf61a9c41db?auto=format&fit=crop&w=500&q=80', description: 'Rich butter paneer, dal makhani, and garlic butter naans' },
    { id: 'cat-chinese', name: 'Chinese', slug: 'chinese', image_url: 'https://images.unsplash.com/photo-1541696432-82c6da8ce7bf?auto=format&fit=crop&w=500&q=80', description: 'Wok-tossed noodles, schezwan fried rice, and steamed dim sums' },
    { id: 'cat-desserts', name: 'Desserts', slug: 'desserts', image_url: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=500&q=80', description: 'Warm Belgian waffles, chocolate lava cakes and brownies' },
    { id: 'cat-ice-cream', name: 'Ice Cream', slug: 'ice-cream', image_url: 'https://images.unsplash.com/photo-1497034825429-c343d7c6a68f?auto=format&fit=crop&w=500&q=80', description: 'Artisanal Italian gelatos, sundaes and decadent scoops' },
    { id: 'cat-beverages', name: 'Beverages', slug: 'beverages', image_url: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=500&q=80', description: 'Refreshing mojitos, boba shakes, artisanal coffees and fresh juices' },
    { id: 'cat-snacks', name: 'Snacks', slug: 'snacks', image_url: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=500&q=80', description: 'Crispy samosas, loaded nachos, peri-peri fries & quick bites' },
  ];

  for (let idx = 0; idx < categories.length; idx++) {
    const c = categories[idx];
    await db.run(
      `INSERT INTO categories (id, name, slug, image_url, description, is_active, sort_order)
       VALUES ($1, $2, $3, $4, $5, 1, $6)`,
      [c.id, c.name, c.slug, c.image_url, c.description, idx + 1]
    );
  }

  // 5. Restaurants
  const restaurants = [
    {
      id: 'rest-01',
      owner_id: ownerBiryaniId,
      name: 'Meghana Royal Biryani',
      slug: 'meghana-royal-biryani',
      description: 'Legendary Andhra style spicy boneless chicken biryani, paneer biryani & starters.',
      address: '100 Feet Road, Near 12th Main, HAL 2nd Stage, Indiranagar',
      city: 'Bangalore',
      latitude: 12.9784,
      longitude: 77.6408,
      phone: '+91 80 4115 2233',
      email: 'indiranagar@meghanabiryani.com',
      banner_url: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=1200&q=80',
      logo_url: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=300&q=80',
      rating: 4.8,
      total_ratings: 2450,
      delivery_time_min: 25,
      delivery_time_max: 35,
      min_order_amount: 149,
      cost_for_two: 500,
      cuisines: JSON.stringify(['Biryani', 'Andhra', 'North Indian', 'South Indian']),
      is_pure_veg: 0,
      opening_time: '11:00',
      closing_time: '23:30'
    },
    {
      id: 'rest-02',
      owner_id: ownerPizzaId,
      name: 'Toscano Artisanal Pizza & Pasta',
      slug: 'toscano-artisanal-pizza',
      description: 'Authentic sourdough Neapolitan pizzas, handmade ravioli & classic tiramisu.',
      address: 'Forum Rex Walk, Brigade Road, Ashok Nagar',
      city: 'Bangalore',
      latitude: 12.9734,
      longitude: 77.6080,
      phone: '+91 80 4153 3456',
      email: 'contact@toscanopizza.com',
      banner_url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1200&q=80',
      logo_url: 'https://images.unsplash.com/photo-1590846406792-0adc7f938f1d?auto=format&fit=crop&w=300&q=80',
      rating: 4.7,
      total_ratings: 1820,
      delivery_time_min: 30,
      delivery_time_max: 45,
      min_order_amount: 249,
      cost_for_two: 800,
      cuisines: JSON.stringify(['Pizza', 'Italian', 'Pasta', 'Desserts']),
      is_pure_veg: 0,
      opening_time: '12:00',
      closing_time: '23:00'
    },
    {
      id: 'rest-03',
      owner_id: ownerBurgerId,
      name: 'Burger Seigneur & Grill',
      slug: 'burger-seigneur-grill',
      description: 'Gourmet handcrafted burgers on buttery brioche with truffle mayo and loaded fries.',
      address: '80 Feet Road, 4th Block, Koramangala',
      city: 'Bangalore',
      latitude: 12.9352,
      longitude: 77.6245,
      phone: '+91 80 4965 2888',
      email: 'hi@burgerseigneur.com',
      banner_url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=1200&q=80',
      logo_url: 'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=300&q=80',
      rating: 4.6,
      total_ratings: 1390,
      delivery_time_min: 20,
      delivery_time_max: 30,
      min_order_amount: 199,
      cost_for_two: 600,
      cuisines: JSON.stringify(['Burgers', 'American', 'Beverages', 'Snacks']),
      is_pure_veg: 0,
      opening_time: '11:30',
      closing_time: '01:00'
    },
    {
      id: 'rest-04',
      owner_id: ownerDosaId,
      name: 'Rameshwaram Tiffin & Filter Coffee',
      slug: 'rameshwaram-tiffin-house',
      description: 'Pure ghee roast podi dosas, crispy thatte idlis, vada & authentic decoction coffee.',
      address: '12th Main Road, 2nd Stage, Indiranagar',
      city: 'Bangalore',
      latitude: 12.9719,
      longitude: 77.6412,
      phone: '+91 80 2520 1199',
      email: 'orders@rameshwaram.in',
      banner_url: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=1200&q=80',
      logo_url: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=300&q=80',
      rating: 4.9,
      total_ratings: 5400,
      delivery_time_min: 15,
      delivery_time_max: 25,
      min_order_amount: 99,
      cost_for_two: 250,
      cuisines: JSON.stringify(['South Indian', 'Beverages', 'Snacks']),
      is_pure_veg: 1,
      opening_time: '06:00',
      closing_time: '23:45'
    },
    {
      id: 'rest-05',
      owner_id: ownerChineseId,
      name: 'Mainland Dragon & Dimsums',
      slug: 'mainland-dragon-dimsums',
      description: 'Handcrafted dim sums, sizzler platters, hakka noodles and spicy kung pao bowls.',
      address: 'Phoenix Marketcity, Whitefield Main Road',
      city: 'Bangalore',
      latitude: 12.9961,
      longitude: 77.6975,
      phone: '+91 80 6726 6611',
      email: 'dragon@mainland.com',
      banner_url: 'https://images.unsplash.com/photo-1541696432-82c6da8ce7bf?auto=format&fit=crop&w=1200&q=80',
      logo_url: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=300&q=80',
      rating: 4.5,
      total_ratings: 980,
      delivery_time_min: 30,
      delivery_time_max: 40,
      min_order_amount: 199,
      cost_for_two: 700,
      cuisines: JSON.stringify(['Chinese', 'Asian', 'Snacks']),
      is_pure_veg: 0,
      opening_time: '12:00',
      closing_time: '23:00'
    },
    {
      id: 'rest-06',
      owner_id: ownerDessertId,
      name: 'Milano Gelato & Belgian Waffles',
      slug: 'milano-gelato-waffles',
      description: 'Slow-churned artisan gelato, dark chocolate fondues and golden Belgian waffles.',
      address: 'Indiranagar 100 Feet Road, HAL 2nd Stage',
      city: 'Bangalore',
      latitude: 12.9750,
      longitude: 77.6420,
      phone: '+91 80 4122 8844',
      email: 'gelato@milanobangalore.com',
      banner_url: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=1200&q=80',
      logo_url: 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=300&q=80',
      rating: 4.8,
      total_ratings: 3100,
      delivery_time_min: 15,
      delivery_time_max: 25,
      min_order_amount: 99,
      cost_for_two: 350,
      cuisines: JSON.stringify(['Desserts', 'Ice Cream', 'Beverages']),
      is_pure_veg: 1,
      opening_time: '10:00',
      closing_time: '01:30'
    }
  ];

  for (const r of restaurants) {
    await db.run(
      `INSERT INTO restaurants (
        id, owner_id, name, slug, description, address, city, latitude, longitude,
        phone, email, banner_url, logo_url, rating, total_ratings, delivery_time_min,
        delivery_time_max, min_order_amount, cost_for_two, cuisines, is_pure_veg,
        is_active, is_approved, opening_time, closing_time
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9,
        $10, $11, $12, $13, $14, $15, $16,
        $17, $18, $19, $20, $21,
        1, 1, $22, $23
      )`,
      [
        r.id, r.owner_id, r.name, r.slug, r.description, r.address, r.city, r.latitude, r.longitude,
        r.phone, r.email, r.banner_url, r.logo_url, r.rating, r.total_ratings, r.delivery_time_min,
        r.delivery_time_max, r.min_order_amount, r.cost_for_two, r.cuisines, r.is_pure_veg,
        r.opening_time, r.closing_time
      ]
    );
  }

  // 6. Food Items with Customizations
  const foodItems = [
    // Meghana Biryani Items
    {
      id: 'food-01',
      restaurant_id: 'rest-01',
      category_id: 'cat-biryani',
      name: 'Meghana Special Boneless Chicken Biryani',
      description: 'Tender marinated boneless chicken cubes spiced with authentic fiery Guntur chillies, layered over fragrant basmati rice.',
      price: 360,
      original_price: 399,
      image_url: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80',
      is_veg: 0,
      is_bestseller: 1,
      preparation_time: 15,
      calories: 680,
      customization_options: JSON.stringify([
        {
          name: 'Portion Size',
          type: 'single',
          required: true,
          options: [
            { label: 'Regular (Serves 1-2)', price: 0 },
            { label: 'Family Jumbo Pack (Serves 3-4)', price: 290 }
          ]
        },
        {
          name: 'Spice Level',
          type: 'single',
          required: true,
          options: [
            { label: 'Medium Spicy', price: 0 },
            { label: 'Authentic Andhra Fiery Hot', price: 0 }
          ]
        },
        {
          name: 'Accompaniments',
          type: 'multiple',
          required: false,
          options: [
            { label: 'Extra Mirchi Ka Salan (Gravy)', price: 40 },
            { label: 'Extra Onion Raita Cup', price: 30 },
            { label: 'Boiled Egg (2 pcs)', price: 35 }
          ]
        }
      ])
    },
    {
      id: 'food-02',
      restaurant_id: 'rest-01',
      category_id: 'cat-biryani',
      name: 'Paneer 65 Dum Biryani',
      description: 'Crispy fried cottage cheese cubes tossed in curry leaves and yogurt marinade, cooked with saffron basmati rice.',
      price: 310,
      original_price: 340,
      image_url: 'https://images.unsplash.com/photo-1642821373181-696a54913e9a?auto=format&fit=crop&w=600&q=80',
      is_veg: 1,
      is_bestseller: 1,
      preparation_time: 15,
      calories: 590,
      customization_options: JSON.stringify([
        {
          name: 'Portion Size',
          type: 'single',
          required: true,
          options: [
            { label: 'Regular', price: 0 },
            { label: 'Large', price: 200 }
          ]
        },
        {
          name: 'Add-ons',
          type: 'multiple',
          required: false,
          options: [
            { label: 'Extra Paneer Cubes (4 pcs)', price: 60 },
            { label: 'Cucumber Mint Raita', price: 35 }
          ]
        }
      ])
    },
    {
      id: 'food-03',
      restaurant_id: 'rest-01',
      category_id: 'cat-north-indian',
      name: 'Andhra Chicken 555 Starter',
      description: 'Crispy shredded chicken strips sauteed with red chillies, garlic, cashews and curry leaves.',
      price: 330,
      original_price: 360,
      image_url: 'https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?auto=format&fit=crop&w=600&q=80',
      is_veg: 0,
      is_bestseller: 1,
      preparation_time: 12,
      calories: 440,
      customization_options: JSON.stringify([])
    },

    // Toscano Pizza Items
    {
      id: 'food-04',
      restaurant_id: 'rest-02',
      category_id: 'cat-pizza',
      name: 'Truffle Funghi & Mozzarella Woodfired Pizza',
      description: 'Slow-fermented artisan crust, San Marzano tomato base, wild forest mushrooms, buffalo mozzarella and white truffle oil drizzle.',
      price: 545,
      original_price: 595,
      image_url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=600&q=80',
      is_veg: 1,
      is_bestseller: 1,
      preparation_time: 20,
      calories: 780,
      customization_options: JSON.stringify([
        {
          name: 'Crust Size',
          type: 'single',
          required: true,
          options: [
            { label: 'Medium 10 inch', price: 0 },
            { label: 'Large 12 inch (+₹150)', price: 150 }
          ]
        },
        {
          name: 'Crust Type',
          type: 'single',
          required: true,
          options: [
            { label: 'Classic Neapolitan Thin', price: 0 },
            { label: 'Cheese Stuffed Crust', price: 75 }
          ]
        },
        {
          name: 'Extra Toppings',
          type: 'multiple',
          required: false,
          options: [
            { label: 'Fresh Buffalo Burrata', price: 120 },
            { label: 'Kalamata Olives & Sun-dried Tomato', price: 65 },
            { label: 'Jalapeno Peppers', price: 40 }
          ]
        }
      ])
    },
    {
      id: 'food-05',
      restaurant_id: 'rest-02',
      category_id: 'cat-pizza',
      name: 'Spicy Pepperoni & Hot Honey Pizza',
      description: 'Imported smoked pork pepperoni, fior di latte mozzarella, hot Calabrian chili honey glaze and fresh basil.',
      price: 625,
      original_price: 695,
      image_url: 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=600&q=80',
      is_veg: 0,
      is_bestseller: 1,
      preparation_time: 20,
      calories: 890,
      customization_options: JSON.stringify([
        {
          name: 'Crust Size',
          type: 'single',
          required: true,
          options: [
            { label: 'Medium 10 inch', price: 0 },
            { label: 'Large 12 inch', price: 160 }
          ]
        },
        {
          name: 'Add-ons',
          type: 'multiple',
          required: false,
          options: [
            { label: 'Extra Pepperoni Slices', price: 95 },
            { label: 'Garlic Butter Herb Dip', price: 45 }
          ]
        }
      ])
    },
    {
      id: 'food-06',
      restaurant_id: 'rest-02',
      category_id: 'cat-desserts',
      name: 'Toscano Classic Espresso Tiramisu',
      description: 'Savoiardi ladyfingers soaked in dark Illy espresso and Marsala, layered with whipped mascarpone cream and Valrhona cocoa.',
      price: 325,
      original_price: 360,
      image_url: 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=600&q=80',
      is_veg: 1,
      is_bestseller: 1,
      preparation_time: 5,
      calories: 420,
      customization_options: JSON.stringify([])
    },

    // Burger Seigneur Items
    {
      id: 'food-07',
      restaurant_id: 'rest-03',
      category_id: 'cat-burger',
      name: 'The Lucien Portobello Gourmet Burger',
      description: 'Panko crumbed Portobello mushroom patty stuffed with Monterey Jack cheese, sun-dried tomato tapenade, lettuce and secret cocktail sauce in brioche.',
      price: 440,
      original_price: 490,
      image_url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=600&q=80',
      is_veg: 1,
      is_bestseller: 1,
      preparation_time: 15,
      calories: 620,
      customization_options: JSON.stringify([
        {
          name: 'Bun Choice',
          type: 'single',
          required: true,
          options: [
            { label: 'Buttery Glazed Brioche', price: 0 },
            { label: 'Whole Wheat Brioche', price: 20 },
            { label: 'Lettuce Wrap (Low Carb)', price: 0 }
          ]
        },
        {
          name: 'Make it a Combo',
          type: 'single',
          required: false,
          options: [
            { label: 'Add Peri Peri Fries + Coke', price: 140 },
            { label: 'Add Truffle Parmesan Fries + Cold Brew', price: 210 }
          ]
        }
      ])
    },
    {
      id: 'food-08',
      restaurant_id: 'rest-03',
      category_id: 'cat-burger',
      name: 'Firebird Nashville Crispy Chicken Burger',
      description: 'Double-breaded Nashville spicy fried chicken thigh, sweet pickles, coleslaw and ghost pepper aioli in toasted brioche.',
      price: 420,
      original_price: 460,
      image_url: 'https://images.unsplash.com/photo-1625813506062-0aeb1d7a094b?auto=format&fit=crop&w=600&q=80',
      is_veg: 0,
      is_bestseller: 1,
      preparation_time: 15,
      calories: 740,
      customization_options: JSON.stringify([
        {
          name: 'Heat Level',
          type: 'single',
          required: true,
          options: [
            { label: 'Mild Spice', price: 0 },
            { label: 'Nashville Hot', price: 0 },
            { label: 'Ghost Pepper Inferno', price: 20 }
          ]
        },
        {
          name: 'Add-ons',
          type: 'multiple',
          required: false,
          options: [
            { label: 'Melted Cheddar Cheese Slice', price: 45 },
            { label: 'Caramelized Sweet Onions', price: 35 }
          ]
        }
      ])
    },
    {
      id: 'food-09',
      restaurant_id: 'rest-03',
      category_id: 'cat-snacks',
      name: 'Truffle & Parmesan Seasoned Fries',
      description: 'Hand-cut skin-on Idaho potatoes tossed in aromatic Italian white truffle oil, rosemary sea salt and aged Parmigiano Reggiano.',
      price: 240,
      original_price: 270,
      image_url: 'https://images.unsplash.com/photo-1576107232684-1279f3908594?auto=format&fit=crop&w=600&q=80',
      is_veg: 1,
      is_bestseller: 1,
      preparation_time: 10,
      calories: 380,
      customization_options: JSON.stringify([])
    },

    // Rameshwaram Tiffin Items
    {
      id: 'food-10',
      restaurant_id: 'rest-04',
      category_id: 'cat-south-indian',
      name: 'Ghee Podi Masala Dosa',
      description: 'Ultra-crispy golden fermented crepe roasted with pure desi cow ghee, coated with fiery gun-powder podi and filled with spiced potato palya.',
      price: 155,
      original_price: 175,
      image_url: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=600&q=80',
      is_veg: 1,
      is_bestseller: 1,
      preparation_time: 8,
      calories: 450,
      customization_options: JSON.stringify([
        {
          name: 'Ghee Level',
          type: 'single',
          required: true,
          options: [
            { label: 'Standard Pure Desi Ghee', price: 0 },
            { label: 'Extra Ghee Pour (+₹25)', price: 25 }
          ]
        },
        {
          name: 'Extra Chutneys',
          type: 'multiple',
          required: false,
          options: [
            { label: 'Extra Coconut Chutney Cup', price: 15 },
            { label: 'Extra Tangy Tomato Onion Chutney', price: 15 }
          ]
        }
      ])
    },
    {
      id: 'food-11',
      restaurant_id: 'rest-04',
      category_id: 'cat-south-indian',
      name: 'Ghee Button Idli Sambar (14 pcs)',
      description: 'Mini bite-sized melt-in-mouth steamed rice cakes soaked in aromatic drumstick sambar and drizzled with piping hot ghee.',
      price: 130,
      original_price: 150,
      image_url: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=600&q=80',
      is_veg: 1,
      is_bestseller: 1,
      preparation_time: 6,
      calories: 320,
      customization_options: JSON.stringify([])
    },
    {
      id: 'food-12',
      restaurant_id: 'rest-04',
      category_id: 'cat-beverages',
      name: 'Authentic Filter Coffee (Brass Davara)',
      description: 'Chicory blended Arabica-Robusta fresh decoction frothed with whole cow milk and unrefined jaggery/sugar.',
      price: 65,
      original_price: 75,
      image_url: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=600&q=80',
      is_veg: 1,
      is_bestseller: 1,
      preparation_time: 4,
      calories: 120,
      customization_options: JSON.stringify([
        {
          name: 'Sweetener',
          type: 'single',
          required: true,
          options: [
            { label: 'Classic Sugar', price: 0 },
            { label: 'Organic Palm Jaggery', price: 10 },
            { label: 'No Sugar (Strong Black)', price: 0 }
          ]
        }
      ])
    },

    // Mainland Dragon Items
    {
      id: 'food-13',
      restaurant_id: 'rest-05',
      category_id: 'cat-chinese',
      name: 'Steamed Crystal Truffle Edamame Dim Sum (6 pcs)',
      description: 'Translucent tapioca pearls stuffed with mashed edamame beans, water chestnuts and aromatic black truffle butter.',
      price: 380,
      original_price: 420,
      image_url: 'https://images.unsplash.com/photo-1496116218417-1a781b1c416c?auto=format&fit=crop&w=600&q=80',
      is_veg: 1,
      is_bestseller: 1,
      preparation_time: 15,
      calories: 290,
      customization_options: JSON.stringify([])
    },
    {
      id: 'food-14',
      restaurant_id: 'rest-05',
      category_id: 'cat-chinese',
      name: 'Chili Garlic Hakka Noodles with Crispy Chicken',
      description: 'Wok-charred thin noodles tossed with shredded chicken, crunchy scallions, red peppers and spicy bird eye chilli paste.',
      price: 340,
      original_price: 380,
      image_url: 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=600&q=80',
      is_veg: 0,
      is_bestseller: 1,
      preparation_time: 14,
      calories: 580,
      customization_options: JSON.stringify([])
    },

    // Milano Gelato Items
    {
      id: 'food-15',
      restaurant_id: 'rest-06',
      category_id: 'cat-ice-cream',
      name: 'Madagascar Dark Chocolate Gelato Tub (500ml)',
      description: 'Intense 72% single-origin Madagascar cocoa slow-churned without artificial colors or preservatives.',
      price: 380,
      original_price: 420,
      image_url: 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=600&q=80',
      is_veg: 1,
      is_bestseller: 1,
      preparation_time: 5,
      calories: 340,
      customization_options: JSON.stringify([
        {
          name: 'Waffle Cones',
          type: 'single',
          required: false,
          options: [
            { label: 'Add 2 Crisp Handmade Waffle Cones', price: 50 },
            { label: 'Add 4 Crisp Handmade Waffle Cones', price: 90 }
          ]
        }
      ])
    },
    {
      id: 'food-16',
      restaurant_id: 'rest-06',
      category_id: 'cat-desserts',
      name: 'Belgian Liege Waffle with Nutella & Roasted Almonds',
      description: 'Pearl sugar brioche dough waffle baked until caramelized, drizzled with warm Nutella and toasted California almonds.',
      price: 260,
      original_price: 290,
      image_url: 'https://images.unsplash.com/photo-1562376552-0d160a2f238d?auto=format&fit=crop&w=600&q=80',
      is_veg: 1,
      is_bestseller: 1,
      preparation_time: 10,
      calories: 490,
      customization_options: JSON.stringify([])
    }
  ];

  for (const f of foodItems) {
    await db.run(
      `INSERT INTO food_items (
        id, restaurant_id, category_id, name, description, price, original_price,
        image_url, is_veg, is_available, is_bestseller, preparation_time, calories,
        customization_options
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, 1, $10, $11, $12,
        $13
      )`,
      [
        f.id, f.restaurant_id, f.category_id, f.name, f.description, f.price, f.original_price,
        f.image_url, f.is_veg, f.is_bestseller, f.preparation_time, f.calories,
        f.customization_options
      ]
    );
  }

  // 7. Coupons
  const coupons = [
    { id: 'cp-01', code: 'SNAKKY50', description: '50% OFF up to ₹100 on orders above ₹199', discount_type: 'PERCENTAGE', discount_value: 50, min_order_value: 199, max_discount: 100 },
    { id: 'cp-02', code: 'FEAST120', description: 'Flat ₹120 OFF on orders above ₹499', discount_type: 'FLAT', discount_value: 120, min_order_value: 499, max_discount: 120 },
    { id: 'cp-03', code: 'WELCOME', description: 'Flat ₹50 OFF on your first craving order', discount_type: 'FLAT', discount_value: 50, min_order_value: 149, max_discount: 50 },
    { id: 'cp-04', code: 'FREEDEL', description: 'Free Delivery on orders above ₹249', discount_type: 'FLAT', discount_value: 35, min_order_value: 249, max_discount: 35 }
  ];

  for (const c of coupons) {
    await db.run(
      `INSERT INTO coupons (id, code, description, discount_type, discount_value, min_order_value, max_discount, is_active, usage_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 1, 0)`,
      [c.id, c.code, c.description, c.discount_type, c.discount_value, c.min_order_value, c.max_discount]
    );
  }

  // 8. Sample completed orders and pending active orders
  const sampleOrderId = 'SNK-202611-7891';
  await db.run(
    `INSERT INTO orders (
      id, user_id, restaurant_id, delivery_partner_id, address_id, delivery_address,
      status, delivery_instructions, payment_method, payment_status, subtotal,
      delivery_fee, tax, platform_fee, discount, coupon_code, grand_total,
      estimated_delivery_time, created_at
    ) VALUES (
      $1, $2, 'rest-01', $3, $4, 'Flat 402, Sunshine Heights, Indiranagar, Bangalore',
      'out_for_delivery', 'Please ring bell and leave with security if unavailable',
      'UPI', 'paid', 670, 35, 33.5, 5, 100, 'SNAKKY50', 643.5,
      '25 mins', NOW() - INTERVAL '15 minutes'
    )`,
    [sampleOrderId, customerArunId, dp1Id, addr1]
  );

  await db.run(
    `INSERT INTO order_items (id, order_id, food_item_id, name, price, quantity, customizations, item_total)
     VALUES ($1, $2, 'food-01', 'Meghana Special Boneless Chicken Biryani', 360, 1, '{"Portion Size":"Regular (Serves 1-2)","Spice Level":"Authentic Andhra Fiery Hot"}', 360)`,
    [uuidv4(), sampleOrderId]
  );

  await db.run(
    `INSERT INTO order_items (id, order_id, food_item_id, name, price, quantity, customizations, item_total)
     VALUES ($1, $2, 'food-02', 'Paneer 65 Dum Biryani', 310, 1, '{"Portion Size":"Regular"}', 310)`,
    [uuidv4(), sampleOrderId]
  );

  await db.run(
    `INSERT INTO payments (id, order_id, user_id, payment_method, razorpay_payment_id, amount, status)
     VALUES ($1, $2, $3, 'UPI', 'pay_mock_upi_9921', 643.5, 'paid')`,
    [uuidv4(), sampleOrderId, customerArunId]
  );

  // Sample Past Completed Order for Sneha
  const pastOrderId = 'SNK-202611-4120';
  await db.run(
    `INSERT INTO orders (
      id, user_id, restaurant_id, delivery_partner_id, address_id, delivery_address,
      status, delivery_instructions, payment_method, payment_status, subtotal,
      delivery_fee, tax, platform_fee, discount, grand_total, created_at
    ) VALUES (
      $1, $2, 'rest-02', $3, 'addr-03', 'Villa 18, Palm Meadows, Whitefield, Bangalore',
      'delivered', 'Ring doorbell twice', 'CARD', 'paid', 545, 0, 27.25, 5, 50, 527.25,
      NOW() - INTERVAL '2 days'
    )`,
    [pastOrderId, customerSnehaId, dp2Id]
  );

  await db.run(
    `INSERT INTO order_items (id, order_id, food_item_id, name, price, quantity, customizations, item_total)
     VALUES ($1, $2, 'food-04', 'Truffle Funghi & Mozzarella Woodfired Pizza', 545, 1, '{"Crust Size":"Medium 10 inch"}', 545)`,
    [uuidv4(), pastOrderId]
  );

  await db.run(
    `INSERT INTO reviews (id, order_id, user_id, restaurant_id, rating, food_rating, delivery_rating, review_text)
     VALUES ($1, $2, $3, 'rest-02', 5, 5, 5, 'The truffle pizza was out of this world! Piping hot and delivered in under 25 mins.')`,
    [uuidv4(), pastOrderId, customerSnehaId]
  );

  // Favorites
  await db.run(`INSERT INTO favorites (user_id, restaurant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [customerArunId, 'rest-01']);
  await db.run(`INSERT INTO favorites (user_id, restaurant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [customerArunId, 'rest-04']);
  await db.run(`INSERT INTO favorites (user_id, restaurant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [customerSnehaId, 'rest-02']);

  // Notifications
  await db.run(
    `INSERT INTO notifications (id, user_id, title, message, type, is_read, link)
     VALUES ($1, $2, 'Order Out for Delivery! 🛵', 'Rahul Sharma is on the way with your Meghana Royal Biryani feast.', 'order', 0, '/track/SNK-202611-7891')`,
    [uuidv4(), customerArunId]
  );

  // Platform settings
  await db.run(`INSERT INTO settings (key, value) VALUES ('platform_fee', '5') ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value`);
  await db.run(`INSERT INTO settings (key, value) VALUES ('base_delivery_fee', '35') ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value`);
  await db.run(`INSERT INTO settings (key, value) VALUES ('gst_rate', '0.05') ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value`);
  await db.run(`INSERT INTO settings (key, value) VALUES ('commission_rate', '0.15') ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value`);

  console.log('Database seeded successfully!');
  await db.pool.end();
}

seed().catch(err => {
  console.error('Seed error:', err);
  process.exit(1);
});
