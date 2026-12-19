import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const logoPath = path.resolve("artifacts/moon-grill/public/images/moon-grill-logo.png");
const logoB64 = fs.readFileSync(logoPath).toString("base64");
const logoSrc = `data:image/png;base64,${logoB64}`;

const outDir = path.resolve("generated-artifacts");
fs.mkdirSync(outDir, { recursive: true });
const htmlPath = path.join(outDir, "moon-grill-guide.html");
const pdfPath = path.join(outDir, "Moon-Grill-RMS-Complete-Guide.pdf");

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Moon Grill RMS — Complete System & Role Guide</title>
<style>
  @page {
    size: A4;
    margin: 18mm 16mm 18mm 16mm;
  }
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #261c15;
    line-height: 1.5;
    font-size: 10pt;
    margin: 0;
    background: #ffffff;
  }
  .cover {
    background: linear-gradient(155deg, #fbf6ee 0%, #f4e6d2 100%);
    border: 1.5px solid #e3ccb0;
    border-radius: 16px;
    padding: 40px 36px;
    text-align: center;
    page-break-after: always;
    min-height: 245mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .cover-logo { height: 120px; width: auto; object-fit: contain; margin: 0 auto 18px; }
  .eyebrow {
    text-transform: uppercase;
    letter-spacing: 0.24em;
    font-size: 8.5pt;
    font-weight: 700;
    color: #b44a1f;
  }
  .cover h1 {
    font-size: 28pt;
    line-height: 1.15;
    margin: 10px 0 12px;
    color: #1f140d;
  }
  .cover .sub {
    font-size: 11.5pt;
    color: #5c493b;
    max-width: 480px;
    margin: 0 auto 24px;
  }
  .cover-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
    text-align: left;
    margin-top: 24px;
  }
  .cover-card {
    background: #ffffff;
    border: 1px solid #e8d7c3;
    border-radius: 10px;
    padding: 14px 16px;
  }
  .cover-card h4 { margin: 0 0 4px; color: #b44a1f; font-size: 9.5pt; }
  .cover-card p { margin: 0; font-size: 8.5pt; color: #5c493b; }
  .cover-footer {
    border-top: 1px solid #dec7ab;
    padding-top: 14px;
    font-size: 8.5pt;
    color: #6b5647;
    display: flex;
    justify-content: space-between;
  }

  h2 {
    font-size: 15.5pt;
    color: #b44a1f;
    border-bottom: 2px solid #f0dfc8;
    padding-bottom: 6px;
    margin: 22px 0 12px;
    page-break-after: avoid;
  }
  h3 {
    font-size: 11.5pt;
    color: #1f140d;
    margin: 14px 0 6px;
    page-break-after: avoid;
  }
  p { margin: 0 0 8px; }
  ul, ol { margin: 4px 0 10px; padding-left: 18px; }
  li { margin-bottom: 4px; }

  .section-break { page-break-before: always; }
  .box {
    background: #fdf9f3;
    border: 1px solid #e9dac5;
    border-radius: 10px;
    padding: 12px 15px;
    margin: 10px 0 14px;
    break-inside: avoid;
  }
  .box.warn {
    background: #fff8eb;
    border-color: #f0c97a;
  }
  .box-title {
    font-weight: 700;
    font-size: 9.5pt;
    color: #8f3511;
    margin-bottom: 4px;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    margin: 10px 0 16px;
    font-size: 8.5pt;
    break-inside: auto;
  }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th {
    background: #f5e9d8;
    color: #3d2415;
    text-align: left;
    padding: 7px 8px;
    border: 1px solid #e3cfb6;
    font-weight: 700;
  }
  td {
    padding: 6.5px 8px;
    border: 1px solid #eadcc9;
    vertical-align: top;
  }
  tbody tr:nth-child(even) { background: #fdfaf5; }

  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 8pt;
    background: #f3ece2;
    padding: 1px 4px;
    border-radius: 4px;
  }
  .badge {
    display: inline-block;
    padding: 1.5px 7px;
    border-radius: 999px;
    font-size: 7.5pt;
    font-weight: 700;
  }
  .badge-full { background: #dcfce7; color: #166534; }
  .badge-scoped { background: #fef3c7; color: #92400e; }
  .yes { color: #15803d; font-weight: 700; text-align: center; }
  .no { color: #cbd5e1; text-align: center; }

  .two-col {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .module-card {
    border: 1px solid #e9dac5;
    border-radius: 10px;
    padding: 11px 13px;
    background: #ffffff;
    break-inside: avoid;
    margin-bottom: 10px;
  }
  .module-card .route {
    font-family: ui-monospace, monospace;
    font-size: 7.8pt;
    color: #b44a1f;
    font-weight: 600;
  }
  .module-card h4 { margin: 2px 0 6px; font-size: 10.5pt; color: #1f140d; }
  .module-card ul { margin: 0; padding-left: 16px; font-size: 8.8pt; }

  .flow-step {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    margin-bottom: 8px;
    break-inside: avoid;
  }
  .flow-num {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: #b44a1f;
    color: #ffffff;
    font-weight: 700;
    font-size: 8.5pt;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    margin-top: 1px;
  }
  .matrix th, .matrix td { padding: 4.5px 5px; font-size: 7.5pt; }
</style>
</head>
<body>

<!-- COVER PAGE -->
<div class="cover">
  <div>
    <img src="${logoSrc}" class="cover-logo" alt="Moon Grill Logo" />
    <div class="eyebrow">Moon Grill Family Restaurant</div>
    <h1>Complete System, Role &amp; Operations Guide</h1>
    <p class="sub">
      Everything you need to operate the Moon Grill Restaurant Management System (RMS) across
      <strong>Zafarwal</strong> and <strong>Jassar / Narowal</strong> — customer flows, staff logins,
      role permissions, billing, inventory, recipes, purchasing, payroll, and finance.
    </p>

    <div class="cover-grid">
      <div class="cover-card">
        <h4>Customer Website</h4>
        <p>Branch picker, live menu with variants &amp; add-ons, cart, checkout, receipt uploads, live order tracker, and table bookings.</p>
      </div>
      <div class="cover-card">
        <h4>Role-Based Admin Control</h4>
        <p>Password-protected staff logins. Only Owner &amp; Super Admin can preview any role dashboard, create custom roles, and manage logins.</p>
      </div>
      <div class="cover-card">
        <h4>POS, Billing &amp; Kitchen</h4>
        <p>Fast dine-in/takeaway POS, 80mm thermal &amp; A4 official bill printing, live Kitchen Display (KDS), and floor/table status.</p>
      </div>
      <div class="cover-card">
        <h4>Connected Restaurant ERP</h4>
        <p>Auto stock deduction on dish sales, recipe food-costing, supplier POs, HR attendance &amp; salary slips, and live Profit &amp; Loss.</p>
      </div>
    </div>
  </div>

  <div class="cover-footer">
    <span>Branches: Moon Grill Zafarwal &amp; Moon Grill Family Restaurant Jassar/Narowal</span>
    <span>Currency: PKR (Rs.) · Version 2026</span>
  </div>
</div>

<!-- SECTION 1: CUSTOMER WEBSITE FLOWS -->
<h2>1. Customer Website Flows</h2>
<p>Customers visit the public website (<span class="mono">/</span>) without needing to sign in. Every order and table booking flows directly into the Admin Dashboard in real time.</p>

<div class="two-col">
  <div class="module-card">
    <div class="route">Step 1 · Branch Selection (/)</div>
    <h4>Choose Zafarwal or Jassar/Narowal</h4>
    <ul>
      <li>First-time visitors pick their branch (or click <strong>Suggest the nearest branch</strong> using location).</li>
      <li>Menu availability, delivery zones, fees, and branch hours automatically adapt to the selected branch.</li>
      <li>Customers can switch branches anytime from the top navbar.</li>
    </ul>
  </div>

  <div class="module-card">
    <div class="route">Step 2 · Browse &amp; Customize (/menu)</div>
    <h4>Categories, Variants &amp; Add-ons</h4>
    <ul>
      <li>Browse dishes by category, search, or dietary/popular filters.</li>
      <li>Click any dish to pick portion size/variants (e.g., Half / Full Karahi), add extras (naan, raita, cheese), and write cooking notes.</li>
      <li>Items add straight to the slide-out Cart Drawer.</li>
    </ul>
  </div>

  <div class="module-card">
    <div class="route">Step 3 · Checkout &amp; Payment (/checkout)</div>
    <h4>Delivery, Takeaway or Dine-In</h4>
    <ul>
      <li>Supports <strong>Cash on Delivery</strong>, <strong>Cash at Restaurant</strong>, <strong>Bank Transfer</strong>, and <strong>QR Payment</strong>.</li>
      <li>For Bank/QR transfers, customers upload their payment screenshot receipt and transaction reference.</li>
      <li>Supports promo/coupon codes and automatic delivery fee calculation.</li>
    </ul>
  </div>

  <div class="module-card">
    <div class="route">Step 4 · Track &amp; Reserve (/track, /reservations)</div>
    <h4>Live Order Status &amp; Table Booking</h4>
    <ul>
      <li>After checkout, customers get an Order Number (e.g. <span class="mono">MG-2612-...</span>) to track live stages: Pending → Accepted → Preparing → Ready → Dispatched → Completed.</li>
      <li>On <span class="mono">/reservations</span>, guests book family tables with date, time, party size, and branch.</li>
    </ul>
  </div>
</div>

<!-- SECTION 2: STAFF LOGINS & ROLE HIERARCHY -->
<h2>2. Staff Login Credentials &amp; Role Access Rules</h2>
<p>Open <span class="mono">/admin</span> to access the Staff &amp; Admin Sign In screen. All accounts use encrypted passwords stored in PostgreSQL and secure HTTP-only sessions.</p>

<div class="box warn">
  <div class="box-title">Golden Access Rule — Super Admin vs. Branch Owners vs. Staff Roles</div>
  <ul>
    <li><strong>Super Admin ONLY (<span class="mono">superadmin</span>)</strong> has access to <strong>BOTH branches</strong> (Zafarwal &amp; Jassar/Narowal), can switch between All Branches / Zafarwal / Jassar, and can preview any role dashboard or manage all staff logins.</li>
    <li><strong>Branch Owners (<span class="mono">owner_zafarwal</span> &amp; <span class="mono">owner_jassar</span>)</strong> each have full Owner control and role-preview access <strong>strictly locked to their own branch</strong>. Zafarwal Owner sees only Zafarwal; Jassar/Narowal Owner sees only Jassar/Narowal.</li>
    <li><strong>All other roles</strong> (Manager, Cashier, Chef, Inventory Manager, HR Manager, Accountant, and any custom role) <strong>never see the role switcher or other branches</strong>. They only see and access the modules permitted for their own role and branch.</li>
  </ul>
</div>

<table>
  <thead>
    <tr>
      <th>Role Name</th>
      <th>Username</th>
      <th>Password</th>
      <th>Branch &amp; Control Scope</th>
      <th>Primary Modules Available</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Super Admin</strong></td>
      <td><span class="mono">superadmin</span></td>
      <td>Set by your Super Admin</td>
      <td><span class="badge badge-full">Both Branches + Switch Any Role</span></td>
      <td>All 15 modules across Zafarwal &amp; Jassar, Role Manager, All Staff Logins</td>
    </tr>
    <tr>
      <td><strong>Owner — Zafarwal Branch</strong></td>
      <td><span class="mono">owner_zafarwal</span></td>
      <td>Set by your Super Admin</td>
      <td><span class="badge badge-full">Zafarwal Only + Switch Any Role</span></td>
      <td>All 15 modules locked strictly to Moon Grill — Zafarwal</td>
    </tr>
    <tr>
      <td><strong>Owner — Jassar/Narowal Branch</strong></td>
      <td><span class="mono">owner_jassar</span></td>
      <td>Set by your Super Admin</td>
      <td><span class="badge badge-full">Jassar Only + Switch Any Role</span></td>
      <td>All 15 modules locked strictly to Moon Grill — Jassar/Narowal</td>
    </tr>
    <tr>
      <td><strong>Restaurant Manager</strong></td>
      <td><span class="mono">manager</span></td>
      <td>Set by your Super Admin</td>
      <td><span class="badge badge-scoped">Own Modules Only</span></td>
      <td>Dashboard, Orders, Billing, POS, Kitchen, Floor/Bookings, Inventory, Recipes, Purchasing, HR, Menu, CMS</td>
    </tr>
    <tr>
      <td><strong>Cashier</strong></td>
      <td><span class="mono">cashier</span></td>
      <td>Set by your Super Admin</td>
      <td><span class="badge badge-scoped">Own Modules Only</span></td>
      <td>Dashboard, Orders, Payment Verification, Order Billing, POS Terminal, Floor &amp; Bookings</td>
    </tr>
    <tr>
      <td><strong>Chef / Kitchen Staff</strong></td>
      <td><span class="mono">chef</span></td>
      <td>Set by your Super Admin</td>
      <td><span class="badge badge-scoped">Own Modules Only</span></td>
      <td>Kitchen Display (KDS), Recipes &amp; Dish Costing, Inventory (View stock levels)</td>
    </tr>
    <tr>
      <td><strong>Inventory &amp; Purchase Mgr</strong></td>
      <td><span class="mono">inventory</span></td>
      <td>Set by your Super Admin</td>
      <td><span class="badge badge-scoped">Own Modules Only</span></td>
      <td>Dashboard, Inventory &amp; Stock, Recipes, Suppliers &amp; Purchase Orders</td>
    </tr>
    <tr>
      <td><strong>HR &amp; Payroll Manager</strong></td>
      <td><span class="mono">hr</span></td>
      <td>Set by your Super Admin</td>
      <td><span class="badge badge-scoped">Own Modules Only</span></td>
      <td>Dashboard, Employees, Attendance, Leaves, Monthly Payroll &amp; Salary Slips</td>
    </tr>
    <tr>
      <td><strong>Accountant</strong></td>
      <td><span class="mono">accountant</span></td>
      <td>Set by your Super Admin</td>
      <td><span class="badge badge-scoped">Own Modules Only</span></td>
      <td>Dashboard, Orders (View), Payment Verification, Finance, Accounts &amp; P&amp;L</td>
    </tr>
  </tbody>
</table>

<h3>How to Create Custom Roles &amp; Assign Any Permission</h3>
<ol>
  <li>Sign in as <strong>Owner</strong> or <strong>Super Admin</strong> and open <strong>Roles &amp; Access</strong> (<span class="mono">/admin/roles</span>).</li>
  <li>Click <strong>+ Create Custom Role</strong>, enter a name (e.g. <em>Night Shift Supervisor</em>), and check <strong>any combination of the 19 permissions</strong> — you are not restricted to default role templates.</li>
  <li>To edit an existing role, click the role card on the left, toggle any checkboxes on the right, and click <strong>Save Permissions</strong>. Changes take effect immediately.</li>
  <li>Scroll to <strong>Staff Login Accounts &amp; Role Credentials</strong> at the bottom of <span class="mono">/admin/roles</span> to add new login accounts, change a staff member's assigned role, or reset any password.</li>
</ol>

<!-- SECTION 3: COMPLETE PERMISSION MATRIX -->
<div class="section-break"></div>
<h2>3. Complete 19-Permission Access Matrix</h2>
<p>Every permission key controls specific screens and actions. Owner and Super Admin can grant or revoke any of these keys on any role.</p>

<table class="matrix">
  <thead>
    <tr>
      <th>Permission Key &amp; Action</th>
      <th>Super Admin</th>
      <th>Owner</th>
      <th>Manager</th>
      <th>Cashier</th>
      <th>Chef</th>
      <th>Inventory Mgr</th>
      <th>HR Mgr</th>
      <th>Accountant</th>
    </tr>
  </thead>
  <tbody>
    <tr><td><span class="mono">dashboard.view</span> — View Dashboard &amp; KPIs</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td></tr>
    <tr><td><span class="mono">orders.view</span> — View Orders &amp; Order Billing</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="yes">✓</td></tr>
    <tr><td><span class="mono">orders.manage</span> — Accept, Update &amp; Cancel Orders</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td></tr>
    <tr><td><span class="mono">orders.verify_payment</span> — Verify/Reject Receipts</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="yes">✓</td></tr>
    <tr><td><span class="mono">pos.use</span> — Operate Physical POS Terminal</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td></tr>
    <tr><td><span class="mono">kitchen.view</span> — Access Kitchen Display (KDS)</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td></tr>
    <tr><td><span class="mono">recipes.manage</span> — Manage Recipes &amp; Dish Costing</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td></tr>
    <tr><td><span class="mono">menu.manage</span> — Manage Menu, Variants &amp; Add-ons</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td></tr>
    <tr><td><span class="mono">cms.manage</span> — Manage Website CMS &amp; Promos</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td></tr>
    <tr><td><span class="mono">branches.manage</span> — Manage Branches &amp; Delivery Zones</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td></tr>
    <tr><td><span class="mono">reservations.manage</span> — Manage Tables &amp; Bookings</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td></tr>
    <tr><td><span class="mono">inventory.view</span> — View Stock &amp; Expiry Alerts</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td></tr>
    <tr><td><span class="mono">inventory.manage</span> — Add Stock, Adjustments &amp; Wastage</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td></tr>
    <tr><td><span class="mono">purchasing.manage</span> — Suppliers, POs &amp; Payments</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td></tr>
    <tr><td><span class="mono">employees.manage</span> — Employees, Attendance &amp; Leaves</td><td class="yes">✓</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="yes">✓</td><td class="no">—</td></tr>
    <tr><td><span class="mono">payroll.manage</span> — Payroll &amp; Salary Slips</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="yes">✓</td><td class="no">—</td></tr>
    <tr><td><span class="mono">finance.view</span> — View Finance Ledger &amp; P&amp;L</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="yes">✓</td></tr>
    <tr><td><span class="mono">finance.manage</span> — Record Income &amp; Expenses</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="yes">✓</td></tr>
    <tr><td><span class="mono">roles.manage</span> — Create/Edit Roles &amp; Staff Logins</td><td class="yes">✓</td><td class="yes">✓</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td><td class="no">—</td></tr>
  </tbody>
</table>

<!-- SECTION 4: OPERATIONS MODULES -->
<h2>4. Daily Operations Modules (Step-by-Step)</h2>

<div class="module-card">
  <div class="route">/admin · Operations Dashboard</div>
  <h4>Live Command Center</h4>
  <ul>
    <li>Filter by <strong>All branches</strong>, <strong>Zafarwal</strong>, or <strong>Jassar/Narowal</strong> using the top-left Branch Scope selector.</li>
    <li>Displays today's revenue, total orders, pending payment verifications, active kitchen orders, and top-selling dishes.</li>
  </ul>
</div>

<div class="module-card">
  <div class="route">/admin/orders · Orders &amp; Payment Verification</div>
  <h4>Manage Website, Dine-In &amp; Phone Orders</h4>
  <ul>
    <li>Filter orders by status (Pending, Preparing, Ready, Dispatched, Completed) or payment state.</li>
    <li>Click any order to view itemized details, customer phone/address, uploaded bank/QR receipt screenshot, and click <strong>Verify</strong> or <strong>Reject</strong> payment.</li>
    <li>Advance order status with one click — customers immediately see the updated status on <span class="mono">/track</span>.</li>
  </ul>
</div>

<div class="module-card">
  <div class="route">/admin/billing · Order Billing &amp; Official Receipts</div>
  <h4>Generate &amp; Print Customer Bills</h4>
  <ul>
    <li>Open the <strong>Orders Ready for Billing</strong> tab and click <strong>Generate Bill</strong> on any website, dine-in, or POS order.</li>
    <li>Customize <strong>Discount (Rs.)</strong>, <strong>Tax / GST (%)</strong>, <strong>Service Charge</strong>, <strong>Payment Method</strong> (Cash, Card, Bank, QR), and <strong>Cash Tendered</strong> (auto-calculates Change Due).</li>
    <li>Generates a numbered bill (<span class="mono">MG-BILL-...</span>) with your Moon Grill logo and branch address. Toggle between <strong>80mm Thermal POS Receipt</strong> and <strong>A4 Official Invoice</strong>, then click <strong>Print Official Bill</strong>.</li>
    <li>Marking a bill <strong>Paid</strong> automatically marks the linked order's payment as <strong>Verified</strong>.</li>
  </ul>
</div>

<div class="module-card">
  <div class="route">/admin/pos · Physical POS Terminal</div>
  <h4>Fast Walk-In, Dine-In &amp; Phone Counter Ordering</h4>
  <ul>
    <li>Select a branch, tap dishes/variants to build an order quickly, pick Dine-In (with table number), Takeaway, or Delivery, apply discounts, and submit straight to Kitchen Display &amp; Billing.</li>
  </ul>
</div>

<div class="module-card">
  <div class="route">/admin/kitchen · Kitchen Display System (KDS) &amp; /admin/reservations · Floor</h4>
  <h4>Chef Ticket Queue &amp; Table Bookings</h4>
  <ul>
    <li>Chefs view live incoming orders grouped by kitchen station (Karahi, BBQ, Grill, Bakery) and tap <strong>Start Preparing → Mark Ready</strong>.</li>
    <li>Floor staff manage table availability (Available, Reserved, Occupied, Cleaning) and confirm or seat customer reservations.</li>
  </ul>
</div>

<!-- SECTION 5: ERP & SUPPLY CHAIN -->
<div class="section-break"></div>
<h2>5. ERP &amp; Supply Chain Modules</h2>

<div class="module-card">
  <div class="route">/admin/inventory · Inventory &amp; Stock Management</div>
  <h4>Ingredients, Expiry Alerts, Auto-Deduction &amp; Wastage</h4>
  <ul>
    <li><strong>Track Ingredients:</strong> Add items with SKU, category, unit (kg, g, litre, piece), unit cost, min stock alert level, preferred supplier, and expiry date.</li>
    <li><strong>Automatic Alerts:</strong> Amber/red alert banners highlight items below minimum stock or expiring within 7 days.</li>
    <li><strong>Automatic Sale Deduction:</strong> Whenever a dish with an active recipe is ordered (Website or POS), its exact recipe ingredients are deducted automatically and logged as <span class="mono">sale_consumption</span> in the Stock Ledger.</li>
    <li><strong>Wastage &amp; Damage:</strong> Click <strong>Log Wastage</strong> on any item to deduct spoiled/damaged stock — its financial cost is automatically logged as a Wastage expense in Finance.</li>
  </ul>
</div>

<div class="module-card">
  <div class="route">/admin/recipes · Recipes &amp; Dish Costing</div>
  <h4>Ingredient Formulas, Food Cost % &amp; Profit Margin</h4>
  <ul>
    <li>Click <strong>+ New Recipe</strong>, link it to any Menu dish, add ingredient quantities, prep time, and chef cooking instructions.</li>
    <li>Automatically calculates <strong>Recipe Cost per Serving</strong>, <strong>Gross Profit</strong>, <strong>Profit Margin %</strong>, and <strong>Food Cost %</strong> from live inventory unit costs.</li>
  </ul>
</div>

<div class="module-card">
  <div class="route">/admin/purchasing · Suppliers &amp; Purchase Orders</div>
  <h4>Procurement, Stock Receiving &amp; Payables</h4>
  <ul>
    <li>Manage supplier contacts, payment terms, total purchased, total paid, and live outstanding balances.</li>
    <li>Create <strong>Purchase Orders (POs)</strong> with multiple ingredients, quantities, unit costs, and expected expiry dates.</li>
    <li>Click <strong>Receive Stock</strong> when delivery arrives — inventory stock levels and expiry dates update automatically!</li>
    <li>Click <strong>Pay</strong> to record cash/bank/wallet supplier payments — updates PO &amp; supplier balance and automatically posts a <strong>Purchases</strong> expense to Finance.</li>
  </ul>
</div>

<!-- SECTION 6: TEAM, FINANCE & BRAND -->
<h2>6. Team, Finance &amp; Brand Control Modules</h2>

<div class="module-card">
  <div class="route">/admin/employees · HR, Attendance, Leaves &amp; Payroll</div>
  <h4>Staff Management &amp; Printable Salary Slips</h4>
  <ul>
    <li><strong>Employees:</strong> Add staff profiles, departments, designations, joining dates, monthly base salaries, and assign system roles.</li>
    <li><strong>Attendance &amp; Leaves:</strong> Record daily check-in/check-out, working hours, overtime hours, and approve or reject leave requests.</li>
    <li><strong>Payroll &amp; Salary Slips:</strong> Generate monthly payroll with allowances, overtime pay, bonuses, advances, deductions, and unpaid leave deductions. Click <strong>Salary Slip</strong> to print an official Moon Grill slip, and click <strong>Mark Paid</strong> to automatically post a <strong>Salaries</strong> expense in Finance.</li>
  </ul>
</div>

<div class="module-card">
  <div class="route">/admin/finance · Finance, Accounts &amp; Profit &amp; Loss (P&amp;L)</div>
  <h4>Complete Accounting &amp; Real-Time Profitability</h4>
  <ul>
    <li>Tracks balances across <strong>Cash Register</strong>, <strong>Bank Account</strong>, and <strong>QR / Mobile Wallet</strong>.</li>
    <li>Combines live Website/POS order revenue with manually recorded income, supplier purchases, staff salaries, rent, utilities, and wastage into a real-time <strong>Profit &amp; Loss Statement</strong> (Revenue, COGS, Gross Profit, Operating Expenses, Net Profit &amp; Margin %).</li>
    <li>Shows live <strong>Outstanding Payables</strong> (unpaid supplier invoices + unpaid payroll).</li>
  </ul>
</div>

<div class="module-card">
  <div class="route">/admin/menu · /admin/branches · /admin/cms</div>
  <h4>Menu CMS, Branches &amp; Website Promotions</h4>
  <ul>
    <li><strong>Menu CMS:</strong> Add/edit categories, dishes, photos, prices, variants, add-on groups, and per-branch availability.</li>
    <li><strong>Branches:</strong> Update Zafarwal &amp; Jassar addresses, phones, bank/QR payment details, opening hours, delivery zones, and open/pause-orders toggles.</li>
    <li><strong>Website &amp; Promos:</strong> Edit homepage hero slides, chef's special, brand story, events, testimonials, and discount promo codes.</li>
  </ul>
</div>

<!-- SECTION 7: END-TO-END CONNECTED FLOWS -->
<h2>7. How Everything Connects Automatically</h2>
<div class="box">
  <div class="flow-step">
    <div class="flow-num">1</div>
    <div><strong>Customer or POS Order Placed →</strong> Appears instantly in <strong>Orders</strong> &amp; <strong>Kitchen Display</strong>, automatically deducts linked recipe ingredients in <strong>Inventory</strong>, and adds to Revenue in <strong>Finance &amp; P&amp;L</strong>.</div>
  </div>
  <div class="flow-step">
    <div class="flow-num">2</div>
    <div><strong>Order Billed &amp; Paid (/admin/billing) →</strong> Generates numbered thermal/A4 receipt with Moon Grill logo, calculates change due, and automatically marks the order's payment as <strong>Verified</strong>.</div>
  </div>
  <div class="flow-step">
    <div class="flow-num">3</div>
    <div><strong>Supplier PO Received &amp; Paid (/admin/purchasing) →</strong> Receiving goods automatically increments <strong>Inventory</strong> stock &amp; expiry dates; paying the supplier automatically logs a <strong>Purchases</strong> expense in <strong>Finance</strong>.</div>
  </div>
  <div class="flow-step">
    <div class="flow-num">4</div>
    <div><strong>Monthly Salary Marked Paid (/admin/employees) →</strong> Produces printable <strong>Salary Slip</strong> and automatically logs a <strong>Salaries</strong> expense in <strong>Finance &amp; P&amp;L</strong>.</div>
  </div>
  <div class="flow-step">
    <div class="flow-num">5</div>
    <div><strong>Role Permissions Updated (/admin/roles) →</strong> Any permission added or removed by Owner/Super Admin immediately updates sidebar navigation and screen access for every staff member assigned to that role.</div>
  </div>
</div>

</body>
</html>`;

fs.writeFileSync(htmlPath, html, "utf8");

execFileSync(
  "/repl/tools/bin/chromium",
  [
    "--headless",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--print-to-pdf-no-header",
    `--print-to-pdf=${pdfPath}`,
    `file://${htmlPath}`,
  ],
  { stdio: "inherit" },
);

const stat = fs.statSync(pdfPath);
console.log("Generated PDF:", pdfPath, `${Math.round(stat.size / 1024)} KB`);
