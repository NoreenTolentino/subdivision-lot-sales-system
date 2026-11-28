# Subdivision Lot Sales System

A sales and installment management system for subdivisions and memorial parks, built with HTML, CSS, and JavaScript. Manage the lot map, buyers, contracts, and monthly collections in one place.

**Live preview:**

## Features

- Interactive lot map by block, color coded as available, reserved, current, overdue, or fully paid
- Click any legend item to highlight matching lots
- Reservations and contracts with down payment, term, and interest
- Automatic monthly amortization, total payable, and payment schedule
- Payment recording that settles the oldest installment first
- Overdue tracking with late penalties and the amount needed to become current
- Accounts table with search, filters, progress bars, and CSV export
- Undo for every change, editable lot area and price, and adjustable settings
- Data saved in the browser (localStorage)

## Run locally

The app uses ES modules, so serve the folder with a static server such as the VS Code Live Server extension.

## Project structure

```
subdivision-lot-sales-system/
├── index.html
├── css/style.css
└── js/
    ├── app.js
    ├── render.js
    └── store.js
```