import {
  LayoutDashboard, ClipboardList, Calculator, ChefHat, BookOpen, Building2, CalendarDays, Megaphone,
  Package, UtensilsCrossed, Truck, Users, Wallet, ShieldCheck, Receipt, Bike, Monitor,
} from "lucide-react";

export interface NavItem {
  href: string;
  l: string;
  i: typeof LayoutDashboard;
  perm: string;
  /** A second permission that also opens the page. */
  orPerm?: string;
  /** Only the Super Admin sees this page. */
  superOnly?: boolean;
  group: string;
  /** What this page is for, in a few words. */
  what: string;
  /** How to do the main job here, one short step at a time. */
  steps: string[];
}

export const GROUPS = ["Daily work", "Kitchen stock", "Staff and money", "Settings"];

export const NAV: NavItem[] = [
  { href: "/admin", l: "Home", i: LayoutDashboard, perm: "dashboard.view", group: "Daily work", what: "Today at a glance", steps: ["Tap a button for the job you want to do.", "Look below it for today's numbers."] },
  { href: "/admin/pos", l: "Take an order", i: Calculator, perm: "pos.use", group: "Daily work", what: "Dine-in, takeaway or phone order", steps: ["Tap the table at the bottom, or Takeaway or Delivery.", "Tap a part of the menu, then the dishes.", "Press Send to kitchen."] },
  { href: "/admin/orders", l: "Orders", i: ClipboardList, perm: "orders.view", group: "Daily work", what: "See, accept and finish orders", steps: ["Tap an order to open it.", "Press Accept for a new order.", "Check the payment, then press the next button until it is completed."] },
  { href: "/admin/kitchen", l: "Kitchen", i: ChefHat, perm: "kitchen.view", group: "Daily work", what: "What to cook now", steps: ["The oldest order is the most urgent. Red means late.", "Press Start cooking.", "Press All ready when the order is done."] },
  { href: "/admin/billing", l: "Bills", i: Receipt, perm: "orders.view", group: "Daily work", what: "Make, print and settle bills", steps: ["Find the order.", "Make the bill and print it.", "Take the money and mark it paid."] },
  { href: "/admin/reservations", l: "Tables and bookings", i: CalendarDays, perm: "reservations.manage", group: "Daily work", what: "Seat guests and manage bookings", steps: ["Green tables are free.", "Tap a table to seat guests, or open Bookings for today's list.", "Close the table when guests leave."] },
  { href: "/admin/delivery", l: "Delivery", i: Bike, perm: "orders.view", group: "Daily work", what: "Give orders to riders", steps: ["Pick a ready delivery order.", "Choose a rider.", "Mark it delivered and collect the cash."] },

  { href: "/admin/inventory", l: "Stock", i: Package, perm: "inventory.view", group: "Kitchen stock", what: "What is in the store", steps: ["Open Centers and give stock to a center.", "At closing, type what is left there. The rest is saved as used.", "Open What to buy to see what each center needs."] },
  { href: "/admin/recipes", l: "Recipes", i: UtensilsCrossed, perm: "recipes.manage", group: "Kitchen stock", what: "Ingredients and cost of each dish", steps: ["Pick a dish.", "Add each ingredient and how much it uses.", "Save to see what the dish costs."] },
  { href: "/admin/purchasing", l: "Suppliers and buying", i: Truck, perm: "purchasing.manage", group: "Kitchen stock", what: "Buy stock and pay suppliers", steps: ["Add the supplier once.", "Make a purchase order.", "Press Receive when the goods arrive, then print the receipt or add a photo of the bill."] },

  { href: "/admin/employees", l: "Staff and salaries", i: Users, perm: "employees.manage", orPerm: "payroll.manage", group: "Staff and money", what: "Employees, attendance and salary", steps: ["Add each employee once.", "Mark attendance daily.", "Make the salary sheet at month end."] },
  { href: "/admin/finance", l: "Money in and out", i: Wallet, perm: "finance.view", group: "Staff and money", what: "Income, expenses and profit", steps: ["Add each expense on the day you pay it.", "Look at the totals to see profit."] },

  { href: "/admin/menu", l: "Menu", i: BookOpen, perm: "menu.manage", group: "Settings", what: "Dishes, prices and photos", steps: ["Search for a dish and tap the pencil.", "Change the price or add a photo.", "Press Save. The website changes at once."] },
  { href: "/admin/cms", l: "Website", i: Megaphone, perm: "cms.manage", group: "Settings", what: "Banners, coupons and reviews", steps: ["Choose a tab.", "Change the text or picture.", "Press Save. Reviews show only after you approve them."] },
  { href: "/admin/branches", l: "Branches", i: Building2, perm: "branches.manage", group: "Settings", what: "Hours, delivery areas and payments", steps: ["Use the switches to open or close a branch.", "Press Edit for hours, delivery areas and payment details."] },
  { href: "/admin/roles", l: "Staff logins", i: ShieldCheck, perm: "roles.manage", group: "Settings", what: "Who can sign in and what they see", steps: ["Press Add staff login.", "Choose the person's job.", "Give them their username and password."] },
  { href: "/admin/desktop", l: "Desktop and phone app", i: Monitor, perm: "roles.manage", superOnly: true, group: "Settings", what: "Download the app and give desktop logins", steps: ["Download the app and install it on the computer.", "Open it and type the server address once.", "Add a desktop login here and sign in with it there."] },
];

export const navFor = (path: string) => NAV.find((n) => n.href === path);
