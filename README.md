# 🍕 SNAKKY – Full Food Ordering & Delivery Platform

> **"Cravings Delivered to Your Doorstep."**  
> Inspired by the end-to-end functionality and user experience of Zomato and Swiggy.

SNAKKY is a production-grade, full-stack food delivery application with a genuine Node.js/Express backend, persistent SQLite relational database (WAL mode), real-time bidirectional Socket.IO synchronization, and dedicated portals for **Customers**, **Restaurant Owners**, **Delivery Partners**, and **Super Admins**.

---

## 🌟 Key Highlights

- **No Static/Fake Buttons**: Every action (registration, cart management, coupons, checkout, payment verification, order acceptance, live GPS updates, menu CRUD, and invoice generation) communicates with a real backend and persistent database.
- **Dedicated Portals**:
  1. **Customer Web App**: Location selector, multi-filter search, 10 food categories, restaurant view, customization modal, cart & coupons, Razorpay/UPI/Card/COD checkout, live 8-stage order tracking with GPS radar map, and PDF invoice download.
  2. **Restaurant Owner Dashboard**: Live orders queue, order acceptance/rejection, food preparation status progression, full menu CRUD, availability toggling, sales analytics, and kitchen duty status (Online/Offline).
  3. **Delivery Partner Dashboard**: Duty status toggle, available pickup job requests, turn-by-turn navigation map, delivery stage progress ("Picked Up" ➔ "Out for Delivery" ➔ "Delivered"), and earnings ledger (₹50 credited instantly per trip).
  4. **Super Admin Dashboard**: Platform GMV telemetry, all-kitchen orders monitor, restaurant approvals & bans, user role assignments, coupon management, and global platform fees/commissions configuration.
- **1-Click Live Multi-Role Simulator**: A sleek top bar lets you seamlessly impersonate any of the 4 roles with pre-configured authentic demo credentials without logging out.

---

## 🏗️ Architecture & Technology Stack

| Layer | Technologies Used |
| :--- | :--- |
| **Frontend** | React 18, Vite, Tailwind CSS, Lucide Icons, Canvas Confetti, jsPDF |
| **Backend** | Node.js, Express.js, Socket.IO, JWT, bcryptjs |
| **Database** | SQLite via `better-sqlite3` (WAL mode enabled, foreign keys enforced) |
| **Real-time** | Socket.IO (Event-driven rooms: `order_<id>`, `restaurant_<id>`, `delivery_<id>`, `admin_room`) |
| **Payment Gateway** | Razorpay sandbox integration with signature verification |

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

## ⚡ Quick Start Guide

### 1. Database Seeding
```bash
npm run seed
```
*(Seeds 6 restaurants, 10 categories, 16 dishes with full customization options, active orders, saved addresses, and coupons)*

### 2. Start Backend Server (Port 5000)
```bash
npm run server
```
Server runs on `http://localhost:5000` with REST APIs and Socket.IO.

### 3. Start Frontend Client (Port 5173)
In another terminal:
```bash
npm run client
```
Open **`https://snakky12.vercel.app`** in your browser.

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
