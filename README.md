# 🍕 SNAKKY – Full Food Ordering & Delivery Platform

> **"Cravings Delivered to Your Doorstep."**  
> Inspired by the end-to-end functionality and user experience of Zomato and Swiggy.

SNAKKY is a production-grade, full-stack food delivery application powered by a **Node.js / Express** backend (`backend/`), a **MySQL (`mysql2`)** relational database, real-time bidirectional **Socket.IO** synchronization, **Razorpay & UPI** payments, **Cloudinary** media uploads, and dedicated portals for **Customers**, **Restaurant Owners**, **Delivery Partners**, and **Super Admins**.

---

## 🌟 Key Highlights

- **No Static/Fake Buttons**: Every action (registration, cart management, coupons, checkout, payment verification, order acceptance, live GPS updates, menu CRUD, and invoice generation) communicates with the MySQL backend.
- **Dedicated Portals**:
  1. **Customer Web App**: Location selector, multi-filter search, 10 food categories, restaurant view, customization modal, cart & coupons, Razorpay/UPI/Card/COD checkout, live 8-stage order tracking with GPS radar map, and PDF invoice download.
  2. **Restaurant Owner Dashboard**: Live orders queue, order acceptance/rejection, food preparation status progression, full menu CRUD, availability toggling, sales analytics, and kitchen duty status (Online/Offline).
  3. **Delivery Partner Dashboard**: Duty status toggle, available pickup job requests, turn-by-turn navigation map, delivery stage progress (`picked_up` ➔ `out_for_delivery` ➔ `delivered`), and earnings ledger (₹50 credited per completed trip).
  4. **Super Admin Dashboard**: Platform GMV telemetry, all-kitchen orders monitor, restaurant approvals & bans, food/category CRUD, user role & status management, coupon/banner management, manual UPI verification, and global platform fees/commissions.
- **1-Click Live Multi-Role Simulator**: Quickly switch across Customer, Restaurant Owner, Delivery Partner, and Super Admin personas in evaluation environments.

---

## 🏗️ Architecture & Technology Stack

| Layer | Technologies Used |
| :--- | :--- |
| **Frontend (`client/`)** | React 19, Vite, Tailwind CSS, Lucide Icons, Canvas Confetti, jsPDF, Socket.IO Client |
| **Backend (`backend/`)** | Node.js (18+), Express 5, Socket.IO, JWT, bcryptjs, Helmet, Rate Limiter |
| **Database** | **MySQL** via `mysql2/promise` (InnoDB relational schema, foreign keys, indexes, connection pooling) |
| **Payments** | Razorpay SDK (HMAC signature + webhook verification) + Manual UPI QR & UTR verification |
| **Media Storage** | Cloudinary (production persistent uploads) with static `/uploads` local fallback |

---

## 👥 Demo Accounts & Pre-seeded Credentials

| Role | Name / Brand | Email | Password |
| :--- | :--- | :--- | :--- |
| **Super Admin** | Platform Master Admin | `admin@snakky.com` | `admin123` |
| **Restaurant Owner** | Meghana Royal Biryani | `owner.biryani@snakky.com` | `password123` |
| **Restaurant Owner** | Toscano Artisanal Pizza | `owner.pizza@snakky.com` | `password123` |
| **Restaurant Owner** | Burger Seigneur & Grill | `owner.burger@snakky.com` | `password123` |
| **Restaurant Owner** | Rameshwaram Tiffin | `owner.dosa@snakky.com` | `password123` |
| **Delivery Partner** | Rahul Sharma (Hero Splendor) | `rider.rahul@snakky.com` | `password123` |
| **Delivery Partner** | Priya Nair (Ather 450X EV) | `rider.priya@snakky.com` | `password123` |
| **Customer** | Arun Kumar | `customer.arun@snakky.com` | `password123` |
| **Customer** | Sneha Reddy | `customer.sneha@snakky.com` | `password123` |

---

## ⚡ Local Development Setup

### 1. Configure Environment Variables
Copy the example environment files and fill in your local MySQL credentials:
```bash
cp backend/.env.example backend/.env
cp client/.env.example client/.env
```

### 2. Install Dependencies
```bash
cd backend && npm install && cd ..
cd client && npm install && cd ..
```

### 3. Initialize & Seed MySQL Database
Creates the database/tables if missing, runs admin & payment migrations, and seeds initial records only if the `users` table is empty:
```bash
npm run init-db
```

### 4. Start Backend Server (Port 5000)
```bash
npm run server:dev
```
Backend REST API & Socket.IO server runs on `http://localhost:5000`.

### 5. Start Frontend Client (Port 5173)
In another terminal:
```bash
npm run client
```
Open **`http://localhost:5173`** in your browser.

---

## 🚂 Deploying to Railway (Backend + Managed MySQL)

1. **Create a Railway Project** and connect your GitHub repository.
2. **Add a Managed MySQL Database** (`+ New` → `Database` → `Add MySQL`) inside the same Railway project.
3. **Configure the Backend Service**:
   - Set **Root Directory** to `backend` (recommended, uses `backend/railway.json`) — or leave at `/` (uses root `railway.json`).
   - Railway health check path is preconfigured to `/api/health`.
4. **Set Backend Environment Variables in Railway**:
   - Link or reference Railway MySQL variables (automatically supported as fallbacks):
     - `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, `MYSQLDATABASE` *(or set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`)*
   - Required production variables:
     - `NODE_ENV=production`
     - `AUTO_INIT_DB=true` *(auto-initializes tables & idempotent migrations on a fresh database without overwriting existing data)*
     - `JWT_SECRET=<your-strong-32+-char-random-secret>`
     - `FRONTEND_URL=https://snakky12.vercel.app` *(comma-separated if multiple frontend origins)*
     - `BACKEND_URL=https://<your-railway-backend>.up.railway.app`
   - Optional integrations:
     - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
     - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` *(strongly recommended so uploaded images persist across Railway deploys)*
5. **Deploy & Verify**:
   - Visit `https://<your-railway-backend>.up.railway.app/api/health` — it should return `"status": "online"` and `"dbStatus": "connected"`.

### Frontend Deployment (Vercel / Railway Static)
Set these environment variables in your frontend hosting provider (e.g., Vercel):
- `VITE_API_URL=https://<your-railway-backend>.up.railway.app/api`
- `VITE_SOCKET_URL=https://<your-railway-backend>.up.railway.app`
- `VITE_RAZORPAY_KEY_ID=<your-razorpay-key-id>` *(optional)*

---

## 🛵 Live Order Tracking Milestones (8 Stages)

1. `placed` – Order Placed (Cart cleared, invoice created, broadcasted to kitchen)
2. `accepted` – Restaurant Accepted Order
3. `preparing` – Food Preparation Started
4. `ready_for_pickup` – Food Ready for Pickup (Dispatched to delivery fleet)
5. `delivery_partner_assigned` – Delivery Partner Assigned
6. `picked_up` – Picked Up from Kitchen
7. `out_for_delivery` – Out for Delivery (Live GPS radar active)
8. `delivered` – Delivered to Customer Doorstep (Earnings credited, ratings enabled)

---

## 🎟️ Active Promotional Coupons

- `SNAKKY50` – 50% OFF up to ₹100 on orders above ₹199
- `FEAST120` – Flat ₹120 OFF on orders above ₹499
- `WELCOME` – Flat ₹50 OFF on your first craving order
- `FREEDEL` – Free delivery on orders above ₹249
