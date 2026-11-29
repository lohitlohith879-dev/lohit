# 🍕 SNAKKY – Backend REST API Documentation

Base URL: `http://localhost:5000/api`

---

## 🔐 1. Authentication & User Profile (`/api/auth`)

### `POST /api/auth/register`
Register a new customer, restaurant owner, or delivery partner. (Admin role cannot be registered publicly).
- **Body**:
  ```json
  {
    "name": "Arun Kumar",
    "email": "customer.arun@snakky.com",
    "phone": "+91 9711223344",
    "password": "password123",
    "role": "customer"
  }
  ```
- **Response** (201):
  ```json
  {
    "success": true,
    "message": "Account registered successfully.",
    "token": "jwt_token_string",
    "user": { "id": 10, "name": "Arun Kumar", "email": "customer.arun@snakky.com", "role": "customer" }
  }
  ```

### `POST /api/auth/login`
Authenticate user with email and password.
- **Body**: `{ "email": "customer.arun@snakky.com", "password": "password123" }`
- **Response** (200): `{ "success": true, "token": "jwt_token_string", "user": { ... } }`

### `POST /api/auth/demo-login`
Instant 1-click persona switch for evaluation.
- **Body**: `{ "role": "customer" }` (or `"restaurant"`, `"delivery"`, `"admin"`)
- **Response** (200): `{ "success": true, "token": "jwt_token_string", "user": { ... } }`

### `GET /api/auth/me`
Retrieve currently authenticated profile.
- **Headers**: `Authorization: Bearer <token>`
- **Response** (200): `{ "success": true, "user": { ... }, "restaurant": null, "deliveryPartner": null }`

### `PUT /api/auth/profile`
Update user name, phone, or avatar.
- **Headers**: `Authorization: Bearer <token>`
- **Body**: `{ "name": "Arun K", "phone": "+91 9988776655", "avatar": "https://..." }`

### `GET /api/auth/addresses`
Get saved delivery addresses for logged in customer.

### `POST /api/auth/addresses`
Add a new saved delivery address.
- **Body**:
  ```json
  {
    "label": "Home",
    "address_line": "Flat 402, Sunshine Heights",
    "landmark": "Near Sony Signal",
    "city": "Bangalore",
    "postal_code": "560038",
    "is_default": true
  }
  ```

---

## 🍽️ 2. Food Management (`/api/food`)

### `GET /api/food`
Retrieve all food items with multi-criteria filtering.
- **Query Parameters**:
  - `search`: Keyword for item name or description
  - `category`: Category slug (e.g., `biryani`, `pizza`)
  - `restaurantId`: Filter by specific restaurant ID
  - `isVeg`: `true` or `false`
  - `minPrice` / `maxPrice`: Price range
  - `sort`: `price_asc`, `price_desc`, `rating`
- **Response** (200): Array of food items with real database prices and customizations.

### `GET /api/food/recommended`
Returns top trending and bestseller dishes across active restaurants.

### `GET /api/food/:id`
Get full details of a specific food dish.

### `POST /api/food`
Create new food item (Restaurant Owner or Admin).
- **Headers**: `Authorization: Bearer <token>`
- **Body / Form-Data**:
  ```json
  {
    "restaurant_id": 1,
    "category_id": 1,
    "name": "Dum Biryani",
    "price": 350,
    "original_price": 399,
    "is_veg": false,
    "is_bestseller": true,
    "description": "Fragrant saffron rice"
  }
  ```

### `PUT /api/food/:id`
Update food details, price, or toggle stock availability (`is_available`).

### `DELETE /api/food/:id`
Delete food item from MySQL database.

---

## 🏪 3. Restaurant Management (`/api/restaurants`)

### `GET /api/restaurants`
List all approved and active partner kitchens.
- **Query Parameters**: `search`, `cuisine`, `pureVeg`, `rating`, `sort`

### `GET /api/restaurants/:id`
Returns restaurant details, banner, rating, menu grouped by categories, and verified reviews.

### `GET /api/restaurants/portal/my-restaurant`
Restaurant owner's profile (requires Restaurant Owner or Admin token).

### `PUT /api/restaurants/portal/status`
Toggle kitchen duty status (`is_active: true/false`).

### `GET /api/restaurants/portal/orders`
Live orders queue for restaurant owner.

### `PUT /api/restaurants/portal/orders/:id/status`
Update order lifecycle: `accepted`, `preparing`, `ready_for_pickup`, or `cancelled`.

### `GET /api/restaurants/portal/analytics`
Kitchen sales analytics, revenue, order fulfillment rate, and pending counts.

---

## 🛒 4. Shopping Cart (`/api/cart`)

### `GET /api/cart`
Retrieve persistent user cart with database calculated totals, item prices, taxes, and discounts.

### `POST /api/cart/add`
Add item to cart with custom options.
- **Body**: `{ "foodItemId": 1, "quantity": 1, "customizations": { "Portion Size": { "label": "Regular", "price": 0 } } }`

### `POST /api/cart/update-item`
Update item quantity in cart.
- **Body**: `{ "cartItemId": 12, "quantity": 2 }`

### `POST /api/cart/clear`
Clear all items from customer cart.

### `POST /api/cart/apply-coupon`
Apply promotional coupon code.
- **Body**: `{ "code": "SNAKKY50" }`

### `POST /api/cart/remove-coupon`
Remove applied discount coupon from cart.

---

## 📦 5. Orders & Live Tracking (`/api/orders`)

### `POST /api/orders/create`
Place order from cart using ACID database transaction.
- **Body**: `{ "addressId": 1, "deliveryInstructions": "Ring bell", "paymentMethod": "UPI" }`
- **Response** (201):
  ```json
  {
    "success": true,
    "message": "Order created successfully.",
    "order": { "id": 1, "order_number": "SNK-202611-8133", "grand_total": 318.00, ... },
    "razorpayOrder": { "id": "rzp_order_SNK_202611_8133", "amount": 31800, "currency": "INR" }
  }
  ```

### `POST /api/orders/verify-payment`
Verify payment signature on backend and confirm order.
- **Body**: `{ "orderId": "SNK-202611-8133", "paymentId": "pay_xyz", "signature": "sig_xyz", "status": "success" }`

### `GET /api/orders`
Customer order history with snapshot of item names and prices.

### `GET /api/orders/:id`
Full order live tracking snapshot including restaurant GPS, delivery partner details, and current milestone.

### `POST /api/orders/:id/cancel`
Cancel order according to cancellation policy. (Refunds initiated if paid).

### `POST /api/orders/:id/review`
Submit star rating and review after order is delivered.

### `GET /api/orders/:id/invoice`
Structured tax invoice data for PDF generation.

---

## 🛵 6. Delivery Partner System (`/api/delivery`)

### `GET /api/delivery/profile`
Get rider profile, vehicle details, rating, and active delivery job.

### `PUT /api/delivery/status`
Toggle rider duty status (`is_online: true/false`).

### `GET /api/delivery/available-jobs`
List unassigned orders ready for delivery pickup.

### `POST /api/delivery/accept-job/:orderId`
Accept a delivery request.

### `PUT /api/delivery/orders/:id/status`
Progress delivery: `picked_up`, `out_for_delivery`, `delivered`.
*(When delivered, ₹50 is automatically credited to the rider's earnings in MySQL).*

### `PUT /api/delivery/location`
Stream rider GPS coordinates in real time via Socket.IO.

### `GET /api/delivery/history`
Completed trip logs, daily earnings, and total payout ledger.

---

## 🛡️ 7. Super Admin Console (`/api/admin`)

*All `/api/admin/*` endpoints require Admin JWT authentication.*

- `GET /api/admin/metrics`: Platform GMV, total orders, active deliveries, and revenue.
- `GET /api/admin/restaurants`: All registered restaurants.
- `POST /api/admin/restaurants`: Register new partner restaurant directly.
- `PUT /api/admin/restaurants/:id/approve`: Approve or suspend restaurant.
- `DELETE /api/admin/restaurants/:id`: Delete restaurant.
- `GET /api/admin/users`: All user accounts.
- `PUT /api/admin/users/:id/role`: Change user role (`customer`, `restaurant`, `delivery`, `admin`).
- `DELETE /api/admin/users/:id`: Delete user account.
- `GET /api/admin/delivery-partners`: Fleet management and earnings overview.
- `GET /api/admin/orders`: Real-time platform orders stream.
- `GET /api/admin/coupons`: List all active/inactive coupons.
- `POST /api/admin/coupons`: Create new promotional coupon.
- `DELETE /api/admin/coupons/:id`: Delete coupon.
- `GET /api/admin/settings`: View platform fees, delivery fees, and commissions.
- `PUT /api/admin/settings`: Update platform fees and commissions in MySQL.
- `GET /api/admin/reviews`: All customer reviews and feedback moderation.

---

## ⚡ 8. Real-Time Socket.IO Events

- Client joins rooms:
  - `join:order` ➔ Room `order_<order_number>`
  - `join:restaurant` ➔ Room `restaurant_<id>`
  - `join:delivery` ➔ Room `delivery_<id>`
  - `join:admin` ➔ Room `admin_room`
- Server emits:
  - `order:status_update`: Sent when order progress changes.
  - `delivery:location_update`: Real-time rider coordinates streamed to customer map.
  - `restaurant:new_order`: Instant notification to kitchen upon order placement.
  - `delivery:new_job_available`: Dispatched to online delivery partners when food is ready.
